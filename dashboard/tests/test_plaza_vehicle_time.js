'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {network}=require('../static/florida-simulation-engine.js');
const {routes,bound}=require('../../scripts/sr436_essex_window.cjs');
const {integral,delta,checkPlaza,build,filename,files}=require('../../scripts/sr436_plaza_vehicle_time.cjs');
const {inputs}=require('../../scripts/sr436_plaza_clock_study.cjs');
const {root,load}=require('../../scripts/sr436_plaza_trace.cjs');
const skip=[...files,filename].some(x=>!fs.existsSync(path.join(root,x)));

test('integrate each lane group only once and retain unfinished time separately',()=>{
  const cells=[{id:0,dx:20,lanes:2},{id:1,dx:20,lanes:1},{id:2,dx:25,lanes:4}];
  assert.equal(integral(cells,[50,100,10]),1500);
  assert.throws(()=>integral(cells,[0,0,146]));
  const b={count:3,service:2,trips:2,delaySeconds:10,queueMean:4};
  const t={count:5,service:4,trips:3,delaySeconds:70,queueMean:2};
  const d=delta(b,t,[50,100,10],[60,100,8],cells.slice(0,2),cells.slice(2),15);
  assert.equal(d.gate,120);
  assert.equal(d.upstream,-60);
  assert.equal(d.total,60);
  assert.equal(d.tagged,1);
  assert.equal(d.stock,0);
  assert.equal(d.reference,4);
  assert.equal(d.residual,56);
  assert.equal(d.queueMetreSeconds,-600);
});

test('stock uses all service and the start of each step, including initial untagged flow',()=>{
  const trace=Array.from({length:300},(_,t)=>({t,entry:0,service:0,trips:0}));
  const other=structuredClone(trace);
  other[2].entry=2;
  other[5].trips=1;
  other[5].service=2;
  const bins=[{gate:6,stock:0,tagged:1}];
  const out=checkPlaza({trace},{trace:other},bins);
  assert.equal(out.peak,2);
  assert.equal(out.peakAt,2);
  bins[0].gate++;
  assert.throws(()=>checkPlaza({trace},{trace:other},bins),/occupancy/);
});

test('the earliest exit just reaching yellow misses green, turns and receiving limit reduce the bound',()=>{
  const seconds=[0,1,2].map(t=>({t,phase:'G',phase2:t===2?0.1:1,allowed:1,limit:null}));
  const spec={steps:2,rightMax:.25,nextShare:.8};
  const s=bound(seconds,'GGGYR??G'.split(''),spec);
  assert.equal(s.possibleEarly,1);
  assert.equal(s.tooLate,1.1);
  assert.equal(s.minToEssex,.75);
  assert.ok(Math.abs(s.minToPhase2-.6)<1e-12);
  assert.ok(Math.abs(s.minTimeBeforeUnknown-2.4)<1e-12);
  assert.ok(Math.abs(s.minTimeInModel-3.6)<1e-12);
  assert.throws(()=>bound(seconds,'GGGYR???'.split(''),spec));
  assert.throws(()=>bound(seconds,'GGGYR??G'.split(''),{...spec,steps:0}));
});

test('the timing argument fails on altered splits, bypasses or different phase assignments',{skip},()=>{
  const graph=network(inputs().data.net,{arterialCapacityVph:2300});
  const a=graph.approaches.find(x=>x.key==='4E');
  assert.equal(routes(graph).steps,11);
  for(const edit of [
    g=>g.edges.find(e=>e.to===a.head[0]).weight+=.03,
    g=>g.edges.find(e=>e.from===a.head[0]).to++,
    g=>g.edges.find(e=>e.from===a.stop[0]&&e.m===2).to=1,
    g=>g.approaches.find(v=>v.key==='3E').phases[2]=5]){
    const copy=structuredClone(graph);
    edit(copy);
    assert.throws(()=>routes(copy));
  }
});

test('saved packet reproduces the signed totals, excludes baseline corrections and preserves coverage',{skip},()=>{
  const report=build();
  assert.deepEqual(JSON.parse(JSON.stringify(report)),load(filename));
  const [yellow,green,short,long]=report.cases;
  assert.equal(report.retained,'timed');
  assert.equal(yellow.entire.total,0);
  assert.ok(short.groups.westbound.total>0&&long.groups.westbound.total>short.groups.westbound.total);
  assert.ok(green.groups.westbound.scoredDelay<0&&green.groups.westbound.unscoredDelay>0);
  const essex=green.rows.find(r=>r.key==='3E');
  assert.deepEqual(essex.bins[5].why,['weak two-gate visibility']);
  assert.equal(essex.bins[5].errorChange,null);
  assert.ok(essex.bins[5].gate>500&&essex.bins[5].unscoredDelay>480);
  assert.ok(report.window.minToPhase2>5&&report.window.minToPhase2<report.window.tooLate);
  for(const t of report.cases){
    assert.equal(t.plaza.maxEntryDifference,0);
    assert.ok(t.plaza.maxDiscrepancy<1e-8);
    assert.equal(t.maxBacklog,0);
    assert.equal(t.entire.pairs,109);
    assert.ok(Math.abs(t.entire.residual)<0.003);
  }
});
