'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {network}=require('../static/florida-simulation-engine.js');
const {reduced,slice,turnBudget,obstructed,analyze,finding}=require('../static/florida-phase-supply.js');
const inside=(v,[a,b])=>assert.ok(v>=a&&v<=b,v+' outside '+a+'..'+b);

test('a full receiving cell and blocked demand are distinct events',()=>{
  assert.deepEqual(reduced(10,8,.25,10,10),[8,8]);
  assert.deepEqual(obstructed(8,[8,8],10,.2,100,0,0),[0,8]);
  assert.deepEqual(obstructed(8,[8,8],10,.2,0,10,0),[0,8]);
  assert.deepEqual(obstructed(8,[8,8],10,.2,0,0,0),[8,8]);
  assert.deepEqual(reduced(10,0,.25,10,10),[0,0]);
  assert.deepEqual(reduced(10,10,.25,0,0),[0,0]);
  assert.deepEqual(slice(10,8,.25,1/8,99,10).supply,[8,8]);
  assert.equal(slice(10,8,.25,1/100,99,10).supply[0],0);
  assert.throws(()=>slice(10,9,.25,1/8,0,10));
  assert.throws(()=>reduced(10,11,.25,0,10));
});

test('turn budget counts every prior turn arrival but only unavoidable turn departures',()=>{
  assert.deepEqual(turnBudget(3,.25,4,5,2),{peak:4,next:1,through:2});
  assert.deepEqual(turnBudget(1,.25,4,1,3),{peak:2,next:2,through:1});
  assert.throws(()=>turnBudget(0,.25,4,2,0));
});

test('exhaustive short records cover threshold equality, hidden ordering, green and jam overlap',()=>{
  const n=4;
  for(let values=0;values<256;values++)for(let signals=0;signals<16;signals++){
    const level=[0,.25,.30,1];
    let g=0,reducedCount=0,jam=0,total=0,link=0;
    for(let j=0;j<n;j++){
      const z=level[(values>>(2*j))&3],green=(signals>>j)&1;
      const average=(z+1)/2;
      g+=green;reducedCount+=green*(z>.25);jam+=average>=.99;
      total+=z;link+=average;
    }
    inside(reducedCount,reduced(n,g,.25,total,total));
    inside(reducedCount,slice(n,g,.25,.5,100*link/n,jam).supply);
  }
});

test('bounds enclose direct per-second triangular flow and stock calculations',()=>{
  let seed=628;
  const draw=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
  let certified=0;
  for(let run=0;run<500;run++){
    const n=30,S=10,C=2,r=.25,b=C/S;
    let zSum=0,g=0,blocked=0,deficit=0,turns=0,served=0,constrained=0;
    for(let i=0;i<n;i++){
      const z=run%3===0?1-draw()*.001:draw();
      const stock=run%3===0?S-draw()*.1:S*draw(),turn=draw()*stock*.3;
      const green=draw()>.35,receive=Math.min(C,C*(1-z)/(1-r));
      const offer=green?Math.min(.9*stock,C)*(stock-turn)/stock:0;
      zSum+=z;g+=Number(green);constrained+=green&&receive<C?1:0;
      turns=Math.max(turns,turn);deficit+=S-stock;
      served+=Math.min(offer,receive);blocked+=offer-receive>1e-6?1:0;
    }
    const supply=reduced(n,g,r,zSum,zSum);
    const bound=obstructed(g,supply,S,b,deficit,turns,served);
    inside(constrained,supply);inside(blocked,bound);
    if(bound[0]>0)certified++;
  }
  assert.ok(certified>100);
});

const file=k=>path.join(__dirname,'../static/florida-simulation-phase-'+k+'.local.json');
const read=k=>JSON.parse(fs.readFileSync(file(k)));
test('archived evidence gives non-overlapping blocking bounds in bin two only',
 {skip:!['study','boston'].every(k=>fs.existsSync(file(k)))},()=>{
   const s=read('study'),d=read('boston'),mesh=network({sites:s.geometry},s.physics);
   const result=analyze(s,d,mesh);
   assert.deepEqual(result.before.bins.map(r=>r.original.g),[151,139,175,194]);
   const a=result.before.bins[1],b=result.after.bins[1];
   assert.deepEqual(result.after.free.map(p=>[p.lo,p.min]),[[410,5],[420,7],[580,2]]);
   assert.deepEqual(result.before.free,[]);
   assert.deepEqual(a.original.supply,[0,23]);assert.deepEqual(b.original.supply,[0,22]);
   assert.deepEqual(a.revised.blocked,[139,139]);assert.deepEqual(b.revised.blocked,[0,125]);
   assert.equal(result.before.gap.g,310);assert.deepEqual(result.before.gap.blocked,[139,296]);
   assert.deepEqual(result.after.gap.blocked,[0,263]);
   assert.match(finding(result,()=>''),/At least 14 fewer/);
   assert.ok(result.before.gap.blocked[0]<result.after.gap.blocked[1]);
   const other=structuredClone(d);other.trace.before['3E'].timeline[30].green++;
   assert.throws(()=>analyze(s,other,mesh));
   const conflict=structuredClone(s);
   conflict.periods.nov.evidence[3]={prior:[[3600,'RGRGRRRR']],trial:[[3600,'RGRGRRRR']]};
   assert.throws(()=>analyze(conflict,d,mesh));
   const changed=structuredClone(s);changed.physics.laneRelease=.2;
   assert.throws(()=>analyze(changed,d,mesh));
   const broken=structuredClone(mesh);
   broken.edges.find(e=>e.to===95).weight+=.1;
   assert.throws(()=>analyze(s,d,broken));
   mesh.cells[105].capacity+=.01;
   assert.throws(()=>analyze(s,d,mesh));
});
