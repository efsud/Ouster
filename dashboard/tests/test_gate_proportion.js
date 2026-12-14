'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {factorEvidence,factorVerdict}=require('../static/florida-gate-checks.js');

test('a missing period cannot be treated as feasible or incompatible',()=>{
  const r={status:'unsupported'};
  assert.equal(factorVerdict(r),'Insufficient data');
  assert.match(factorEvidence(r,43.5),/at least one/);
  assert.match(factorEvidence({status:'compatible',upper:null},43.5),/No entries/);
});
test('show exact numerator terms and America/New_York times on opposing constraints',()=>{
  const origin=Date.parse('2026-11-13T16:00:00-05:00')/1000;
  const left={origin,period:'pm',first:7,last:8,entries:331,downstream:439};
  const right={origin,period:'pm',first:21,last:23,entries:505,downstream:521};
  const r={left,right,status:'incompatible',lower:[791,662],upper:[1129,1010]};
  assert.equal(factorVerdict(r),'No common factor');
  const msg=factorEvidence(r,43.5);
  assert.match(msg,/16:30:00–16:40:00.*439 − 43.5.*331.*1.1949/);
  assert.match(msg,/17:40:00–17:55:00.*521 \+ 43.5.*505.*1.1178/);
  assert.match(factorEvidence({zero:{...left,entries:0}},43.5),/exceed storage/);
  assert.match(factorVerdict({status:'compatible',unity:true}),/Includes 1/);
});
