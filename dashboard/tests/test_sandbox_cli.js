'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {execute,report}=require('../../scripts/sr436_sandbox.cjs');
const {digest,stages}=require('../../scripts/sr436_sandbox_study.cjs');

test('reader unwraps sealed study results once, then reads all completed stages without a second run',()=>{
  const state={parents:{},prior:{}};
  const mode={refs:{reference:'a'},rows:{a:{changes:{full:{qualifies:false,value:0}}}}};
  const trial={n:2,best:1,episodes:[{value:0},{value:.1}]};
  const values={freeze:{info:{plans:5},control:{change:{value:0}}},
    train:{agent:trial,random:trial,fresh:[1]},grid:{feasible:1,total:5,qualifies:0,gaps:{}},
    validate:{timed:mode},diagnostic:{timed:mode,flat:mode}};
  let calls=0;
  const api={stages,provenance:()=>({}),history:()=>state,run:stage=>{
    calls++;
    const result={stage,...values[stage]},hash=digest(result);
    state.prior[stage]=result;state.parents[stage]=hash;
    return {hash,result};
  }};
  for(const stage of stages){
    const first=execute(stage,api);
    assert.equal(first.existing,false);
    assert.deepEqual(execute(stage,api),{...first,existing:true});
  }
  assert.equal(calls,5);
  assert.equal(execute('freeze',api).plans,5);
  assert.equal(execute('train',api).learned,.1);
  assert.equal(execute('grid',api).qualified,0);
  assert.equal(execute('diagnostic',api).flat.reference.full.value,0);
  assert.throws(()=>execute('bad',api));
  assert.throws(()=>report({hash:'',result:{stage:'train'}}));
});
