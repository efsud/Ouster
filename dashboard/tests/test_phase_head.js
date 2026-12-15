'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {summarize,heads,analyze,summary,boundary}=require('../static/florida-phase-head.js');
const contains=([l,h],x)=>assert.ok(l<=x+1e-7&&x<=h+1e-7,[l,h,x].join(', '));
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6);

test('exhaustive saturated, clearing and interrupted traffic at a single cell',()=>{
  // The first cell receives from one source, discharges anywhere between zero
  // and its physical sending limit. The input and downstream service vary.
  let count=0;
  function visit(t,q,n,history,cut,alpha,beta){
    const storage=4,c=storage/(1/alpha+1/beta),h=storage*beta;
    if(t===6){
      const blocks=[0,3].map(j=>({rate:history[j].r,cap:c,full:h,length:3,
        occupied:history.slice(j,j+3).reduce((s,x)=>s+x.n/storage,0)}));
      const limits=[[0,0],[0,20],[q,q]];
      const v=summarize(blocks,limits);
      contains(v.cuts[1],cut);
      for(let i=0;i<2;i++)contains(v.bins[i],history.slice(3*i,3*i+3).reduce((s,x)=>s+x.q,0));
      count++;
      return;
    }
    for(const r of t%3===0?[0,c/2,c]:[history[t-1].r]){
      for(const s of [0,.5,1]){
        const move=Math.min(q+r,c,beta*(storage-n));
        const next=q+r-move,stock=n+move-s*Math.min(c,alpha*n);
        near(next,Math.max(0,q+r-beta*(storage-n)));
        if(next>1e-8)assert.ok(stock+1e-8>=c/alpha);
        visit(t+1,next,stock,history.concat({q,n,r}),t===2?next:cut,alpha,beta);
      }
    }
  }
  for(const [a,b] of [[1,1],[.7,.3],[1,.2]])for(const n of [0,2,4])visit(0,0,n,[],0,a,b);
  assert.equal(count,59049);
});

test('reject over-capacity sources, impossible density, or conflicting final queue',()=>{
  const p={rate:.2,cap:1,full:1.2,length:10,occupied:0};
  for(const v of [{rate:1.1},{occupied:-1},{occupied:10.1},{full:.1}]){
    assert.throws(()=>summarize([{...p,...v}],[[0,0],[0,0]]));
  }
  assert.throws(()=>summarize([p],[[0,0],[1,1]]));
  const saturated=summarize([{...p,occupied:10}],[[5,5],[0,99]]);
  near(saturated.cuts[1][0],7);near(saturated.cuts[1][1],7);
  contains(saturated.bins[0],59);
});

const dir=path.resolve(__dirname,'../../data/mgctm/phase-study-20261214');
test('all source heads, multi-head Boston and paired totals',{skip:!fs.existsSync(path.join(dir,'nov-head-density.json'))},()=>{
  const study=require('../static/florida-simulation-phase-study.local.json');
  const b=require('../static/florida-simulation-phase-boston.local.json');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:study.geometry},study.physics);
  const source=require(path.join(dir,'nov-source-queues.json'));
  const prior=require(path.join(dir,'nov-external-wait.json'));
  const out=analyze(b,mesh,source,prior);
  assert.deepEqual(out,require(path.join(dir,'nov-head-density.json')));
  assert.equal(mesh.approaches.filter(a=>a.external).flatMap(a=>heads(mesh,a)).length,16);
  near(out.after.boundary['6E'].cuts[5][0],.012512066);
  assert.match(summary(out),/849.95–970.70.*738.31–838.49.*11.4 fewer/);
  assert.match(boundary(out,'6E',0),/0.00–3.60 → 0.00–3.60/);
  assert.equal(boundary(out,'2E',1),'');
  assert.ok(out.before.system[0]-out.after.system[1]>11.4);
  const bad=structuredClone(b);
  bad.density.before[0][0]=Infinity;
  assert.throws(()=>analyze(bad,mesh,source,prior));
  const a=mesh.approaches.find(a=>a.key==='6E');
  mesh.edges.push({from:1,to:a.head[0]});
  assert.throws(()=>heads(mesh,a));
});
