/* Read-only accounting of the November simulations. Integrate every cell
 * once. A completed traversal, a vehicle-second and an MAE pair are different
 * quantities. Never insert the empirical correction into physical totals. */
'use strict';
const assert=require('node:assert/strict');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {key,load}=require('./sr436_plaza_trace.cjs');
const {hashes,control,folder,once}=require('./sr436_discharge_baseline.cjs');
const clock=require('./sr436_plaza_clock_study.cjs');
const ramps=require('./sr436_discharge_study.cjs');
const dischargeMap=require('./sr436_discharge_map.cjs');
const {values}=require('../dashboard/static/florida-westbound-metrics.js');
const {windowCheck}=require('./sr436_essex_window.cjs');
const filename=folder+'/nov-plaza-vehicle-time.json';
const files=[...new Set([...clock.sources,clock.plan,clock.mid,clock.result,control,
  ...ramps.dependencies,ramps.result,ramps.selection,'scripts/sr436_discharge_map.cjs',
  'scripts/sr436_essex_window.cjs','scripts/sr436_plaza_vehicle_time.cjs'])];
const sum=(xs,f)=>xs.reduce((s,x)=>s+f(x),0);
const near=(x,y,note,tol=1e-7)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tol,note+' '+x+' versus '+y);
const labels={E:'westbound',W:'eastbound',S:'side',N:'side'};

function integral(cells,band){
  let total=0;
  for(const c of cells){
    const x=band[c.id];
    assert.ok(Number.isFinite(x)&&x>=-1e-7&&x<=145+1e-6&&c.dx>0&&c.lanes>0);
    total+=x*c.dx*c.lanes*300/1000;
  }
  return total;
}
function delta(base,t,band,other,inside,link,speed){
  const diff=field=>t[field]-base[field];
  const gate=integral(inside,other)-integral(inside,band);
  const upstream=integral(link,other)-integral(link,band);
  const entries=diff('count'),served=diff('service'),completed=diff('trips'),delay=diff('delaySeconds');
  const reference=completed*60/speed;
  // R includes initial untagged stock and the change of unfinished tag ages.
  // It need not be zero, especially over a five-minute cut.
  const residual=gate-reference-delay;
  return {gate,upstream,total:gate+upstream,delay,reference,residual,entries,served,completed,
    stock:entries-served,tagged:entries-completed,queueMetreSeconds:300*diff('queueMean')};
}
function total(rows){
  const out={};
  for(const field of ['gate','upstream','total','delay','reference','residual','entries','served',
    'completed','stock','tagged','queueMetreSeconds','scoredDelay','unscoredDelay','pairs'])
    out[field]=sum(rows,r=>r[field]);
  near(out.total,out.gate+out.upstream,'Combined cell time');
  near(out.delay,out.scoredDelay+out.unscoredDelay,'Support split');
  return out;
}
function approach(a,base,trial,graph,p){
  const k=a.key,own=graph.cells.filter(c=>c.approach===k);
  const inside=own.filter(c=>c.inside),link=own.filter(c=>!c.inside);
  assert.deepEqual(inside.map(c=>c.id),a.inside);
  near(sum(link,c=>c.dx),a.length-60,'Approach length');
  for(const group of Object.keys(a.groups))
    near(sum(inside.filter(c=>c.group===group),c=>c.dx),60,'Approach pocket length');
  const refs=p.rows.filter(r=>key(r)===k);
  assert.equal(refs.length,a.main?12:0);
  const direction=labels[a.arm];
  const bins=base.bins[k].map((x,j)=>{
    const y=trial.bins[k][j],bin=j+1;
    const d=delta(x,y,base.density[j],trial.density[j],inside,link,a.speed);
    const ref=refs[j];
    if(a.main)assert.ok(ref.bin===bin&&ref.direction===direction);
    const match=a.main?values({...ref,phase:ref.timed,timed:y},'delay','full'):null;
    const included=!!match&&match.change!==null;
    const pairs=Number(included);
    return {bin,...d,pairs,scoredDelay:included?d.delay:0,unscoredDelay:included?0:d.delay,
      errorChange:match?.change??null,why:match?.why??['Cross street outside arterial score'],
      queueBefore:x.queueMean,queueAfter:y.queueMean,maxBefore:x.queueMax,maxAfter:y.queueMax,
      backlogChange:y.backlog-x.backlog};
  });
  return {key:k,site:a.i,direction,inside:inside.length,link:link.length,bins,hour:total(bins)};
}

// At Plaza the one-second transfers provide an independent integral. The
// warm-up was identical. Subtract the service of all movements, including
// untagged departures, and sample stock at the beginning of each step.
function checkPlaza(base,trial,bins){
  const q={peak:0,peakAt:null,maxEntryDifference:0,maxDiscrepancy:0};
  let stock=0,area=0,tagged=0;
  for(const [i,x] of base.trace.entries()){
    const y=trial.trace[i];
    assert.equal(i,x.t);assert.equal(i,y.t);
    const e=y.entry-x.entry;
    q.maxEntryDifference=Math.max(q.maxEntryDifference,Math.abs(e));
    area+=stock;
    stock+=e-(y.service-x.service);
    tagged+=e-(y.trips-x.trips);
    if(Math.abs(stock)>Math.abs(q.peak)){q.peak=stock;q.peakAt=i;}
    if(i%300===299){
      const n=(i+1)/300;
      const until=bins.slice(0,n);
      near(stock,sum(until,r=>r.stock),'Plaza cumulative mass');
      near(tagged,sum(until,r=>r.tagged),'Plaza tagged mass');
      const measured=until.at(-1).gate;
      near(area,measured,'Plaza occupancy by cumulative transfers');
      q.maxDiscrepancy=Math.max(q.maxDiscrepancy,Math.abs(area-measured));
      area=0;
    }
  }
  return q;
}
function describe(id,base,trial,graph,p){
  const before=base.audit,after=trial.audit;
  for(const k of ['preRoll','preIn','preOut','initial','entered','originInitial','cells','seconds'])
    assert.deepEqual(before[k],after[k],'Changed initial conditions or demand');
  assert.equal(before.cells,217);
  assert.ok(trial.density.length===12&&trial.density.every(v=>v.length===217));
  for(const audit of [before,after]){
    near(audit.initial+audit.entered,audit.final+audit.exited,'Network mass',1e-6);
    assert.ok(audit.maxError<1e-6&&audit.tagError<1e-6&&audit.ageError<1e-5&&audit.maxUtilization<=1+1e-7);
  }
  const rows=graph.approaches.map(a=>approach(a,base,trial,graph,p));
  assert.equal(rows.length,27);
  assert.equal(sum(rows,r=>r.inside+r.link),217);
  assert.deepEqual(Object.keys(trial.bins),rows.map(x=>x.key));
  const groups={};
  for(const dir of ['westbound','eastbound','side']){
    const selected=rows.filter(r=>r.direction===dir);
    assert.equal(selected.length,dir==='side'?13:7);
    groups[dir]=total(selected.map(r=>r.hour));
  }
  const entire=total(Object.values(groups));
  const netTime=run=>sum(run.density,v=>integral(graph.cells,v));
  near(entire.total,netTime(trial)-netTime(base),'Cell partition');
  assert.deepEqual([groups.westbound.pairs,groups.eastbound.pairs,entire.pairs],[61,48,109]);
  const plaza=checkPlaza(base,trial,rows.find(r=>r.key==='4E').bins);
  const inNetwork=after.final-before.final-(after.originBacklog-before.originBacklog);
  const endLinkStock=inNetwork-entire.stock;
  near(endLinkStock,0,'Unexpected closing difference outside the final segments');
  const maxBacklog=Math.max(...rows.flatMap(r=>r.bins.map(b=>Math.abs(b.backlogChange))));
  near(maxBacklog,0,'Different external queue at an interval boundary');
  return {id,rows,groups,entire,plaza,inNetwork,endLinkStock,maxBacklog,
    netBefore:netTime(base),netAfter:netTime(trial),finalBacklog:after.originBacklog};
}

function build(){
  const source=hashes(files);
  const {base,data}=clock.inputs();
  const saved=clock.study(false);
  // The discharge map's read-only builder verifies both original files,
  // their early selection and the checks against the timed control.
  const checked=dischargeMap.build(),ramp=load(ramps.result);
  assert.equal(checked.start,saved.start);
  const graph=network(data.net,{arterialCapacityVph:2300});
  const trials=[...saved.trials.map(t=>[t.mode,t.run]),...ramp.late.map(t=>['ramp'+t.periods,t.run])];
  const cases=trials.map(([id,trial])=>describe(id,base,trial,graph,data.p));
  assert.deepEqual(cases.map(r=>r.id),['yellow','continuous','ramp1','ramp2']);
  const window=windowCheck(graph,data,base,saved.trials[1].run);
  assert.deepEqual(source,hashes(files));
  return {version:1,source,start:saved.start,retained:'timed',window,cases};
}
if(require.main===module){
  const out=build();
  assert.deepEqual(once(filename,()=>out),JSON.parse(JSON.stringify(out)),'Different time accounting on disk');
  console.log('Signal opportunity',out.window);
  for(const t of out.cases){
    console.log(t.id,t.plaza,'external endpoint change',t.maxBacklog,'final links',t.endLinkStock);
    for(const [group,g] of Object.entries(t.groups))console.log(group,
      ...['gate','upstream','total','delay','scoredDelay','unscoredDelay','residual'].map(k=>[k,g[k].toFixed(7)]));
  }
}
module.exports={integral,delta,total,approach,checkPlaza,describe,build,filename,files};
