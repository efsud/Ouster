'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cycles,compare,fiveSeconds}=require('../../scripts/sr436_plaza_cycles.cjs');

function frame(signal,arrivals={}){
  return Array.from(signal,(phase,t)=>({phase,entry:arrivals[t]??0,upstream:3,segment:6,queue:20,
    fromPalm:1,fromSide:.5,exit:phase==='G'?1:0,trips:.5,entryLoss:0,receivingLoss:0,delaySeconds:.1}));
}

test('only full five-second buckets in a bracketed red or yellow interval contribute',()=>{
  const lines=frame('GGGYYRRRRRRRRGGGGGGG',{4:50,5:2,9:2,12:50});
  const [r]=cycles(lines,[80,4,13,0],[1]);
  assert.deepEqual([r.first,r.end,r.onset,r.release,r.bin,r.full],[5,10,3,13,1,true]);
  assert.deepEqual([r.observed,r.modeled,r.observedLead,r.modelLead,r.difference],[4,4,5.5,6,-.5]);
  assert.equal(r.exitFirstFive,5);
  assert.deepEqual([r.modeledFromPalm,r.modeledFromSide],[5,2.5]);
});

test('a missing phase or open edge at either end prevents assuming a complete stop interval',()=>{
  const signal='RRRRRGGGGGRRRRR?????RRRRRGGGGGRRRRR';
  assert.deepEqual(cycles(frame(signal),Array(7).fill(4),[]),[]);
  assert.throws(()=>cycles(frame('YYYYX'),[0],[]));
  assert.throws(()=>cycles(frame('GGGGG'),[2,1],[]));
});

test('additional margin, small model support, and incomplete reporting remain explicit',()=>{
  const trace=frame('GGGGGRRRRRRRRRRGGGGG',{6:.75});
  const [r]=cycles(trace,[2,1,0,3],[]);
  assert.equal(r.full,false);
  assert.equal(r.both,false);
  assert.equal(r.difference,null);
  const c=compare([r]);
  assert.deepEqual([c.paired,c.observedLead,c.modelLead,c.difference,c.omitOne],[0,null,null,null,null]);
  assert.deepEqual(c.missing,[5]);
  assert.deepEqual(cycles(trace,[2,1,0,3],[],1),[]);
});

test('a green release in the following interval stays out of the within-bin subset',()=>{
  const trace=frame('G'.repeat(295)+'R'.repeat(10)+'GGGGG',{296:1});
  const [r]=cycles(trace,Array(62).fill(1),[1,2]);
  assert.deepEqual([r.startBin,r.bin,r.full,r.both],[1,2,false,true]);
});

test('window weighting does not favor a heavily traveled phase and reports omissions',()=>{
  const a=cycles(frame('GGGGGRRRRRRRRRRGGGGG',{14:1}),[1,30,0,2],[1]);
  const b=cycles(frame('GGGGGRRRRRRRRRRGGGGG',{5:4}),[1,0,1,2],[1]);
  const stats=compare([...a,...b]);
  assert.deepEqual([stats.windows,stats.paired,stats.earlier,stats.later],[2,2,1,1]);
  assert.equal(stats.difference,-.5);
  assert.deepEqual(stats.omitOne,[-7.5,6.5]);
});

test('five-second trace distinguishes all service from completions that entered during replay',()=>{
  const [r]=fiveSeconds(frame('GGGGR',{0:1,2:1}),{entries:[7],completions:[4]});
  assert.deepEqual([r.observed,r.completed,r.entry,r.exit,r.trips,r.meanQueue],[7,4,2,4,2.5,20]);
});
