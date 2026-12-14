'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {ages,account,analyze,describe,sensitivity,compare}=require('../static/florida-phase-accounting.js');
const {audit}=require('../../scripts/sr436_phase_accounting.cjs');
const {network}=require('../static/florida-simulation-engine.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6);

test('age bounds allocate unfinished entries once and preserve older unfinished traffic',()=>{
  assert.deepEqual(ages([1,3,2],4),[600,2696]);
  assert.deepEqual(ages([10,1],1.5),[150,898.5]);
  assert.deepEqual(ages([0,0],0),[0,0]);
  assert.throws(()=>ages([2],3));
  assert.throws(()=>ages([1,-1],0));
});

test('warm stock and trips spanning a boundary conserve time across the prefix',()=>{
  const rows=[{count:1,trips:0,exits:1,delaySeconds:0,delay:null,presence:1},
    {count:0,trips:1,exits:1,delaySeconds:2,delay:2,presence:6}];
  const r=account(rows,2,4);
  near(r.parts[1].prefixResidual,1);
  assert.equal(r.parts[0].unfinished,1);
  near(r.initial[0],1);near(r.initial[1],1);
  assert.throws(()=>account([rows[0],{...rows[1],presence:2}],2,4));
  assert.throws(()=>account([rows[1]],2,4));
  assert.throws(()=>account([{...rows[0],exits:0,presence:601}],2,4));
  assert.throws(()=>account([{...rows[0],exits:4}],2,4));
  assert.throws(()=>account([rows[0],{...rows[1],delay:null}],2,4));
});

test('lower mean and higher total are consistent when more vehicles finish',()=>{
  const r={bin:2,before:{delay:12,trips:2},after:{delay:5,trips:10},observed:{delay:6},
    errors:{delay:{before:6,after:-1}}};
  const q=compare(r,{delaySeconds:24},{delaySeconds:50});
  assert.ok(q.paired&&q.sparse&&q.lowerMean&&q.higherTotal);
  assert.equal(q.gain,5);near(q.volumeEffect,68);near(q.meanEffect,-42);
  const unscored=compare({...r,errors:{delay:{before:null,after:-1}}},{delaySeconds:24},{delaySeconds:50});
  assert.equal(unscored.gain,null);
  assert.throws(()=>compare(r,{delaySeconds:23},{delaySeconds:50}));
});

const file=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-time-accounting.json');
test('all November bins, exclusions and completion sensitivity agree with saved reports',
 {skip:!fs.existsSync(file)},()=>{
   const v=audit(),s=v.summary;assert.deepEqual(v,JSON.parse(fs.readFileSync(file)));
   assert.deepEqual([s.delay.n,s.eb.n,s.wb.n,s.sparse.n,s.enough.n],[109,36,52,5,104]);
   assert.deepEqual([s.opposite,s.better,s.moreTime],[7,7,4]);
   assert.match(sensitivity(s),/51.9%.*104.*15.38 to 11.95/);
   assert.match(describe(v,3,'westbound',2),/1.55 → 113.45.*34.80 → 0.08.*196.04 → 2,265.10.*8,895.34 → 2,212.53.*More trips.*15/);
   assert.match(describe(v,5,'eastbound',0),/all 12/);
   assert.equal(describe(v,4,'westbound',13),'');
   assert.equal(describe(null,1,'westbound',0),'');
   const study=require('../static/florida-simulation-phase-study.local.json');
   const mesh=network({sites:study.geometry},study.physics);
   const b=structuredClone(require('../static/florida-simulation-phase-boston.local.json'));
   b.density.before[1][105]=-1;assert.throws(()=>analyze(study,b,mesh));
   mesh.approaches.find(a=>a.key==='3W').inside.push(0);
   assert.throws(()=>analyze(study,require('../static/florida-simulation-phase-boston.local.json'),mesh));
});
