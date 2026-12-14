'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {audit,compact,scan,explain,group}=require('../../scripts/sr436_phase_queue_evidence.cjs');
const {verifyEvidence}=require('../static/florida-phase-queues.js');
const track=(distance,seconds,options={})=>({class_type:1,direction:'eastbound',
  points:Array.from({length:seconds+1},(_,i)=>[i,90-distance,1]),...options});
const stats=(...tracks)=>explain(scan(tracks,100,'eastbound',300));
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-7);

test('one second per nearest eligible position and 15 required for a positive p95',()=>{
  const few=stats(track(12,14),track(24,14));
  assert.equal(few.cause,'few');assert.equal(few.fifteenth,null);assert.equal(few.p95,0);
  assert.equal(few.eligibleSeconds,14);assert.equal(few.counts.positive,14);
  const edge=stats(track(12,15),track(24,15));
  near(edge.p95,1.2);assert.equal(edge.fifteenth,12);
  const far=stats(track(12.1,300));
  assert.equal(far.cause,'distance');near(far.fifteenth,12.1);
  assert.equal(far.counts.tooFar,300);assert.equal(far.p95,0);
});

test('gap inside the line truncates the tail while the first gap may remove it',()=>{
  near(stats(track(11,60),track(23,60),track(36,60)).p95,23);
  near(stats(track(13,60),track(15,60)).p95,0);
  assert.equal(stats(track(0,30)).counts.zeroTail,30);
  assert.equal(stats(track(60,15)).counts.tooFar,15);
  assert.equal(stats(track(61,20)).counts.noPoint,300);
});

test('context, missing speed, turn and long time gaps remain distinguishable',()=>{
  const context=track(6,10,{stationary_context:true}),turn=track(5,20,{movement:{turn:'left'}});
  const z=stats(context,turn,track(3,25,{speed_available:false}),track(7,300,{method:'synthetic'}));
  assert.equal(z.counts.excluded,20);assert.equal(z.context,10);assert.equal(z.turnNearSeconds,20);
  assert.equal(z.counts.noSpeed,5);assert.equal(z.counts.noPoint,275);
  assert.equal(z.p95,0);
  const long=track(6,1,{points:[[0,86,1],[3.1,86,1]]});
  assert.equal(stats(long).points,0);
  const unknown=track(6,20,{movement:{},points:[[0,80,1],[1,85,1]]});
  assert.equal(stats(unknown).rateSeconds,0);assert.equal(stats(unknown).counts.positive,1);
});

test('westbound reverses the station axis and omits the opposite direction',()=>{
  const w=track(0,300,{direction:'westbound'});
  w.points.forEach(v=>{v[1]=119;});
  const result=explain(scan([w,track(12,150)],100,'westbound',300));
  near(result.p95,9);assert.equal(result.valid,300);assert.equal(result.rateSeconds,300);
  assert.equal(group([result]).zero,0);
});

const root=path.join(__dirname,'../..');
const dashboard=path.join(root,'dashboard/static/florida-simulation-phase-study.local.json');
const diagnostic=path.join(root,'dashboard/static/florida-simulation-phase-queue-evidence.local.json');
const skip=![dashboard,diagnostic,path.join(root,'data/frozen/florida/20261124T194525Z/snapshot.json')].every(x=>fs.existsSync(x));

test('November fully covered approaches reproduce reference and map, with all unscored bins omitted',{skip},()=>{
  const q=audit(),v=JSON.parse(fs.readFileSync(dashboard)).periods.nov;
  assert.equal(q.fragments,29343);assert.equal(q.completeCoverage,112);assert.equal(q.validation.length,9);
  assert.deepEqual(q.validation.filter(r=>r.scope==='corridor').map(v=>v.positive),[237,467,381]);
  assert.deepEqual(q.paired.counts,{noPoint:801,noSpeed:0,moving:2641,excluded:3638,tooFar:7902,zeroTail:0,positive:18});
  assert.equal(q.paired.valid,122217);assert.equal(q.paired.zero,50);assert.equal(q.paired.distance,50);
  assert.equal(q.paired.enoughRate,50);assert.equal(q.paired.eitherReaches,1);
  assert.ok(q.rows.filter(r=>r.paired&&r.p95>0).every(r=>r.i===4));
  const unpaired=q.rows.filter(r=>!r.paired);
  assert.equal(unpaired.length,53);
  assert.equal(unpaired.filter(r=>r.p95>0).length,23);
  assert.ok(q.rows.filter(r=>r.paired&&r.p95===0).every(r=>r.rateSeconds>=34&&r.counts.positive<=10));
  const local=compact(q);
  assert.deepEqual(local,JSON.parse(fs.readFileSync(diagnostic)));
  assert.ok(verifyEvidence(local,v));
  assert.equal(local.rows.length,59);
  assert.ok(!/source_key|session|payload|points|tracks|class_type|receipt/.test(JSON.stringify(local)));
  for(const change of [r=>r.start++,r=>r.rows.pop(),r=>r.rows[1]=r.rows[0],r=>r.rows[0].near=301,
    r=>r.rows[0].queue++,r=>r.rows[0].fifteenth=null,r=>r.rows[0].complete++]){
    const copy=structuredClone(local);change(copy);
    assert.equal(verifyEvidence(copy,v),false);
  }
});
