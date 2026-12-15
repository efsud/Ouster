'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chronological,negativeControl,inputs,estimate,sources,plan,result,study,confirm}=require('../../scripts/sr436_plaza_clock_study.cjs');
const {root}=require('../../scripts/sr436_plaza_trace.cjs');
const {modes}=require('../../scripts/sr436_plaza_clock_cases.cjs');
const has=p=>fs.existsSync(path.join(root,p));
const variants=modes.map(mode=>({check:{mode}}));

function sequence(commit=x=>x,change=false){
  const events=[];
  const trials=chronological(variants,v=>({advance(n){
    events.push([v.check.mode,n]);
    const trace=Array(n*300).fill(1);
    if(change&&n===12)trace[2]=7;
    return {density:Array(n).fill(0),trace,bins:{'4E':Array(n).fill(1)}};
  }}),(_,v,n)=>({mode:v.check.mode,n}),first=>{
    events.push('lock');
    return commit(first);
  });
  return {events,trials};
}

test('both half-hour summaries must survive a lock before subsequent simulation',()=>{
  assert.deepEqual(sequence().events,[['yellow',6],['continuous',6],'lock',['yellow',12],['continuous',12]]);
  assert.throws(()=>sequence(s=>s.reverse()),/not preserved/);
  assert.throws(()=>sequence(()=>{throw Error('lock failed');}),/lock failed/);
  assert.throws(()=>sequence(x=>x,true));
});

test('yellow-only test permits clock labels to change but no physical effects',()=>{
  const base={bins:{'4E':[{known:269,green:100,count:12,trips:13}]},
    density:[[20,31]],trace:[{phase:'?',onset:false,trips:1}]};
  const next=structuredClone(base);
  next.bins['4E'][0].known+=5;
  next.trace[0].phase='Y';
  negativeControl(next,base,1);
  for(const edit of [r=>r.trace[0].trips++,r=>r.density[0][0]++,r=>r.bins['4E'][0].count++,
    r=>r.bins['4E'][0].green++]) {
    const wrong=structuredClone(next);
    edit(wrong);
    assert.throws(()=>negativeControl(wrong,base,1));
  }
});

test('input inspection reuses the archived control and preserves the independent comparator',
  {skip:!sources.every(has)},()=>{
    const context=inputs(),before=JSON.stringify(context.data.net);
    const comparator=estimate(context.data);
    assert.deepEqual([comparator.early.plaza.n,comparator.later.plaza.n,comparator.hour.plaza.n],[4,4,8]);
    assert.equal(comparator.hour.west.change,0);
    assert.equal(comparator.hour.east.change,0);
    if(has(plan))assert.equal(confirm(plan,context.fixed).length,64);
    assert.equal(JSON.stringify(context.data.net),before);
  });

test('saved comparisons pass the same integrity checks without invoking a solver',
  {skip:!has(result)},()=>{
    const output=study();
    assert.equal(output.retained,'timed');
    for(const s of Object.values(output.stages[0])){
      assert.ok(s.same);
      for(const k of ['plaza','delay','west','east'])assert.ok(Math.abs(s.scored[k].change)<1e-8);
    }
  });
