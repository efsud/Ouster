/* Deterministic offline schedule search. A reverse Q update is exact on
 * a visited prefix because there is one successor for each action. */
'use strict';
const assert=require('node:assert/strict');
const {environment,hold}=require('./sr436_sandbox_env.cjs');
const budget=384,learnSeed=4361215,randomSeed=4361216;

function rng(seed){
  assert.ok(Number.isInteger(seed)&&seed>0&&seed<4294967296);
  let state=seed>>>0;
  return ()=>{
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return (state>>>0)/4294967296;
  };
}
function grid(options){
  assert.equal(options.length,7);
  let plans=[[]];
  for(const legal of options){
    assert.equal(legal[0],'hold');
    assert.ok(legal.every(x=>typeof x==='string'&&x.length));
    assert.equal(legal.length,new Set(legal).size);
    plans=plans.flatMap(p=>legal.map(x=>p.concat(x)));
  }
  return plans;
}
function indexOfBest(runs,lo=0,hi=runs.length){
  assert.ok(lo>=0&&hi<=runs.length&&hi>lo);
  let best=lo;
  for(let i=lo+1;i<hi;i++)if(runs[i].value>runs[best].value)best=i;
  return best;
}
function summarize(runs){
  const n=runs.length,best=indexOfBest(runs),alternative=indexOfBest(runs,1);
  const curve=[1,8,32,128,n].filter((v,i,a)=>v<=n&&a.indexOf(v)===i)
    .map(count=>({count,best:runs[indexOfBest(runs,0,count)].value}));
  return {n,best,alternative,curve};
}
function learn(options,score,n=budget,seed=learnSeed){
  const sizes=options.map((_,i)=>options.slice(i+1).reduce((k,actions)=>k*actions.length,1));
  assert.ok(Number.isInteger(n)&&n>=2&&n<=sizes[0]*options[0].length);
  const random=rng(seed),episodes=[],states=new Map();
  const sim=environment(options,score);
  function actions(s){
    const key=JSON.stringify(s.prefix);
    if(!states.has(key))states.set(key,s.available.map(code=>({code,visits:0,q:-7,first:Infinity})));
    return states.get(key);
  }
  function choose(xs){return xs[Math.floor(random()*xs.length)];}
  for(let e=0;e<n;e++){
    const eps=.65-.55*e/(n-1),path=[];
    let s=sim.reset(),value;
    while(!s.terminal){
      const all=actions(s),open=all.filter(item=>item.visits<sizes[s.prefix.length]);
      assert.ok(open.length);
      const highest=Math.max(...open.map(item=>item.q));
      const action=e===0?open[0]:choose(random()<eps?open:open.filter(x=>x.q===highest));
      const changed=sim.step(action.code);
      path.push({all,action,r:changed.reward});
      s=changed.state;
      if(s.terminal)value=changed.reward;
    }
    assert.ok(value> -7&&value<=2);
    let continuation=0;
    for(const {all,action,r} of path.reverse()){
      // Learning rate and discount both one. Include exhausted actions in
      // the target and final policy, even though exploration skips them.
      const target=r+continuation;
      assert.ok(target>=action.q);
      if(target>action.q)action.first=e;
      action.visits++;
      action.q=target;
      continuation=Math.max(...all.map(a=>a.q));
    }
    episodes.push({plan:s.prefix,value,best:continuation});
  }
  const summary=summarize(episodes);
  const policy=[];
  for(let i=0;i<options.length;i++){
    const visited=states.get(JSON.stringify(policy)).filter(x=>x.visits>0);
    const best=visited.reduce((a,b)=>b.q>a.q||b.q===a.q&&b.first<a.first?b:a);
    assert.equal(best.q,episodes[summary.best].value);
    policy.push(best.code);
  }
  assert.deepEqual(policy,episodes[summary.best].plan);
  assert.deepEqual(episodes[0].plan,hold());
  assert.equal(new Set(episodes.map(x=>JSON.stringify(x.plan))).size,n);
  return {...summary,seed,policy,episodes,states:states.size};
}

function randomSearch(options,score,n=budget,seed=randomSeed){
  const pool=grid(options),random=rng(seed);
  assert.ok(Number.isInteger(n)&&n>=2&&n<=pool.length);
  const episodes=[];
  for(let i=0;i<n;i++){
    const index=i===0?0:Math.floor(random()*pool.length);
    const [plan]=pool.splice(index,1);
    const value=score(Object.freeze(plan));
    assert.ok(Number.isFinite(value));
    episodes.push({plan,value});
  }
  const summary=summarize(episodes);
  return {...summary,seed,policy:episodes[summary.best].plan,episodes};
}

// Freeze a deliberately simple timing comparison and a decomposition of
// the best non-hold learned example without seeing any later outcomes.
function cases(options,trained,random){
  const fixed=['later','to-side','later','to-main','later','later','later'];
  const candidate=trained.episodes[trained.alternative].plan;
  const part=(plan,offset)=>plan.map(x=>(['earlier','later'].includes(x)===offset)?x:'hold');
  const plans={reference:hold(),fixedOffset:part(fixed,true),fixedSplit:part(fixed,false),fixedBoth:fixed,
    learned:trained.policy,random:random.policy,example:candidate,
    exampleOffset:part(candidate,true),exampleSplit:part(candidate,false)};
  for(const p of Object.values(plans)){
    assert.equal(p.length,7);
    assert.ok(options.every((xs,i)=>xs.includes(p[i])));
  }
  return plans;
}
module.exports={budget,learnSeed,randomSeed,rng,grid,summarize,learn,randomSearch,cases};
