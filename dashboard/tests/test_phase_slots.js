'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const {slots,enumerate,summary,analyze,compact}=require('../../scripts/sr436_phase_slots.cjs');
const {profile,compatible,message}=require('../static/florida-phase-slots.js');
const fixture=(middle='RRRRRRRR',side='RRRGRRRG',n=18)=>{
  const runs=[[20,'RGRRRGRR'],[3,'RYRRRYRR'],[2,middle],[n,side],[3,'RRRYRRRY'],[2,'RRRRRRRR']];
  return {anchor:0,cycle:runs.reduce((s,v)=>s+v[0],0),runs,main:0,side:3};
};
test('both main greens required, yellow or opposing green excluded, single side phase accepted',()=>{
  const rows=[[9,'RGRRRRRR'],[4,'RG?RRG?R'],[16,'RGRGRGRR'],[18,'RGRRRGYR'],[10,'RRRG?RRR']];
  assert.deepEqual(slots(rows,'main').map(v=>v.idx),[1]);
  assert.deepEqual(slots(rows,'side').map(v=>v.idx),[4]);
  assert.equal(slots(rows,'side')[0].allOpposingRed,false);
  assert.throws(()=>slots(rows,'either'));
});
test('unknown duration alone does not preserve the location of missing seconds',()=>{
  const clear=enumerate(fixture())[0];
  assert.equal(clear.min,-5);assert.equal(clear.max,3);
  assert.equal(clear.uniform,true);assert.equal(clear.red,true);
  const hidden=enumerate(fixture('RR?RRRRR'))[0];
  assert.equal(hidden.same,true);assert.equal(hidden.uniform,false);
  assert.equal(hidden.minShift,2);
  assert.equal(summary([hidden]).both.edits,0);
  const changed=enumerate(fixture('RRRRRRRR','RRRG?RRG'))[0];
  assert.equal(changed.same,false);assert.equal(changed.red,false);
});
test('only a donor above its floor can give green time and simultaneous changes respect strict links',()=>{
  const t=fixture('RRRRRRRR','RRRGRRRG',13);
  const [row]=enumerate(t,[[2,6],[4,8]]);
  assert.equal(row.max,0);assert.equal(row.min,-5);
  assert.equal(row.equalDelta,true);
  assert.equal(enumerate(t,[[2,4]])[0].equalDelta,false);
  assert.equal(summary([row]).both.plusFive,0);
  assert.deepEqual(t.runs[0],[20,'RGRRRGRR']);
  assert.equal(t.runs[3][0],13);
});
const base=path.join(__dirname,'../..');
const local=path.join(base,'data/mgctm/phase-study-20261214/nov-green-slots.json');
const series=k=>path.join(base,'dashboard/static/florida-simulation-phase-'+k+'.local.json');
test('verify the archived alternatives and map supplement against all seven source clocks',
 {skip:![local,series('slots'),series('study')].every(f=>fs.existsSync(f))},async()=>{
   const data=analyze(),map=JSON.parse(fs.readFileSync(series('study'))).periods.nov;
   const panel=JSON.parse(fs.readFileSync(series('slots')));
   assert.deepEqual(data,JSON.parse(fs.readFileSync(local)));
   assert.deepEqual(panel,compact(data,map.evidence.map(z=>z.prior)));
   assert.ok(await compatible(panel,map));
   assert.equal(await compatible({...panel,clockHash:'unrelated'},map),false);
   const wrong=structuredClone(panel);wrong.rows[0].options.forEach(v=>v.selected=false);
   assert.equal(await compatible(wrong,map),false);
   const rows=data.rows,all=summary(rows.flatMap(v=>v.pairs));
   assert.deepEqual([all.eligible.pairs,all.eligible.edits,all.duration.edits,all.exact.edits,all.both.edits],[37,2033,531,252,94]);
   assert.equal(all.both.positive,0);
   assert.deepEqual(all.both,all.sensitive);
   assert.deepEqual(rows.map(r=>r.totals.both.edits),[0,94,0,0,0,0,0]);
   assert.match(message(panel.rows[6]),/which seconds/);
   assert.match(message(panel.rows[1]),/only when time moves from SR-436/);
   assert.match(message(panel.rows[0]),/incompletely reported/);
   for(const [i,row] of rows.entries()){
     const v=profile(panel.rows[i].options);
     assert.equal(v.n,row.totals.eligible.pairs);
     assert.equal(v.duration,row.totals.duration.pairs);
     assert.equal(v.exact,row.totals.exact.pairs);
     assert.equal(v.plus,0);
     assert.equal(v.minus,i===1?2:0);
   }
});
