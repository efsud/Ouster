'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {referenceBin,predict} = require('../../scripts/audit_florida_passage_bins.cjs');

test('only concealed readings that establish a unique five-second bin can score it',()=>{
  assert.deepEqual(referenceBin([[0,-4],[.5,0],[.7,1]],1,0,1),{status:'resolved',bin:0});
  assert.deepEqual(referenceBin([[0,4],[.5,0],[.7,-1]],-1,0,1),{status:'resolved',bin:0});
  assert.deepEqual(referenceBin([[0,-1],[.3,1]],1,0,4.8),{status:'straddled',first:0,last:1});
  assert.equal(referenceBin([[0,.1],[.3,-.1],[.5,.1]],1,0,1).status,'recrossed');
  assert.equal(referenceBin([[.1,1],[.3,2]],1,0,4).status,'unbracketed');
  assert.equal(referenceBin([[0,-.1],[.3,0],[.5,-.1],[.7,1]],1,0,1).status,'recrossed');
});
test('a reported time needs both bounding sides, regardless of direction',()=>{
  for (const [direction,sign] of [['eastbound',1],['westbound',-1]]) {
    const p={direction,points:[[.1,0,10],[.6,5*sign,10],[1.1,10*sign,10]]};
    assert.equal(predict(p,0).state,'anchors');
    const nearEdge=predict(p,4.4);
    assert.equal(nearEdge.supported,false);
    assert.equal(nearEdge.bin,1);
    assert.equal(predict(p,4.4).gate,5);
  }
});
