'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {fifoRetained,gatePassage,localOrder}=require('../../scripts/audit_florida_fifo.cjs');

function brute(pairs) {
  let best=0;
  for (let mask=0; mask<2**pairs.length; mask++) {
    const keep=pairs.filter((_,i)=>mask&(1<<i));
    if (keep.every(a=>keep.every(b=>(a[0]-b[0])*(a[1]-b[1])>=0))) best=Math.max(best,keep.length);
  }
  return best;
}
test('ties can be ordered favorably at either end, independent of input order',()=>{
  for (const pairs of [[], [[1,9]], [[2,3],[1,6],[1,5],[2,6]], [[0,3],[1,2],[2,1]],
      [[2,3],[1,4],[1,2],[3,1],[2,2],[3,3],[1,3]]]) {
    assert.equal(fifoRetained(pairs),brute(pairs));
    assert.equal(fifoRetained([...pairs].reverse()),brute(pairs));
  }
});
function track(direction='eastbound') {
  const sign=direction==='eastbound'?1:-1;
  return {direction,class_type:'2',source_key:['session','car','2'],observed_class_counts:{2:4},
    original_receipt_start:101,original_receipt_end:104,points:[-55,-45,-25,-15].map((x,i)=>[i+1,200+sign*x,10])};
}
const snapshot={time_basis:'receipt',start:100},site={station_m:200};
test('a single measured run brackets two common stations on either carriageway',()=>{
  for (const d of ['eastbound','westbound']) {
    const p=gatePassage(track(d),site,snapshot);
    assert.deepEqual([p.first.left,p.first.right,p.second.left,p.second.right],[1,2,3,4]);
  }
});
test('separate clocks, gaps, estimated fragments and repeated gate passages abstain',()=>{
  const tr=track();
  assert.equal(gatePassage(tr,site,{...snapshot,time_basis:'receipt_debursted'}),null);
  assert(gatePassage({...tr,original_receipt_offsets_s:[1,2,3,4]},site,{...snapshot,time_basis:'receipt_debursted'}));
  assert.equal(gatePassage({...tr,method:'curve'},site,snapshot),null);
  assert.equal(gatePassage({...tr,original_receipt_offsets_s:[1,1.2,3.5,4]},site,snapshot),null);
  assert.equal(gatePassage({...tr,original_receipt_offsets_s:[0,1,2,3]},site,snapshot),null);
  const xs=[145,155,145,155,175,185];
  assert.equal(gatePassage({...tr,original_receipt_end:106,points:xs.map((x,i)=>[i+1,x,10])},site,snapshot),null);
});
function pass(first,second,session='session') {
  return {first:{left:first,right:first+0.25},second:{left:second,right:second+0.25},session};
}
test('report order reversals only for separated brackets in the same receiving session',()=>{
  assert.deepEqual(localOrder([pass(0,8),pass(1,6),pass(3,6.25),pass(9,12),pass(0.1,8,'other')]),
    {passages:5,nearby:2,same:0,reversed:1,unresolved:1});
  assert.equal(localOrder([pass(0,5),pass(1,6),pass(2,7)]).same,2);
  assert.equal(localOrder([pass(0,7),pass(1,5),pass(1,4),pass(2,3)]).unresolved,3);
});
