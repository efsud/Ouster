'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {longestDwell, checkWitness, centerSlowTime, summarizePath, witnessDistance} = require('../../scripts/audit_florida_hidden_stops.cjs');
function close(a,b) { assert(Math.abs(a-b)<1e-6, a+' versus '+b); }
function witness(d,t,u,v,lo,hi,a=6) {
  const result=longestDwell(d,t,u,v,lo,hi,a);
  assert(result);
  checkWitness(result,d,t,u,v,lo,hi,a);
  return result;
}

test('braking distance, deadlines and a two-second boundary dwell',()=>{
  const result=witness(24,6,12,12,0,24);
  close(result.stopAt,12); close(result.dwell,2);
  for (const [t,x] of [[0,0],[1,9],[2,12],[3,12],[4,12],[5,15],[6,24]]) close(witnessDistance(result,t),x);
  close(witness(24,4,12,12,12,12).dwell,0);
  assert.equal(longestDwell(23,100,12,12,0,23),null);
  assert.equal(longestDwell(24,3.99,12,12,0,24),null);
  assert.equal(longestDwell(24,6,12,12,13,19),null);
  assert.equal(longestDwell(24,6,12,12,13,12),null);
});

test('rest endpoints, clipped footprint and a cruise at the speed cap',()=>{
  close(witness(60,10,0,0,0,60).dwell,10-2*Math.sqrt(60/6));
  close(witness(60,10,0,0,30,30).dwell,10-4*Math.sqrt(30/6));
  close(witness(700,30,0,0,0,700).dwell,30-700/35-35/6);
  const forward=witness(104,30,8,16,20,56), reverse=witness(104,30,16,8,48,84);
  close(forward.dwell,reverse.dwell); close(forward.stopAt,104-reverse.stopAt);
});

// Independent time-domain calculation. Integrate the upper velocity envelope
// from rest to speed v in t seconds and invert that area by bisection.
function fastTime(d,v,a) {
  let lo=v/a, hi=lo+1;
  function maxDistance(t) {
    const knots=[0,t,35/a,(t+v/a)/2,t-(35-v)/a]
      .filter(x=>x>=0 && x<=t).sort((x,y)=>x-y);
    const maxV=x=>Math.min(a*x,35,v+a*(t-x));
    return knots.slice(1).reduce((sum,x,i)=>sum+(x-knots[i])*(maxV(x)+maxV(knots[i]))/2,0);
  }
  while (maxDistance(hi)<d) hi*=2;
  for(let i=0;i<55;i++){
    const m=(hi+lo)/2;
    if(maxDistance(m)>=d)hi=m;else lo=m;
  }
  return (lo+hi)/2;
}
test('independent time-domain search agrees across boundary speeds, asymmetric footprints and caps',()=>{
  for(const [d,u,v,low,high,a] of [[65,9,16,10,30,6],[250,33,25,30,160,6],
    [700,35,34,100,450,6],[260,13,23,77,113,3],[60,0,0,0,60,3],[100,17,0,60,99,6]]) {
    const t=150, start=Math.max(low,u*u/(2*a)), end=Math.min(high,d-v*v/(2*a));
    const times=Array.from({length:101},(_,i)=>{
      const x=start+(end-start)*i/100;
      return fastTime(x,u,a)+fastTime(d-x,v,a);
    });
    close(witness(d,t,u,v,low,high,a).dwell,t-Math.min(...times));
  }
});
test('clip slow chords in each direction, and exclude a gap touching only the entry',()=>{
  const measured=[[0,-80,0],[10,-60,0],[12,-60,0],[18,0,0]];
  for(const sign of [1,-1]){
    const pts=measured.map(([t,x,v])=>[t,30+sign*x,v]);
    const r=centerSlowTime(pts,sign,30);close(r.slow,7);close(r.longestFlat,2);
    const p={direction:sign===1?'eastbound':'westbound',points:[[0,30-sign*90,10],[2,30-sign*70,10]]};
    assert.equal(summarizePath(p,30).overlap,false);
  }
  // 70 m at 5 m/s has no slow chord. With the same endpoints a stopped
  // alternative also exists 5 m inside the footprint at the stricter 3 m/s².
  const q=summarizePath({direction:'eastbound',points:[[0,-70,5],[14,0,5]]},0);
  assert(q.possible && !q.centerSlow && q.interiorGentle);
});
