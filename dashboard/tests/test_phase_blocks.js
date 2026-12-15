'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {pooled,threshold,evaluate}=require('../static/florida-phase-blocks.js');
const metric=(totalChange=-1,n=1,loss=0)=>({totalChange,n,loss,gain:0});
const block=()=>({delay:metric(),eb:metric(),wb:metric()});
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8);

test('multiplicities account for all ordered samples of either length',()=>{
  for(const k of [4,6]){
    const groups=Array.from({length:k},block),z=evaluate(groups);
    assert.equal(z.patterns,k===4?35:462);
    assert.equal(z.pass,k**k);assert.equal(z.total,z.eligible);
    assert.deepEqual(z.stats.wb.percentiles,[-1,-1,-1]);
    assert.equal(z.stats.wb.threshold.status,'stable');
    groups[0].delay=metric(0);
    const result=evaluate(groups);
    assert.equal(result.pass,k**k-1);assert.equal(result.stats.delay.tied,1);
  }
});

test('a pooled comparison weighs paired rows and applies one draw to all outcomes',()=>{
  const groups=Array.from({length:4},block);
  groups[0].wb=metric(6,3);
  groups[1].wb=metric(-5,1);
  const mixed=pooled(groups,'wb',[2,2,0,0]);
  assert.equal(mixed.n,8);near(mixed.change,.25);assert.equal(mixed.status,'higher');
  for(const g of groups)g.eb=metric(-g.wb.totalChange,g.wb.n);
  const z=evaluate(groups);
  assert.equal(z.pass,z.results['lower/tied/tied']||0);
  assert.equal(z.results['lower/lower/lower'],undefined);
});

test('unpaired gains cannot replace a missing direction and lost coverage prevents a pass',()=>{
  const groups=Array.from({length:4},block);
  groups[0].wb={...metric(0,0),gain:3};
  groups[1].delay=metric(-1,1,1);
  const z=evaluate(groups);
  assert.equal(z.stats.wb.unsupported,1);
  assert.equal(z.stats.delay.lost,4**4-3**4);
  assert.equal(z.pass,3**4-1);
  assert.equal(z.eligible,z.pass);
  assert.equal(z.stats.delay.threshold.status,'unsupported');
  assert.throws(()=>evaluate(groups.slice(1)));
  groups[0].wb.n=-3;assert.throws(()=>evaluate(groups));
});

test('a weight boundary keeps every time block and identifies when a count can rise',()=>{
  const blocks=Array.from({length:4},block);
  blocks[0].wb=metric(2);
  const z=threshold(blocks,'wb');
  near(z.radius,(1+4e-8)/(5+2e-8));
  assert.deepEqual(z.signs,[1,-1,-1,-1]);
  const where=r=>pooled(blocks,'wb',z.signs.map(s=>1+s*r));
  assert.ok(where(z.radius-.001).change<1e-8);
  assert.ok(where(z.radius+.001).change>1e-8);
  blocks[0].wb=metric(4);
  assert.equal(threshold(blocks,'wb').status,'already fails');
});

test('tied counts pass and tied delay fails at the original tolerance',()=>{
  const groups=Array.from({length:4},block);
  for(const g of groups){g.eb=metric(1e-8);g.wb=metric(-1e-8);}
  assert.equal(evaluate(groups).pass,256);
  for(const g of groups)g.delay=metric(-1e-8);
  assert.equal(evaluate(groups).pass,0);
  assert.equal(threshold(groups,'delay').status,'already fails');
  assert.equal(threshold(groups,'eb').status,'stable');
});
