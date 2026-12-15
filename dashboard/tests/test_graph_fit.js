'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fit,objective,persistence,initial}=require('../../scripts/sr436_graph_fit.cjs');

function result(delay=9,east=10,west=10){
  const item=(after,arm)=>({before:10,after,change:after-10,mask:[arm+'/1'],n:1,lost:0,gained:0});
  return {lo:1,hi:4,metrics:{east:item(east,'0W'),west:item(west,'0E'),delay:item(delay,'0W'),
    pass:delay<10-1e-8&&Math.max(east,west)<=10+1e-8}};
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);

test('separate count penalties cannot be offset by improvements in the opposite direction',()=>{
  const w=Array(6).fill(0);
  close(objective(w,result(9,8,12).metrics),.7);
  close(objective(w,result(9,11,8).metrics),.3);
  close(objective(w,result(9).metrics),-.1);
  close(objective([1,-1,0,0,0,0],result(9).metrics),-.098);
});

test('only the four training bins and unchanged scoring support are allowed',()=>{
  for(const change of [
    x=>x.hi=6,x=>x.metrics.west.mask[0]='0E/5',x=>x.metrics.east.mask[0]='0E/3',
    x=>x.metrics.delay.n=0,x=>x.metrics.delay.lost=1,x=>x.metrics.east.gained=1,
    x=>x.metrics.east.before=0,x=>x.metrics.delay.after=NaN,x=>x.metrics.pass=false
  ]){
    const r=result();change(r);assert.throws(()=>fit(()=>r));
  }
  let calls=0;
  assert.throws(()=>fit(()=>{
    const r=result();
    if(calls++)r.metrics.east.mask[0]='1W/1';
    return r;
  }),/reference changed/);
});
test('a reproducible bounded training path takes at most 105 evaluations on synthetic scores',()=>{
  const problem=w=>result(9-w[0]);
  const r=fit(problem);
  assert.deepEqual(r,fit(problem));
  assert.deepEqual(r.centers[0].weights,initial);
  assert.equal(r.evaluations,105);assert.equal(r.centers.length,9);assert.equal(r.probes.length,48);
  assert.ok(r.eligible&&r.selected===8&&r.weights[0]>initial[0]);
  for(const c of r.centers)assert.ok(c.weights.every(w=>Math.abs(w)<=1.5));
});
test('fallback never promotes a center that violates either directional rule',()=>{
  const rejected=fit(w=>result(8-w[0],10,11));
  assert.equal(rejected.eligible,false);
  assert.equal(rejected.centers[rejected.selected].cost,Math.min(...rejected.centers.map(x=>x.cost)));
  const mixed=fit(w=>result(9-w[0],w[0]>.34?10.001:10,10));
  assert.ok(mixed.eligible&&mixed.centers[mixed.selected].pass);
  assert.equal(mixed.centers[mixed.selected].scores.delay,Math.min(...mixed.centers.filter(c=>c.pass).map(c=>c.scores.delay)));
});
test('empty gradient and ties terminate with the first feasible center',()=>{
  const r=fit(w=>result(9-.01*w.reduce((s,v)=>s+v*v,0)));
  assert.equal(r.evaluations,13);assert.equal(r.centers.length,1);assert.equal(r.selected,0);
});
function row(bin,i=1,direction='eastbound'){
  const count=50+bin*5;
  return {bin,direction,i,start:300*bin,reasons:{delay:[],count:[]},ref:{count,delay:3*bin},
    phase:{count:count-2,delay:3*bin+1},timed:{count:count+1,delay:3*bin+1.5}};
}
test('persistence uses only the immediately preceding eligible site, direction and measure',()=>{
  const rows=[row(3),row(4),row(5),row(6),row(5,2),row(6,1,'westbound')];
  rows[1].reasons.count=['weak visibility'];
  rows[2].reasons.delay=['missing signal'];
  const x=persistence(rows,5,6);
  assert.deepEqual(x.east,{eligible:3,n:1,mask:['1W/6'],before:2,after:1,persistence:5});
  assert.equal(x.west.eligible,1);assert.equal(x.west.n,0);assert.equal(x.west.persistence,null);
  assert.equal(x.delay.n,0);
  rows[2].reasons.delay=[];
  assert.deepEqual(persistence(rows,5,6).delay.mask,['1W/5','1W/6']);
  assert.equal(persistence(rows,5,6).delay.persistence,3);
  assert.throws(()=>persistence(rows,1,5));
  assert.throws(()=>persistence([...rows,row(5)],5,6));
  rows[2].start+=5;
  assert.throws(()=>persistence(rows,5,6),/Nonconsecutive clock/);
});
