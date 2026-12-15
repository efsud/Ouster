'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {prepareNovember,paths,root}=require('../../scripts/sr436_plaza_trace.cjs');
const {makeRun,rightRate}=require('../../scripts/sr436_right_solver.cjs');
const {inputs,evidence,file,verifyResult}=require('../../scripts/sr436_right_study.cjs');
const {verifyControl}=require('../../scripts/sr436_shared_study.cjs');
const {experiment}=require('../../scripts/sr436_plaza_discharge.cjs');
test('only green can move, lower capacity remains binding and missing limits do nothing',()=>{
  for(const color of ['R','Y','?'])assert.equal(rightRate(.9,7,20,color),0);
  assert.equal(rightRate(.9,7,20,'G'),.35);
  assert.equal(rightRate(.2,7,20,'G'),.2);
  assert.equal(rightRate(.9,null,20,'G'),.9);
  for(const v of [3,6,12,16])for(const dx of [15,20])for(const rate of [0,.1,.5,.99]){
    const q=rightRate(rate,v,dx,'G');
    assert.ok(q<=rate&&q>=0&&q<=v/dx);
  }
});
const local=Object.values(paths).every(p=>fs.existsSync(path.join(root,p)))&&fs.existsSync(file('evidence'));
test('site and phase coverage cannot silently change and no later speed can enter early limits',{skip:!local},()=>{
  const {net}=prepareNovember(),ev=evidence();
  const before=inputs(net,ev);
  assert.equal(Object.keys(before.caps).length,6);
  assert.deepEqual([before.support[4][1],before.support[4][5],before.support[2][1],before.support[2][5]],[71,108,248,476]);
  for(const s of ev.sites)for(const a of Object.values(s.turns))a.later={cap:99};
  assert.deepEqual(inputs(net,ev),before);
  ev.sites[2].phases[2].ticks=[[7,'G']];
  assert.throws(()=>inputs(net,ev),/equivalence/);
  for(const caps of [{'2S':8},{'3W':22},{'1N':NaN},{'4E':-1},{'2E':8}])
    assert.throws(()=>makeRun(net,Array(3600).fill(0),caps));
});
test('first-half placebo reproduces the published control and movement balances',{skip:!local},()=>{
  const {net,profile,p}=prepareNovember();
  const base=makeRun(net,profile).advance(6);
  verifyControl(base,experiment(net,profile,0).advance(6),p,6);
  const trial=makeRun(net,profile,{'4E':17.8816}).advance(6);
  assert.deepEqual(trial,base);
  const result=verifyResult(base,trial,{},p,1,6);
  assert.equal(result.metrics.pass,false);
  trial.ledger['4E'][0][2].end++;
  assert.throws(()=>verifyResult(base,trial,{},p,1,6));
});
