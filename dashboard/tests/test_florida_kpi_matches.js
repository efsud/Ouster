'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {verify}=require('../../scripts/verify_florida_kpi_matches.cjs');
const inventory=require('../static/sr436-access.json');

function recording() {
  return {start:0, end:3600, sites:inventory.sites.map((id,i)=>({id,station_m:200*i,tracks:[]}))};
}
function track(start, sign=1) {
  return {class_type:'2',direction:sign===1?'eastbound':'westbound',
    points:Array.from({length:25},(_,i)=>[start+i*.5,sign*(-75+5*i),10])};
}
test('withhold the stop-line observations in both directions; score each correct fragment once',()=>{
  const s=recording(),site=s.sites[0];
  site.tracks.push(track(1),track(200,-1));
  const copy=JSON.stringify(s), r=verify(s).byDirection;
  assert.equal(JSON.stringify(s),copy);
  for(const row of Object.values(r)){
    assert.deepEqual([row.correct,row.proposed,row.eligible,row.timed,row.positionCases],[1,1,1,1,1]);
    assert(row.sumPositionMAE<1e-8 && row.sumAbsoluteSeconds<1e-8);
  }
  site.tracks[0].points[13][1]-=2;
  const changed=verify(s).byDirection.eastbound;
  assert.equal(changed.correct,1);
  assert(changed.sumPositionMAE>0 && changed.sumAbsoluteSeconds>0);
  assert.equal(changed.delayCases,1);assert.equal(changed.wrongDelayCases,0);
  assert.equal(changed.sumAbsoluteDelayError,changed.sumAbsoluteSeconds);
});
test('one-sided distractors can create a false association without an eligible true pair',()=>{
  const s=recording(), a=track(10), b=track(10);
  a.points=a.points.slice(0,8); b.points=b.points.slice(17);
  s.sites[0].tracks=[a,b,track(1196)];
  const r=verify(s).byDirection.eastbound;
  assert.deepEqual([r.correct,r.proposed,r.eligible,r.timed],[0,1,0,0]);
});
test('missing Florida stations cannot produce a corridor verification',()=>{
  const s=recording();s.sites.pop();assert.equal(verify(s),null);
});
test('a false arrival changes the delay for a departure with an observed entry and hidden stop',()=>{
  const s=recording(), original=track(10), rival=track(10);
  original.points.forEach((p,i)=>{p[0]+=.5*Math.min(5,Math.max(0,i-10));});
  rival.points=rival.points.slice(17);
  s.sites[0].tracks.push(original,rival);
  const r=verify(s).byDirection.eastbound;
  assert.deepEqual([r.eligible,r.proposed,r.correct,r.delayCases,r.wrongDelayCases],[1,1,0,1,1]);
  assert(Math.abs(r.sumAbsoluteDelayError-1.5)<1e-8);
});
