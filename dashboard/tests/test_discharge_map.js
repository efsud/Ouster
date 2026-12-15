'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const view=require('../static/florida-discharge-review.js');
const {build,csv,published}=require('../../scripts/sr436_discharge_map.cjs');
const input=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const files=[published,input('westbound'),input('local-approaches')];
const load=()=>files.map(f=>JSON.parse(fs.readFileSync(f)));
const skip=files.some(f=>!fs.existsSync(f));

test('the map distinguishes unscored observations, missing observations and boundary inputs',()=>{
  const row={ref:{count:3,delay:null},phase:{count:7,delay:2},timed:{count:5,delay:1},
    reasons:{count:['weak two-gate visibility'],delay:[]},start:0};
  assert.equal(view.tag(row,'count'),'Recorded 3 veh · Excluded');
  assert.equal(view.tag(row,'delay'),'Recorded — s · Excluded');
  assert.match(view.highlight([row],'entries'),/weak two-gate visibility/);
  assert.doesNotMatch(view.highlight([row],'count'),/Signed error/);
  assert.equal(view.tag({...row,boundary:true},'count'),'Recorded 3 veh');
  assert.match(view.tag({...row,boundary:true},'delay'),/Excluded/);
  assert.equal(view.highlight([row,row],'count'),'');
  assert.throws(()=>view.adapt({version:0},{periods:{nov:{}}}),/Inconsistent/);
});

test('read-only builder reproduces the private November packet and keeps layers distinct',{skip},()=>{
  const [raw,archive,local]=load();
  assert.deepEqual(JSON.parse(JSON.stringify(build())),raw);
  assert.equal(csv(raw),raw.csv);
  const packet=view.adapt(raw,archive,local);
  assert.equal(packet.retained,'timed');
  for(const t of packet.trials){
    assert.equal(t.density.phase,archive.periods.nov.density.timed);
    assert.notDeepEqual(t.density.phase,t.density.timed);
    assert.deepEqual(['early','later','full'].map(k=>t.scores[k].pass),[true,false,false]);
    assert.equal(t.rows.filter(r=>r.applied).length,7);
    assert.deepEqual(t.rows.filter(r=>r.known!==r.replayKnown).map(r=>r.i),Array(6).fill(2));
    assert.equal(t.rows.filter(r=>r.activations!==null).length,12);
    assert.match(view.headline(t),/Baseline retained/);
    assert.match(view.stages(packet,t),/Rejected.*Rejected.*Calibration only/);
    assert.match(view.focus(t,7,3,'westbound'),/81\/165 linked · Excluded.*89\/174 linked · Scored/);
  }
  assert.equal(raw.trials[0].density.phase,undefined);
  assert.equal(view.adapt(raw,archive).trials.length,2);
});

test('all site and direction panels expose 12 intervals, with scores only for paired rows',{skip},()=>{
  const packet=view.adapt(...load());
  for(const t of packet.trials){
    const totals={westbound:0,eastbound:0,delay:0};
    for(let i=0;i<7;i++)for(const direction of ['westbound','eastbound']){
      const rows=t.rows.filter(r=>r.i===i&&r.direction===direction),plaza=i===4&&direction==='westbound';
      assert.deepEqual(rows.map(r=>r.bin),Array.from({length:12},(_,j)=>j+1));
      const support=view.support(rows,2);
      assert.equal(support.includes('Capped s'),plaza);
      assert.match(support,/13:16:39.*13:46:39.*14:11:39/);
      for(const key of ['count','delay']){
        const html=view.intervalTable(rows,2,key);
        assert.equal(html.includes('Estimate¹'),plaza&&key==='delay');
        assert.equal(html.match(/data-bin=/g).length,12);
        assert.equal(html.match(/class="current"/g).length,1);
        assert.doesNotMatch(html,/undefined|NaN/);
        const n=(html.match(/>Included</g)||[]).length;
        if(i===1&&direction==='westbound')assert.equal(n,0);
        totals[key==='count'?direction:'delay']+=n;
      }
    }
    assert.deepEqual(totals,{westbound:52,eastbound:36,delay:109});
  }
});

test('stale geometry, altered support, invalid density and mismatched metrics fail closed',{skip},()=>{
  const [raw,base,est]=load();
  for(const mutate of [p=>p.start++,p=>p.sites.reverse(),p=>p.csv='',
    p=>p.trials[0].rows[1].ref.count++,p=>p.trials[1].rows[0].phase.count++,
    p=>p.trials[0].rows[0].estimate++,p=>p.trials[1].scores.full.west.n--,
    p=>p.trials[0].rows[1].reasons.count=[],p=>p.trials[1].density.timed[0][0]=-5,
    p=>p.trials[1].scores.later.pass=true,p=>p.trials[0].rows[0].replayKnown=301]){
    const copy=structuredClone(raw);
    mutate(copy);
    assert.throws(()=>view.adapt(copy,base,est),/Inconsistent/);
  }
});
