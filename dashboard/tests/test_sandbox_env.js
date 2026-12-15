'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {hold,checkRun,metrics,reward,weights,guard,environment}=require('../../scripts/sr436_sandbox_env.cjs');
const {makeRun}=require('../../scripts/sr436_shared_turn.cjs');

test('seven separate legal decisions, one terminal score, deterministic reset and no raw overrides',()=>{
  const calls=[];
  const choices=hold().map((_,i)=>['hold',i%2?'earlier':'to-side']);
  const env=environment(choices,p=>{calls.push(p);return 1.25;});
  assert.throws(()=>env.step('hold'));
  let s=env.reset();
  assert.deepEqual(s.prefix,[]);
  assert.throws(()=>s.available.push('to-main'));
  choices[0].push('earlier');
  for(const bad of ['earlier',false,null,undefined,[],{offset:5},'__proto__'])assert.throws(()=>env.step(bad));
  for(let i=0;i<7;i++){
    assert.equal(s.prefix.length,i);
    const step=env.step(s.available[1]);
    assert.equal(step.reward,i===6?1.25:0);
    assert.equal(step.state.terminal,i===6);
    s=step.state;
  }
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0],s.prefix);
  assert.deepEqual(s.available,[]);
  assert.throws(()=>env.step('hold'));
  assert.deepEqual(env.reset().prefix,[]);
  const broken=environment(choices,()=>NaN);
  broken.reset();
  for(let j=0;j<6;j++)broken.step('hold');
  assert.throws(()=>broken.step('hold'),/Invalid terminal/);
  assert.throws(()=>environment([['hold']],()=>0));
});

function outcome(){
  const arm=n=>({approaches:n,demand:100,delay:20,time:1000,queue:20,
    blocked:20,backlog:14,served:80,trips:78,throughExit:14,wait:120});
  return {first:1,end:4,east:arm(7),west:arm(7),main:arm(14),side:arm(13),final:100};
}

test('a better arterial delay cannot compensate any single hard violation',()=>{
  const a=outcome(),b=outcome();
  const same=reward(a,b);
  assert.equal(same.value,0);assert.ok(same.feasible&&!same.qualifies);
  assert.ok(Math.abs(Object.values(weights).reduce((x,y)=>x+y)-1)<1e-12);
  b.main.delay=10;
  const win=reward(a,b);
  assert.ok(win.qualifies&&win.value>0);
  assert.equal(win.value,.30*20/32);
  for(const [g,fields] of Object.entries(guard))for(const k of fields){
    const loss=structuredClone(b);
    loss[g][k]+=['served','trips','throughExit'].includes(k)?-1:1;
    const v=reward(a,loss);
    assert.deepEqual(v.failures,[g+'.'+k]);
    assert.ok(!v.feasible&&!v.qualifies&&v.value< -2);
  }
  b.final++;assert.deepEqual(reward(a,b).failures,['final']);
  b.final--;b.main.delay=null;assert.throws(()=>reward(a,b));
  b.main.delay=10;b.west.demand++;assert.throws(()=>reward(a,b));
  b.west.demand--;b.side.approaches--;assert.throws(()=>reward(a,b));
  assert.throws(()=>reward(a,{...a,end:6}));
});

test('waiting outside, receiving constraints and all unfinished vehicles carry costs',()=>{
  const a=outcome();
  for(const k of ['time','blocked','queue']){
    const b=outcome();b.main[k]+=10;
    const cost=reward(a,b);
    assert.ok(cost.raw<0&&!cost.qualifies);
    assert.equal(reward(b,a).raw,-cost.raw);
  }
  const b=outcome();b.side.time+=100;b.main.delay-=.01;
  assert.ok(!reward(a,b).qualifies);
});

// Every approach, rate, turn fraction and clock here is artificial. The
// cell count, approach count and two boundary positions exercise real code.
function synthetic(){
  let links=0;
  const sites=Array.from({length:7},(_,i)=>{
    const approaches={};
    for(const arm of 'EWNS'){
      if(i===2&&arm==='S')continue;
      const main='EW'.includes(arm);
      const outer=!main||(arm==='W'&&i===0)||(arm==='E'&&i===6);
      const added=outer?0:links++<4?12:11;
      const rate=outer?(main ? .75 : .14):0;
      approaches[arm]={length:60+18*added,speed:17.8816,groups:{shared:main?3:1},
        turnCounts:[80,10,10],rate:Array(12).fill(rate),destinations:{E:'WSN',W:'ENS',N:'SEW',S:'NWE'}[arm],
        phases:{E:[2,5,2],W:[6,1,6],N:[8,3,8],S:[4,7,4]}[arm]};
    }
    const runs=[[40,'RGRRRGRR'],[3,'RYRRRYRR'],[2,'RRRRRRRR'],[10,'GRRRGRRR'],[3,'YRRRYRRR'],
      [2,'????????'],[22,'RRRGRRRG'],[3,'RRRYRRRY'],[2,'RRRRRRRR'],[8,'RRGRRRGR'],[3,'RRYRRRYR'],[2,'RRRRRRRR']];
    return {name:'Synthetic '+i,approaches,template:{runs,cycle:100,anchor:17,main:0,side:6},
      replay:Array.from({length:36},()=>structuredClone(runs)).flat()};
  });
  return {net:{sites},profile:Array(3600).fill(.75)};
}

test('full-network source, movement, occupancy, queue and exposure ledgers close and detect corruption',()=>{
  const {net,profile}=synthetic();
  const solver=makeRun(net,profile,{shared:false});
  const first=checkRun(net,solver.advance(1));
  const second=checkRun(net,solver.advance(2));
  const left=metrics(first),right=metrics(second,2,true),all=metrics(second,1,true);
  assert.equal(Object.keys(all.arms).length,27);
  assert.equal(all.east.approaches,7);assert.equal(all.west.approaches,7);
  assert.equal(all.side.approaches,13);
  assert.equal(all.main.unknown,14*3*2*6);
  for(const g of ['east','west','main','side']){
    for(const k of ['time','trips','delaySeconds','served','entries','wait','blocked']){
      assert.ok(Math.abs(left[g][k]+right[g][k]-all[g][k])<1e-6,k);
    }
    assert.equal(left[g].backlog,right[g].startingBacklog);
    assert.equal(all[g].delay,all[g].delaySeconds/all[g].trips);
  }
  assert.equal(reward(all,all).value,0);
  for(const edit of [
    r=>r.density[0][3]++,
    r=>r.audit.phaseHash='',
    r=>r.audit.final++,
    r=>r.bins['0W'][0].count++,
    r=>r.bins['4N'][0].moves[1].arrivals++,
    r=>r.bins['1E'][0].moves[2].offered++,
    r=>r.bins['2W'][0].vehicleSeconds++,
    r=>r.bins['5S'][0].green++,
    r=>r.bins['6E'][0].extraOffered++,
    r=>r.bins['6W'][0].queueMax=70
  ]){
    const bad=structuredClone(first);edit(bad);
    assert.throws(()=>checkRun(net,bad));
  }
});

test('no future demand or phase leaks and different counterfactuals share the same warm-up',()=>{
  const {net,profile}=synthetic();
  const solve=(n,p)=>checkRun(n,makeRun(n,p).advance(1));
  const ref=solve(net,profile),later=structuredClone(net),p=profile.slice();
  const n=net.sites[0].template.runs.length;
  assert.equal(later.sites[0].replay.slice(0,3*n).reduce((t,[len])=>t+len,0),300);
  later.sites[0].replay[3*n][1]='????????';
  later.sites[6].approaches.E.rate[1]=.25;p.fill(.25,300,600);
  assert.deepEqual(solve(later,p),ref);
  const shifted=structuredClone(net);
  for(const [k,run] of shifted.sites[3].replay.entries()){
    if(k%n===0)run[0]+=5;
    if(k%n===6)run[0]-=5;
  }
  const after=solve(shifted,profile);
  for(const k of ['initial','initialOutside','originInitial','entered'])assert.deepEqual(after.audit[k],ref.audit[k]);
  assert.notEqual(after.audit.phaseHash,ref.audit.phaseHash);
  assert.notDeepEqual(after.density,ref.density);
  assert.ok(Number.isFinite(reward(metrics(ref),metrics(after)).value));
});
