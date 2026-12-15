'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {positionRange,estimatedPositions}=require('../static/westbound-motion.js');
test('both directions include a feasible stop and restart and close exactly at the anchors',()=>{
 for(const sign of [1,-1]){
  const dir=sign===1?'eastbound':'westbound',points=[[7,200,12],[13,200+sign*24,12]];
  const physical=positionRange(points,dir),padded=estimatedPositions(points,dir);
  assert.deepEqual(padded.at(7),[200,200]);assert.deepEqual(padded.at(13),[200+sign*24,200+sign*24]);
  assert.equal(padded.at(6),null);assert.equal(padded.at(14),null);
  for(let i=0;i<=60;i++){
   const s=i/10,x=200+sign*(s<=2?12*s-3*s*s:s<4?12:12+3*(s-4)**2);
   const [lo,hi]=physical.at(7+s),[a,b]=padded.at(7+s);
   assert(lo<=x+1e-8&&hi>=x-1e-8);
   const allowance=Math.min(1,2*s,2*(6-s))*(sign===1?1.6:2.5);
   assert(Math.abs((lo-a)-allowance)<1e-8 && Math.abs((b-hi)-allowance)<1e-8);
  }
 }
});
test('long gaps retain physical limits and speed-cap travel has a unique position',()=>{
 const range=estimatedPositions([[10,100,35],[30,800,35]],'eastbound');
 assert.equal(range.padding,0);assert.deepEqual(range.at(20),[450,450]);
});
test('unsupported endpoints yield no range',()=>{
 for(const pair of [[],[null,[1,4,2]],[[0,0,0],[1,30,0]],[[2,0,1],[1,30,1]],
  [[0,0,10],[1,-10,10]],[[0,0,36],[1,35,35]],[[0,0,0],[1,3,10]]])
  assert.equal(estimatedPositions(pair,'eastbound'),null);
 assert.equal(estimatedPositions([[0,0,10],[1,10,10]],'unknown'),null);
});
