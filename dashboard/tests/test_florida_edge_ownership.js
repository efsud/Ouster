'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const {checkOwnership,isClear,corrected,compareEvents}=require('../../scripts/check_florida_edge_ownership.cjs');

function fixture() {
  const key=['session','local'];
  const parent={source_key:[...key,'1'],points:[[8,0],[10,10]], original_receipt_start:1018,original_receipt_end:1020};
  const e={key,side:'departure',indices:[0,0],block:'A|B',direction:'eastbound',curve:[[10,10],[20,60]],
    points:[[1010,1020,10,true],[1010.4,1020.4,12,false],[1010.8,1020.8,14,true]]};
  return {s:{start:1000,sites:[{id:'A',tracks:[parent]}]},e};
}
test('the common anchor is excluded and receipt keys are scoped to the local session',()=>{
  const {s,e}=fixture();
  s.sites[0].tracks.push({source_key:['another','local','1'],points:[[10.4,12],[10.8,14]],
    original_receipt_start:1020.4,original_receipt_end:1020.8});
  checkOwnership([e],s);
  assert(isClear(e));assert.equal(e.samples.length,2);
});
test('a sampled row in another fragment has the same original receipt on a corrected clock',()=>{
  const {s,e}=fixture();
  s.sites[0].tracks.push({source_key:e.key,points:[[10.8,14],[12,20]],original_receipt_offsets_s:[20.8,22],
    original_receipt_start:1020.8,original_receipt_end:1022});
  checkOwnership([e],s);
  assert.deepEqual([...e.visible],[1020.8]);assert(!isClear(e));
});
test('an interval overlap is withheld even without a repeated plotted measurement',()=>{
  const {s,e}=fixture();
  s.sites[0].tracks.push({source_key:e.key,points:[[10.1,11],[10.7,13]],
    original_receipt_start:1020.1,original_receipt_end:1020.7});
  checkOwnership([e],s);
  assert.equal(e.visible.size,0);assert(e.otherSpan);assert(!isClear(e));
});
test('two proposals claiming the same samples are both withheld',()=>{
  const {s,e}=fixture(),other=structuredClone(e);
  checkOwnership([e,other],s);
  for (const claim of [e,other]) {assert.equal(claim.shared.size,2);assert(!isClear(claim));}
});
test('the fitted half joins measured samples to the midpoint and preserves the opposite anchor',()=>{
  const curve=[[0,0],[1,2],[3,6],[6,12],[10,20]];
  const outgoing={samples:[[100.5,100.5,1.5,true],[101,101,3,true]],fit:[1,5,1]};
  const incoming={samples:[[109,109,19,true]],fit:[9,5,1]};
  const path=corrected(curve,{departure:outgoing,arrival:incoming},100);
  assert.deepEqual(path,[[0,0],[.5,1.5],[1,3],[3,6.5],[5,10],[6,12.25],[9,19],[10,20]]);
});
test('reports bin migrations even when identities and hour counts agree',()=>{
  const a=new Map([['A|eastbound',new Map([['a',299.99],['b',410]])]]);
  const b=new Map([['A|eastbound',new Map([['a',300.04],['b',410]])]]);
  const [r]=compareEvents(a,b,600);
  assert.deepEqual(r.bins,[[1,0],[1,2]]);assert.equal(r.movedBin,1);assert.equal(r.shifted,1);
  assert.equal(r.gained+r.lost,0);
});
test('a nearby unsampled receipt cannot be claimed as the displayed centisecond sample',()=>{
  const {s,e}=fixture();
  s.sites[0].tracks.push({source_key:e.key,points:[[10.4,12],[10.7,13]],
    original_receipt_start:1020.399,original_receipt_end:1020.7});
  checkOwnership([e],s);
  assert.equal(e.visible.size,0);
  assert(e.otherSpan);
});
test('two distinct raw times can lie on the same side of the rounded plotting boundary',()=>{
  const {s,e}=fixture();
  e.points[0][0]=1009.996;e.points[1][0]=1009.998;
  checkOwnership([e],s);
  assert(e.timeOrder);assert(!isClear(e));
});
