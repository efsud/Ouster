'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const {paired,factorial,verifyChange}=require('../../scripts/sr436_boston_phase.cjs');
const {summarizeTrace,near}=require('../../scripts/sr436_phase_flow.cjs');
const {valid}=require('../static/florida-phase-boston.js');
const {compare,decision}=require('../../scripts/sr436_phase_replay.cjs');

test('a measured demand is never a prediction and an unmeasured queue cannot earn credit',()=>{
  const obs={revised:{covered:300,count:55,n:26,stop:29,delay:7,countGate:{n:26,stop:29}},known:299,boundary:true};
  const before={count:55,delay:3,queue:12},after={count:55,delay:5,queue:8};
  const r=paired({...obs,direction:'westbound'},before,after,null);
  assert.equal(r.count.before,null);assert.equal(r.queue.after,null);assert.equal(r.delay.before,-4);
  assert.equal(paired({...obs,known:239},before,after,14).delay.after,null);
  assert.equal(paired({...obs,known:239},before,after,14).queue.after,null);
  const full={...obs,original:before,boston:before,phase:after,combined:after,direction:'eastbound'};
  const partial={...full,combined:{...after,delay:null}};
  assert.equal(factorial([full,partial]).delay.n,1);
  assert.equal(factorial([full,partial]).east.n,0);
});
test('partial observations can only change the original 620-second gap',()=>{
  const base={sites:[0,1,2].map(i=>({i,replay:[[3600,'????????']]}))};
  const fixed=structuredClone(base);
  fixed.sites[2].replay=[[246,'RGYYYYY?'],[3354,'????????']];
  verifyChange(base,fixed);
  fixed.sites[2].i=3;
  assert.throws(()=>verifyChange(base,fixed),/non-signal/);
  fixed.sites[2].replay=[[620,'????????'],[246,'RGYYYYY?'],[2734,'????????']];
  assert.throws(()=>verifyChange(base,fixed),/Outside/);
});
test('storage accounting includes preexisting stock while delay uses completed tagged traffic',()=>{
  const second={stock:3,final:1,upstream:1,service:3,trips:.5,delaySeconds:1,entries:0,queue:60,link:.995,color:'G'};
  const r=summarizeTrace([second],0,1);
  assert.equal(r.delay,null);assert.equal(r.jamSeconds,1);assert.equal(r.balance,0);
  assert.throws(()=>summarizeTrace([{...second,final:2}],0,1),/balance/);
});

const study=path.resolve(__dirname,'../../data/mgctm/phase-study-20261214');
const local=key=>path.resolve(__dirname,'../static/florida-simulation-phase-'+key+'.local.json');
const skip=!fs.existsSync(local('boston'));
const read=file=>JSON.parse(fs.readFileSync(file));
test('November-only map and CSV are compatible with the unmodified phase study',{skip},()=>{
  const d=read(local('boston')),base=read(local('study')).periods.nov;
  assert.ok(valid(d,base));
  assert.equal(valid({...d,start:d.start+1},base),false);
  const bad=structuredClone(d.rows);bad[1]=bad[0];
  assert.equal(valid({...d,rows:bad},base),false);
  assert.equal(d.csv.trim().split('\n').length,505);
  assert.match(d.csv,/boston_plus_reports_minus_observed/);
  assert.deepEqual(d.summary,decision(d.rows));assert.equal(d.summary.passes,true);
  assert.deepEqual([d.summary.delay.n,d.summary.east.n,d.summary.west.n],[109,36,52]);
  for(const metric of ['delay','east','west']){
    assert.equal(d.four[metric].n,d.summary[metric].n);
    near(d.four[metric].boston,d.summary[metric].before,metric);
    near(d.four[metric].combined,d.summary[metric].after,metric);
  }
  const stored=read(path.join(study,'nov-boston-combined.json')).sim;
  for(const r of d.rows){
    const key=r.i+(r.direction==='eastbound'?'W':'E');
    const v=stored.fiveMinute[key][r.bin-1];
    for(const k of ['count','trips','delaySeconds','delay'])assert.equal(r.after[k],v[k]);
    if(r.direction==='westbound')assert.equal(r.errors.queue.after,null);
    if(r.boundary)assert.equal(r.errors.count.before,null);
    if(r.known<240)assert.equal(r.errors.delay.after,null);
  }
  for(const key of Object.keys(d.side.after)){
    const a=d.side.after[key],b=stored.local[key];
    near(a.trips,b.eligibleTrips,'Side trips');near(a.delay,b.control,'Side delay');near(a.queue,b.queue,'Side queue');
  }
  assert.equal(d.rows.filter(r=>r.added>0&&r.i!==2).length,0);
});
test('reconcile the independent trace against both five-minute runs',{skip},()=>{
  const d=read(local('boston'));
  for(const k of ['before','after']){
    for(const field of ['densityError','delayError','maxError'])near(d.checks[k][field],0,field);
    for(const i of [2,3]){
      const trace=d.trace[k][i+'E'];
      assert.equal(trace.timeline.length,120);
      for(const w of [...trace.windows,...trace.timeline]){
        near(w.initial+w.feed-w.service,w.final,'Stock');
        assert.ok(w.linkPct<=100.00001&&w.linkPct>=-1e-6);
        assert.ok(w.jamSeconds<=w.hi-w.lo);
      }
      for(let j=0;j<4;j++){
        const list=trace.timeline.slice(30*j,30*(j+1));
        const row=d.rows.find(r=>r.i===i&&r.direction==='westbound'&&r.bin===j+1)[k];
        for(const [source,display] of [['entries','count'],['trips','trips'],['service','exits'],['linkPct','linkPct']]){
          const val=list.reduce((a,x)=>a+x[source],0)/(source==='linkPct'?30:1);
          near(val,row[display],source);
        }
      }
    }
  }
  const a=d.trace.before['2E'].windows.at(-1),b=d.trace.after['2E'].windows.at(-1);
  assert.deepEqual([a.unknown,b.unknown,b.green,a.jamSeconds,b.jamSeconds],[620,226,225,377,97]);
  const v=compare(d.rows.filter(r=>r.bin>3&&r.direction==='westbound'),'count');
  assert.ok(v.change<0&&v.change>-.25);
});
