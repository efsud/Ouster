'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {holdFlank,checkPair}=require('../../scripts/audit_florida_flank_holdback.cjs');
function flank(start,sign){
  return Array.from({length:9},(_,i)=>{
    const t=start+i*.25;return [t,sign*10*t,10];
  });
}
test('hide one second on both sides, retain an uninterrupted outer slope and preserve all samples',()=>{
  const left=flank(0,1),right=flank(7,1),original=structuredClone([left,right]);
  const a=holdFlank(left,true),b=holdFlank(right,false);
  assert.deepEqual(a.hidden.map(p=>p[0]),[2,1.75,1.5,1.25]);
  assert.deepEqual(b.hidden.map(p=>p[0]),[7,7.25,7.5,7.75]);
  assert.deepEqual([a.anchor.t,b.anchor.t,a.anchor.v,b.anchor.v],[1,8,10,10]);
  assert.equal(checkPair(left,right,'eastbound').state,'agreement');assert.deepEqual([left,right],original);
});
test('one bad flank vetoes the pair in either direction; exactly two metres passes',()=>{
  for(const sign of [-1,1]){
    const direction=sign===1?'eastbound':'westbound';
    const left=flank(0,sign),right=flank(7,sign);
    const baseline=checkPair(left,right,direction);
    assert(baseline.leftMAE<1e-12 && baseline.rightMAE<1e-12);
    for(const p of left.slice(-4))p[1]+=sign*2;
    const limit=checkPair(left,right,direction);
    assert.equal(limit.state,'agreement');assert.equal(limit.leftMAE,2);
    left.at(-1)[1]+=sign*.5;
    const bad=checkPair(left,right,direction);
    assert.equal(bad.state,'mismatch');assert.equal(bad.leftMAE,2.125);
    assert(bad.rightMAE<1e-12);
    assert.equal(holdFlank(left,true).anchor.v,10*sign);
  }
});
test('sparse, discontinuous, too short and invalid held samples cannot supply a flank check',()=>{
  assert.equal(holdFlank([],true),null);
  assert.equal(holdFlank(flank(0,1).slice(-5),true),null);
  assert.equal(holdFlank([[0,0],[.5,5],[1,10],[3,30],[3.25,32.5]],true),null);
  assert.equal(holdFlank([[0,0],[1,10],[2,20],[3,30]],false),null);
  const a=flank(0,1);a.at(-2)[0]=a.at(-1)[0];assert.equal(holdFlank(a,true),null);
  const b=flank(7,1);b[1][1]=NaN;assert.equal(checkPair(flank(0,1),b,'eastbound').state,'insufficient');
});
test('an inadmissible wider cubic is recorded separately from evidence against a pair',()=>{
  const a=flank(0,1),b=flank(7,1);for(const p of b)p[1]+=1000;
  assert.equal(checkPair(a,b,'eastbound').state,'infeasible');
  assert.equal(checkPair(flank(0,-1),flank(7,-1),'eastbound').state,'infeasible');
});
