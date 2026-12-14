'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {pairs,span,verify}=require('../../scripts/sr436_phase_contrast.cjs');
const {summarize}=require('../../scripts/sr436_phase_passage.cjs');
const {compatible}=require('../static/florida-phase-passage.js');
const event=(a,b=a)=>({pass:[a,b],release:null,continued:null});

test('distinguish equal, opposite, and unknown values with no manufactured seconds',()=>{
  const own=['G','G','G','R','R','R','unknown','edge','yellow','incomplete','delivery'];
  const other=['G','R','unknown','G','R','edge','R','G','G','R','R'];
  assert.deepEqual(pairs(own,other),['GG','GR','GX','RG','RR','RX','X','X','X','X','X']);
  assert.throws(()=>pairs(['G'],[]));
  const items=own.map((_,i)=>event(i));
  const v=span(pairs(own,other),items,0,own.length);
  verify(v,summarize(own,items,0,own.length));
  v.groups.GX.pass[0].n++;
  assert.throws(()=>verify(v,summarize(own,items,0,own.length)));
});

test('clip runs at omitted time, count active stretches, and remove a single busiest stretch',()=>{
  const grid=['GR','GR','GX','GR','X','GR','GG'];
  const items=[event(.25),event(1.5),event(1.7),event(5),event(6)];
  const z=span(grid,items,0,7),a=z.groups.GR;
  assert.deepEqual(z.contrast.map(v=>[v.lo,v.hi]),[[0,2],[3,4],[5,6]]);
  assert.equal(a.seconds,4);assert.equal(a.runs,3);
  assert.deepEqual(a.pass[0],{n:4,active:2,remaining:1});
  assert.equal(z.groups.RG.runs,0);
  assert.equal(span(grid,items,1,2).groups.GR.pass[0].remaining,0);
  assert.equal(span(grid,items,1,2).groups.GR.pass[0].n,2);
});

test('clock differences preserve both marginals and record changes in eligibility',()=>{
  const v=span(['X','GR','GR','RG','RR'],[event(.2,1),event(2.4,3),event(3,4)],1,4);
  assert.deepEqual(v.shifts,{'outside-GR':1,'GR-RG':1,'RG-outside':1});
  assert.equal(v.groups.GR.pass[1].n,1);
  assert.equal(v.groups.GR.pass[0].n,1);
  assert.equal(v.groups.RG.pass[1].n,1);
  assert.equal(v.groups.RG.pass[0].n,1);
});

const dir=path.join(__dirname,'../static');
const file=k=>path.join(dir,'florida-simulation-phase-'+k+'.local.json');
test('attach only a matching passage summary and preserve missing exposure at Renaissance',
  {skip:!['passage','contrast'].every(k=>fs.existsSync(file(k)))},async()=>{
    const p=JSON.parse(fs.readFileSync(file('passage'))),d=JSON.parse(fs.readFileSync(file('contrast')));
    assert.ok(await compatible(d,p));
    assert.equal(await compatible(d,{...p,start:0}),false);
    const r=d.rows.find(v=>v.phase===6&&v.i===2);
    assert.deepEqual(r.early.GR.pass,[[5,2,1],[5,2,1]]);
    assert.equal(r.early.GG.pass[0][0],100);
    assert.equal(r.early.GX.pass[0][0],2);
    assert.equal(r.early.RG.seconds,0);
    assert.equal(r.early.GR.seconds,57);
    assert.equal(r.later.GR.seconds,106);
    assert.deepEqual(r.later.GR.pass[0],[9,5,6]);
    assert.deepEqual(d.rows.find(v=>v.i===4&&v.phase===2).later.GR.pass[0],[8,1,0]);
    for(const change of [v=>v.GR.seconds++,v=>v.GR.pass[0][0]++,v=>v.GR.pass[1][2]=5,v=>v.GR.runs=0]){
      const altered=structuredClone(d);
      change(altered.rows.find(v=>v.phase===6&&v.i===2).early);
      assert.equal(await compatible(altered,p),false);
    }
  });
