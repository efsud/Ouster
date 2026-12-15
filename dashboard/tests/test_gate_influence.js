'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {influenceText}=require('../static/florida-gate-checks.js');
const row={bins:38,status:'incompatible',storageTest:{},
  influence:{usable:38,unsupported:0,current:38,extra:38,periods:{
    am:['conflict','conflict'],pm:['conflict','conflict'],nov:['conflict','conflict']}}};

test('one interval and one recording are separate sensitivity checks',()=>{
  assert.match(influenceText(row),/38 of 38.*38 of 38.*whichever single recording/);
  const other=structuredClone(row);
  other.influence.periods.nov=['possible','possible'];
  assert.match(influenceText(other),/omitting Nov 24 makes a common factor possible/);
  other.influence.current=28;other.influence.extra=0;
  assert.match(influenceText(other),/28 of 38.*0 of 38/);
});

test('hide stale reports and separate insufficient support',()=>{
  for(const delta of [{usable:39},{extra:39},{periods:{}},{current:-1},{usable:0}]){
    assert.equal(influenceText({...row,influence:{...row.influence,...delta}}),'');
  }
  assert.equal(influenceText({...row,storageTest:null}),'');
  assert.equal(influenceText({}),'');
  assert.match(influenceText({...row,bins:40,influence:{...row.influence,unsupported:2}}),/38 of 38.*2 omissions leave insufficient/);
});
