'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {budget,rng,grid,summarize,learn,randomSearch,cases}=require('../../scripts/sr436_sandbox_learn.cjs');
const {hold}=require('../../scripts/sr436_sandbox_env.cjs');
const options=hold().map((_,i)=>i===1?['hold','to-side']:i===3?['hold','to-side','to-main']:['hold','earlier','later']);
const utility=p=>p.reduce((v,x,i)=>v+(options[i].indexOf(x)*(i+1))/100,0);
const key=x=>JSON.stringify(x.plan);

test('finite tree and random search use the same budget, seeded samples and first no-op',()=>{
  const plans=grid(options);
  assert.equal(plans.length,1458);assert.deepEqual(plans[0],hold());
  for(const f of [learn,randomSearch]){
    let calls=0;
    const result=f(options,p=>{calls++;return utility(p);});
    assert.equal(calls,budget);
    assert.deepEqual(result,f(options,utility));
    assert.notDeepEqual(result.episodes,f(options,utility,budget,75).episodes);
    assert.equal(new Set(result.episodes.map(key)).size,budget);
    assert.deepEqual(result.episodes[0].plan,hold());
    assert.equal(result.episodes[result.best].value,Math.max(...result.episodes.map(x=>x.value)));
    assert.deepEqual(result.policy,result.episodes[result.best].plan);
    assert.deepEqual(result.curve.map(x=>x.count),[1,8,32,128,384]);
    assert.equal(result.curve.at(-1).best,utility(result.policy));
    assert.throws(()=>f(options,utility,1459));
    assert.throws(()=>f(options,()=>NaN));
  }
  assert.throws(()=>rng(0));
});

test('exhaustive reverse Q backup agrees with an independent oracle, even with strong pair interactions',()=>{
  const score=p=>p[2]===p[5]?-4+utility(p):utility(p);
  const gridScores=grid(options).map(score);
  const result=learn(options,score,1458);
  assert.equal(score(result.policy),Math.max(...gridScores));
  let best=-Infinity;
  for(const e of result.episodes){
    best=Math.max(best,score(e.plan));assert.equal(e.best,best);
  }
  const small=options.map((a,i)=>i===0?a:['hold']);
  assert.equal(learn(small,utility,3).n,3);
});

test('a held policy and a rejected example remain distinct, ties prefer earlier visits',()=>{
  const score=p=>p.every(x=>x==='hold')?0:-5;
  const trained=learn(options,score,61),random=randomSearch(options,score,61);
  const plans=cases(options,trained,random);
  assert.equal(trained.best,0);assert.equal(trained.alternative,1);
  assert.deepEqual(plans.learned,plans.reference);
  assert.deepEqual(plans.example,trained.episodes[1].plan);
  assert.notDeepEqual(plans.example,plans.learned);
  assert.equal(summarize([{value:-6},{value:-5},{value:-5}]).best,1);
  for(const k of ['fixed','example']){
    const both=k==='fixed'?plans.fixedBoth:plans.example;
    for(let i=0;i<7;i++){
      const o=plans[k+'Offset'][i],s=plans[k+'Split'][i];
      assert.ok(o==='hold'||s==='hold');
      assert.equal(o==='hold'?s:o,both[i]);
    }
  }
});

test('greedy policy tie resolution follows the first best completed episode',()=>{
  const reward=p=>p[3]==='to-main'&&p[5]!=='earlier'?1:0;
  for(const seed of [1,7,11,56,913]){
    const trained=learn(options,reward,130,seed);
    const first=trained.episodes.find(e=>e.value===1);
    assert.ok(first);assert.deepEqual(first.plan,trained.policy);
  }
});
