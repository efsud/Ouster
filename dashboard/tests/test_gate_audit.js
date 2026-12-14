'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {values,summarize}=require('../static/florida-gate-metrics.js');
const {compareMasks,ref,frozen}=require('../../scripts/sr436_gate_impact.cjs');

function row(){
  const original={count:15,n:15,stop:30,delay:2,covered:240,countGate:{n:15,stop:30}};
  return {original,revised:{...original,count:20,delay:3},known:240,boundary:false,
    baseline:{count:16,delay:5},boston:{count:19,delay:4},both:{count:21,delay:null}};
}

test('separate reference, Boston and second boundary changes with signed errors',()=>{
  const r=row(),g=values(r,'count','gates'),b=values(r,'count','demand'),c=values(r,'count','extra');
  assert.deepEqual([g.oldError,g.newError,g.delta],[1,-4,3]);
  assert.deepEqual([b.oldError,b.newError,b.delta],[-4,-1,-3]);
  assert.deepEqual([c.oldError,c.newError,c.delta],[-1,1,0]);
  const both=values(r,'count','combined');
  // The correction changes both operands, from 16 - 15 to 19 - 20.
  assert.deepEqual([both.oldError,both.newError,both.delta],[1,-1,0]);
  assert.equal(values(r,'delay','extra').newError,null);
  r.boundary=true;
  assert.equal(values(r,'count','demand').delta,null);
  assert.equal(values(r,'delay','demand').delta,-1);
});

test('paired comparison excludes missing, low visibility and low phase coverage on either side',()=>{
  const items=Array.from({length:7},row);
  items[1].original.covered=239;
  items[2].revised.countGate={n:2,stop:10};
  items[3].known=239;
  items[4].baseline.count=null;
  items[5].original.count=0;
  items[6].boundary=true;
  assert.deepEqual(summarize(items,'count','gates'),{before:1,after:4,n:1,gained:2,lost:1,delta:3});
  assert.equal(summarize([items[3]],'count','gates').delta,null);
  items[0].revised.n=14;
  assert.equal(summarize([items[0]],'delay','gates').lost,1);
});

test('a stop-only flag preserves count and selects a single complete delay source',()=>{
  const site=()=>{
    const a=()=>({through:100,clippedOnRoad:2,clippedBins:Array(6).fill(1)});
    const p=()=>({road:100,outsideOnRoad:2});
    const r={wide:{entry:a(),stop:a()},pairs:{10:p(),70:p()},
      legacy:{rows:[{count:8,delay:2,n:5,stop:10,covered:299}]},
      road:{rows:[{count:15,delay:5,n:17,stop:23,covered:299}]}};
    return {id:'fixture',directions:{eastbound:r,westbound:structuredClone(r)}};
  };
  const x=site(),y=site();
  y.directions.westbound.wide.entry.clippedBins.pop();
  compareMasks([x],[y]);
  assert.equal(x.directions.eastbound.flags.entry,true);
  const wb=x.directions.westbound;
  assert.equal(wb.flags.entry,false);
  assert.equal(wb.flags.stop,true);
  assert.deepEqual(ref(wb,0,true),{count:8,delay:5,n:17,stop:23,covered:299,countGate:{n:5,stop:10}});
});

const file=__dirname+'/../static/florida-simulation-gate-audit.local.json';
test('local study preserves archived files and common comparison support',{skip:!fs.existsSync(file)},()=>{
  const report=JSON.parse(fs.readFileSync(file));
  assert.equal(frozen().length,3);
  assert.equal(report.csv.trimEnd().split('\n').length,2689);
  for(const [day,p] of Object.entries(report.periods)){
    assert.equal(p.rows.length,168);
    assert.equal(p.sites.filter(s=>s.directions.westbound.flags.entry).length,5);
    assert.ok(p.sites.every(s=>s.directions.westbound.flags.stop&&!s.directions.eastbound.flags.entry));
    assert.ok(Object.values(p.audit).every(a=>Math.abs(a.massResidual)<1e-6));
    const wb=p.rows.filter(r=>r.direction==='westbound');
    assert.equal(summarize(wb,'count','demand').n,day==='nov'?52:57);
    assert.equal(summarize(p.rows,'delay','demand').n,day==='nov'?109:124);
    for(const r of p.rows){
      assert.equal(r.start,p.start+300*(r.bin-1));
      assert.equal(r.boundary,(r.i===6&&r.direction==='westbound')||(r.i===0&&r.direction==='eastbound'));
      if(r.direction==='eastbound')assert.deepEqual(r.original,r.revised);
      if(r.direction==='westbound'&&r.i===1)assert.equal(values(r,'delay','demand').delta,null);
    }
  }
});

const peaks=__dirname+'/../static/florida-simulation-gate-peaks.local.json';
test('earlier peaks have independent support and ordered road width counts',{skip:!fs.existsSync(peaks)},()=>{
  for(const [name,p] of Object.entries(JSON.parse(fs.readFileSync(peaks)))){
    assert.equal(p.length,7);
    assert.equal(p.reduce((total,r)=>total+r.raw,0),name==='am'?499139:496126);
    for(const a of p){
      assert.equal(a.end-a.start,7200);
      for(const d of ['eastbound','westbound'])for(const g of [10,70]){
        const row=a.directions[d][g];
        assert.ok(row.narrow<=row.road&&row.road<=row.wide&&row.wide<=row.total);
        assert.ok(0<=row.outsideOnRoad&&row.outsideOnRoad<=row.road);
      }
    }
    assert.deepEqual(p.map(r=>r.directions.westbound[70]).map(p=>p.outsideOnRoad>=.02*p.road),
      [false,true,true,false,true,true,true]);
  }
});
