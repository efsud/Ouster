'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {gateTimes,classifyBin} = require('../../scripts/audit_florida_gate_bins.cjs');
const {estimatedPositions} = require('../static/westbound-motion.js');

test('restrict estimated gate events to the interior and mirror westbound coordinates',()=>{
  assert.equal(gateTimes([[2,100,5],[4,110,5],[6,120,5]],1,115).center,5);
  assert.equal(gateTimes([[2,100,5],[4,90,5],[6,80,5]],-1,-85).center,5);
  assert.equal(gateTimes([[2,100],[4,110]],1,110),null);
  assert.equal(gateTimes([[2,100],[4,110]],1,100),null);
});

test('separate time-bin agreement from uncertain motion at both scales and in both directions',()=>{
  for (const sign of [1,-1]) {
    const points=[[0,0,10],[8,sign*80,10]];
    const range=estimatedPositions(points,sign===1?'eastbound':'westbound');
    assert.equal(classifyBin(range,sign,40,600,4,300),'anchors');
    assert.equal(classifyBin(range,sign,40,596,4,300),'unresolved');
    assert.equal(classifyBin(range,sign,40,596,4,1),'unresolved');
    assert.equal(classifyBin(range,sign,1,596,0.1,300),'envelope');
    assert.equal(classifyBin(range,sign,79,596,7.9,300),'envelope');
  }
});

test('the right anchor exactly on a bin boundary is later than the strictly interior crossing',()=>{
  const range={start:0,end:1,at(){throw Error('anchors alone suffice')}};
  assert.equal(classifyBin(range,1,2,599,0.5,300),'anchors');
});

test('a non-anchor equality with the gate is unresolved, including a potential dwell',()=>{
  const range={start:0,end:2,at(){return [5,5]}};
  assert.equal(classifyBin(range,1,5,599,0.4,300),'unresolved');
  assert.equal(classifyBin(range,1,5,599,1.2,300),'unresolved');
});

test('piecewise linear gate timing can differ from a known accelerating curve',()=>{
  for (const sign of [1,-1]) {
    // x(t)=t² on [0,2]. At x=1 the sampled chord crosses at 0.5 s.
    const times=gateTimes([[0,0,0],[2,4*sign,4]],sign,1);
    assert.equal(times.center,0.5);
    assert(Math.abs(times.curve-1)<1e-10);
  }
});
