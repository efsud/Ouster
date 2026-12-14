'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {inspect,compare,preview,summary}=require('../static/florida-phase-budget.js');
const {sequence,protections,verifyEdit,analyze}=require('../../scripts/sr436_phase_budget.cjs');
const engine=require('../static/florida-simulation-engine.js');
const fixture={name:'Template',template:{cycle:50,anchor:1,main:0,side:3,runs:[
  [20,'RGRRRGRR'],[3,'RYRRRYRR'],[2,'RRRRRRRR'],
  [20,'RRRG?RRG'],[3,'RRRYRRYR'],[2,'RRRRRRRR']]},
  approaches:{W:{rate:[1],turnCounts:[3,0,0],phases:[6,1,6]},S:{rate:[null],turnCounts:[0,0,0],phases:[4,4,4]}}};
const cycle=shift=>Array.from({length:50},(_,j)=>engine.clock(fixture,0,shift)(j+1));
test('an edit changes each concurrent green and can change the duration of unknown states',()=>{
  const a=preview(fixture,engine.clock(fixture),engine.clock(fixture,-10,5));
  assert.equal(a.phases[1].delta,5);assert.equal(a.phases[5].delta,5);
  assert.equal(a.phases[3].delta,-5);assert.equal(a.phases[7].delta,-5);
  assert.equal(a.phases[3].role,'No modeled group');
  assert.equal(a.phases[4].missingChange,-5);
  assert.equal(a.base.allRed,4);assert.equal(a.edit.allRed,4);
  assert.equal(a.edit.incomplete,15);assert.equal(a.edit.phases[5].yellow,3);
  assert.match(summary(a),/P2 \+5.*P4 -5.*P6 \+5.*P8 -5.*P5/);
  const only=preview(fixture,engine.clock(fixture),engine.clock(fixture,9));
  assert.deepEqual(only.base,only.edit);assert.match(summary(only),/unchanged/);
});
test('unknown cannot establish an all-red clearance or justify a phase transition',()=>{
  const x=inspect(['R?RRRRRR','RRRRRRRR','RG?G?R?R']);
  assert.equal(x.allRed,1);assert.equal(x.possibleRed,1);assert.equal(x.throughConflict,1);
  assert.equal(sequence(['RRRRRRRR','RGRRRRRR'])[0].wrap,true);
  assert.equal(sequence(['R?RRRRRR','RGRRRRRR']).length,0);
  assert.throws(()=>inspect(['RG?G']));assert.throws(()=>compare(['RRRRRRRR'],['RRRRRRRR','RRRRRRRR']));
});
test('keep circular yellow and all-red runs, including a seam-spanning clearance',()=>{
  const a=cycle(0),b=cycle(5),p=protections(a);
  assert.deepEqual(p.allRed,[2,2]);assert.deepEqual(p.yellow[1],[3]);
  assert.deepEqual(protections([a[49],...a.slice(0,49)]).allRed,[2,2]);
  verifyEdit(a,b,fixture.template,5,p);
  b[27]='RRRRRRRR';assert.throws(()=>verifyEdit(a,b,fixture.template,5,p));
  assert.throws(()=>engine.clock(fixture,0,6));
});
const dir=path.join(__dirname,'../../data/mgctm/phase-study-20261214');
test('match all archived November timing slices, integer edits and cycle rotations',
  {skip:!fs.existsSync(path.join(dir,'nov-template-checks.json'))},()=>{
  const report=analyze();
  assert.deepEqual(report,JSON.parse(fs.readFileSync(path.join(dir,'nov-template-checks.json'))));
  const sum=k=>report.rows.reduce((s,r)=>s+r[k],0);
  assert.equal(sum('splitChecks'),677);assert.equal(sum('rotations'),3300);
  assert.equal(sum('changesUnknown'),593);assert.equal(sum('changesUnknownPosition'),593);
  assert.equal(sum('recoveredDifferences'),0);
  assert.deepEqual(report.rows.map(r=>r.slots[1].green),[[4],[4,8],[3,8],[8],[4,8],[8],[4,8]]);
  for(const r of report.rows){
    assert.deepEqual(r.slots[0].green,[2,6]);
    assert.ok(r.base.incomplete>0);
    assert.equal(r.seamConflicts.length,0);
  }
});
