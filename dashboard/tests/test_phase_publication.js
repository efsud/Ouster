'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {changes}=require('../../scripts/sr436_phase_compare.cjs');
const {build}=require('../../scripts/publish_sr436_phase_study.cjs');

test('previously recovered indications cannot be replaced or removed',()=>{
  const a=[[3600,'R???????']];
  for(const v of ['?','G'])assert.throws(()=>changes(a,[[3600,v+'???????']]),/retain prior/);
  const b=changes(a,[[15,'RG??????'],[3585,'R???????']]);
  assert.deepEqual(b[0][1],{known:0,added:15,green:15,unknown:285});
  assert.equal(b[1][1].unknown,300);
});

const file=path.join(__dirname,'../static/florida-simulation-phase-study.local.json');
const skip=!fs.existsSync(file);
test('published paired scores reproduce independently from original quantities',{skip},()=>{
  const pub=build();
  assert.deepEqual(JSON.parse(fs.readFileSync(file)),pub);
  assert.equal(pub.csv.trim().split('\n').length,1009);
  assert.ok(!/"(?:payload|tracks|source_key|session|received_at|object_id|token)":/.test(JSON.stringify(pub)));
  for(const [day,d] of Object.entries(pub.periods)){
    assert.equal(d.rows.length,168);
    assert.equal(d.evidence.length,7);
    for(const [key,field,dir] of [['delay','delay'],['east','count','eastbound'],['west','count','westbound'],['queue','queue']]){
      const eligible=d.rows.filter(r=>(!dir||r.direction===dir)&&!r.errors[field].beforeReasons.length&&!r.errors[field].afterReasons.length);
      if(field==='count')assert.ok(eligible.every(r=>!r.boundary));
      const score=d.summary[key];assert.equal(eligible.length,score.n);
      for(const arm of ['before','after']){
        const mae=eligible.reduce((v,r)=>v+Math.abs(r[arm][field]-r.observed[field]),0)/eligible.length;
        assert.ok(Math.abs(mae-score[arm])<1e-8);
      }
      assert.equal(score.loss,0);
    }
    assert.equal(d.summary.passes,true);
    if(day==='nov'){
      assert.equal(d.summary.delay.n,98);
      assert.ok(d.summary.queue.change>0);
      const head=key=>d.evidence[2][key].flatMap(([n,state])=>Array(n).fill(state)).slice(0,620);
      for(const [idx,seconds] of [[1,394],[5,360]]){
        assert.ok(head('prior').every(s=>s[idx]==='?'));
        assert.equal(head('trial').filter(s=>s[idx]!=='?').length,seconds);
      }
    }else{
      assert.equal(d.summary.delay.n,94);assert.equal(d.summary.delay.gain,7);
      assert.ok(d.byDirection.westbound.change>0);
    }
  }
});
