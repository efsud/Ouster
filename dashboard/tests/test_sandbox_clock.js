'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {files,relations,eligiblePairs,rotation,transfer,select,library}=require('../../scripts/sr436_sandbox_clock.cjs');
const {clock,warmup}=require('../static/florida-simulation-engine.js');
const runs=[[48,'RGRRRGRR'],[4,'RYRRRYRR'],[4,'RRRRRRRR'],[36,'RRRGRRRG'],[4,'RRRYRRRY'],[4,'RRRRRRRR']];
const expand=r=>r.flatMap(([n,s])=>Array(n).fill(s));
const original=expand(runs);
const available=Object.values(files).every(f=>fs.existsSync(f));
const pair={main:0,side:3,signs:[-5,5]};

test('equal green budgets can differ from simultaneous indications',()=>{
  const base=['RRRRRRRR',...original,...original,original[0]];
  const shifted=base.map((s,i)=>s.slice(0,5)+base[(i+94)%100+1][5]+s.slice(6));
  const has=(pairs,a,b)=>pairs.some(([p,q])=>p===a&&q===b);
  assert.ok(has(relations(base).coincident,2,6));
  assert.ok(has(relations(shifted).equal,2,6));
  assert.ok(!has(relations(shifted).coincident,2,6));
  assert.ok(!has(relations(base).coincident,3,7),'Unused channels do not imply phase ties');
  const missing=base.map(s=>s.slice(0,5)+'?'+s.slice(6));
  assert.ok(!has(relations(missing).coincident,2,6));
  assert.ok(!has(relations(missing).equal,2,6));
});

test('exchanges require complete intervening reports, opposing reds, linked budgets and minimum donor time',()=>{
  assert.deepEqual(eligiblePairs(runs,[]),[pair]);
  assert.deepEqual(eligiblePairs(runs,[[2,6],[4,8]]),[pair]);
  assert.deepEqual(eligiblePairs(runs,[[2,4]]),[]);
  for(const [j,s] of [[0,'RG?RRGRR'],[2,'RRRRRRR?'],[3,'RGRGRRRG'],[3,'RRYGRRRG']]){
    const altered=structuredClone(runs);altered[j][1]=s;
    assert.deepEqual(eligiblePairs(altered,[]),[]);
  }
  const short=structuredClone(runs);short[3][0]=19;
  assert.deepEqual(eligiblePairs(short,[]),[{...pair,signs:[-5]}]);
  short[0][0]=19;assert.deepEqual(eligiblePairs(short,[]),[]);
});

test('reject partial exchanges, offset crops and a short first green after the common warm-up',()=>{
  for(const split of [-5,5]){
    const t=transfer(original,0,runs,pair,split);
    assert.equal(t.exchanges,36);
    assert.equal(transfer(original,50,runs,pair,split),null);
  }
  for(const shift of [-5,5]){
    assert.equal(rotation(original,0,shift),null);
    assert.equal(rotation(original,80,shift).offset,shift);
  }
  const short=structuredClone(runs);short[0][0]=18;short[3][0]+=30;
  assert.equal(rotation(expand(short),91,-5),null);
  assert.ok(rotation(expand(short),91,5));
  assert.throws(()=>rotation(original,80,1));
  assert.throws(()=>transfer(original,0,runs,pair,10));
});

test('November action masks and original colors are reproducible and reject tampering',{skip:!available},()=>{
  const {info,compile}=library(),net=JSON.parse(fs.readFileSync(files.original));
  const {rows}=info,base=Array(7).fill('hold'),initial=structuredClone(net);
  assert.equal(info.plans,1458);
  assert.deepEqual(rows.map(s=>s.template.anchor),[1099,1998,1491,1299,3371,2026,3375]);
  assert.deepEqual(rows.map(s=>s.template.cycle),[223,230,206,221,203,211,192]);
  assert.deepEqual(rows.map(s=>s.eligible),[23,26,4,25,8,21,22]);
  assert.deepEqual(rows[2].relations,{equal:[],coincident:[[3,8]]});
  assert.deepEqual(rows[4].relations,{equal:[[3,8]],coincident:[]});
  assert.deepEqual(rows[1].actions.map(a=>a.code),['hold','to-side']);
  assert.deepEqual(rows[3].actions.map(a=>a.code),['hold','to-side','to-main']);
  for(const i of [0,2,4,5,6])assert.deepEqual(rows[i].actions.map(a=>a.code),['hold','earlier','later']);
  const h=compile(net,base);
  assert.throws(()=>compile(net,base.slice(1)));
  for(const value of ['to-main',null,1,{code:'hold'},'__proto__',undefined]){
    const plan=base.slice();plan[4]=value;
    assert.throws(()=>compile(net,plan),/Unsupported action/);
  }
  assert.throws(()=>{rows[0].actions[0].replay[0][0]++;});
  h.sites[1].replay[0][0]++;
  assert.deepEqual(net,initial);
  assert.notDeepEqual(compile(net,base),h);
  h.sites[1].approaches.E.phases[0]++;
  const corrupt=structuredClone(net);
  corrupt.sites[1].approaches.E.phases[0]++;
  assert.throws(()=>compile(corrupt,base));
  const audit=JSON.parse(fs.readFileSync(files.cycles)).rows[4];
  audit.windows[0].mismatch.push(1);
  assert.throws(()=>select(net.sites[4],audit));
});

test('each option replays the exact selected slice with only the specified change, including at both hour edges',{skip:!available},()=>{
  const {info,compile}=library(),net=JSON.parse(fs.readFileSync(files.original));
  const base=Array(7).fill('hold'),timed=compile(net,base);
  const expandHour=f=>Array.from({length:3600},(_,t)=>f(t));
  for(const [i,r] of info.rows.entries()){
    const {runs,cycle,anchor}=r.template;
    assert.deepEqual(expand(runs),expand(net.sites[i].replay).slice(anchor,anchor+cycle));
    const before=clock(timed.sites[i],0,0,true);
    const old=expandHour(before);
    for(const action of r.actions){
      const plan=base.slice();plan[i]=action.code;
      const scenario=compile(net,plan),after=clock(scenario.sites[i],0,0,true);
      for(let t=-warmup;t<0;t++)assert.equal(before(t),after(t));
      const trace=expandHour(after);
      const expected=structuredClone(runs);
      if(action.split){
        expected[1][0]+=action.split;
        expected[i===1?7:4][0]-=action.split;
        assert.equal(action.exchanges,16);
        assert.equal(action.moved,0);
      }else if(action.offset)assert.ok(action.moved>0);
      const cycleStates=expand(expected);
      for(let t=0;t<3600;t++){
        const index=((t-anchor-action.offset)%cycle+cycle)%cycle;
        assert.equal(trace[t],cycleStates[index]);
      }
      assert.equal(trace[0],old[0]);assert.equal(trace.at(-1),old.at(-1));
      for(let p=0;p<8;p++){
        const delta=c=>trace.filter(x=>x[p]===c).length-old.filter(x=>x[p]===c).length;
        assert.equal(delta('?'),0);assert.equal(delta('Y'),0);
        assert.equal(delta('G'),action.deltas[p]);
        assert.equal(delta('R')+delta('G'),0);
      }
      if(action.split)assert.equal(action.deltas[1],action.split*16);
      for(let j=0;j<7;j++)if(j!==i)assert.deepEqual(scenario.sites[j],timed.sites[j]);
    }
  }
});
