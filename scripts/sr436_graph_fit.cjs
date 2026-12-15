/* Deterministic graph pilot optimizer. The caller provides four training
 * bins only. No filesystem, later scores, field actuators, or random state. */
'use strict';
const assert=require('node:assert/strict');
const {values,tolerance}=require('../dashboard/static/florida-westbound-metrics.js');
const initial=Object.freeze([.20,.25,-.25,-.25,.25,.40]);
const keys=['east','west','delay'];
const box=v=>Math.max(-1.5,Math.min(1.5,v));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const mean=xs=>xs.length?sum(xs)/xs.length:null;

function objective(weights,metrics){
  assert.ok(weights.length===6&&weights.every(w=>Number.isFinite(w)&&w===box(w)));
  const change={};
  for(const k of keys){
    const m=metrics[k];
    assert.ok(m.n>0&&m.n===m.mask.length&&!m.lost&&!m.gained,'Missing training support');
    assert.ok(new Set(m.mask).size===m.n,'Duplicate training pair');
    assert.ok(m.mask.every(id=>/^[0-6][WE]\/[1-4]$/.test(id)),'Training must stay in bins 1–4');
    if(k!=='delay')assert.ok(m.mask.every(id=>id[1]===(k==='east'?'W':'E')),'Direction mismatch');
    assert.ok(Number.isFinite(m.before)&&m.before>0&&Number.isFinite(m.after)&&m.after>=0);
    assert.ok(Math.abs(m.change-(m.after-m.before))<1e-9,'Inconsistent errors');
    change[k]=m.after/m.before-1;
  }
  const cost=change.delay+4*Math.max(0,change.east)+4*Math.max(0,change.west)+.001*sum(weights.map(x=>x*x));
  assert.ok(Number.isFinite(cost));
  return cost;
}

function fit(evaluate){
  let weights=initial.slice(),reference;
  const centers=[],probes=[];
  function run(w){
    const result=evaluate(Object.freeze(w.slice()));
    assert.ok(result.lo===1&&result.hi===4,'Expected training block only');
    const metrics=result.metrics,cost=objective(w,metrics);
    const stamp=keys.map(k=>[metrics[k].before,...metrics[k].mask]);
    if(reference)assert.deepEqual(stamp,reference,'Training reference changed');
    else reference=stamp;
    const pass=metrics.delay.change< -tolerance&&metrics.east.change<=tolerance&&metrics.west.change<=tolerance;
    assert.equal(metrics.pass,pass);
    const scores=Object.fromEntries(keys.map(k=>[k,metrics[k].after]));
    return {weights:w.slice(),cost,scores,pass};
  }
  centers.push(run(weights));
  for(let step=1;step<=8;step++){
    const gradient=[];
    for(let k=0;k<6;k++){
      const below=weights.slice(),above=weights.slice();
      below[k]=box(weights[k]-.02);above[k]=box(weights[k]+.02);
      const left=run(below),right=run(above);
      probes.push({step,k,left,right});
      gradient.push((right.cost-left.cost)/(above[k]-below[k]));
    }
    const length=Math.hypot(...gradient);
    assert.ok(Number.isFinite(length));
    if(length<1e-10)break;
    weights=weights.map((v,i)=>box(v-.15*gradient[i]/length/Math.sqrt(step)));
    centers.push(run(weights));
  }
  const eligible=centers.some(x=>x.pass);
  const choices=centers.map((x,i)=>({i,x})).filter(({x})=>x.pass===eligible);
  const score=x=>eligible?x.scores.delay:x.cost;
  // Strict improvement preserves the earlier center on exact ties.
  const selected=choices.reduce((a,b)=>score(b.x)<score(a.x)?b:a).i;
  return {centers,probes,eligible,selected,weights:centers[selected].weights.slice(),
    evaluations:centers.length+2*probes.length,reference};
}

// Pass pairRows for the full prefix, including the single preceding bin
// when lo > 1. Never let a later or unsupported observation become input.
function persistence(rows,lo,hi){
  assert.ok(Number.isInteger(lo)&&Number.isInteger(hi)&&lo>=1&&lo<=hi&&hi<=12);
  const id=(r,j=r.bin)=>r.i+(r.direction==='eastbound'?'W':'E')+'/'+j;
  const lookup=new Map();
  for(const r of rows){
    assert.ok(r.bin<=hi&&r.bin>=1&&Number.isInteger(r.bin));
    assert.ok(['eastbound','westbound'].includes(r.direction)&&!lookup.has(id(r)));
    lookup.set(id(r),r);
  }
  const result={};
  for(const k of keys){
    const metric=k==='delay'?'delay':'count';
    const mask=[],before=[],after=[],naive=[];
    let eligible=0;
    for(const r of rows){
      if(r.bin<lo||k!=='delay'&&r.direction!==k+'bound')continue;
      const x=values(r,metric,'full');
      if(x.change===null)continue;
      eligible++;
      const prev=lookup.get(id(r,r.bin-1));
      if(!prev)continue;
      assert.ok(Math.abs(r.start-prev.start-300)<1e-7,'Nonconsecutive clock');
      const prior=values(prev,metric,'full');
      if(prior.change===null)continue;
      mask.push(id(r));
      before.push(Math.abs(x.old));after.push(Math.abs(x.next));naive.push(Math.abs(prior.obs-x.obs));
    }
    result[k]={eligible,n:mask.length,mask,before:mean(before),after:mean(after),persistence:mean(naive)};
  }
  return result;
}
module.exports={fit,objective,persistence,initial};
