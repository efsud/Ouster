'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {attachWaits,waitTable,waitCsv}=require('../static/florida-approach-review.js');
const files=['local-approaches','plaza-waits'].map(f=>path.join(__dirname,'../static/florida-simulation-'+f+'.local.json'));
const skip=files.some(f=>!fs.existsSync(f));
const load=()=>files.map(f=>JSON.parse(fs.readFileSync(f)));

test('volatile or absent supplements cannot replace an existing report',()=>{
  assert.equal(waitTable({},0),'');
  const report={periods:{nov:{start:1}}};
  assert.throws(()=>attachWaits(report,{version:1,start:2}),/recording/);
  assert.ok(!report.periods.nov.plazaWaits);
});
test('reject mismatched state, support and aggregate values before attaching',{skip},()=>{
  for(const modify of [x=>x.rows[0].states.green.observed++,x=>x.rows[4].scored=false,
    x=>x.rows[1].wait++,x=>x.overall.mixMae++,x=>x.complete.states.green.modelSeconds++]){
    const [report,study]=load();
    modify(study);
    assert.throws(()=>attachWaits(report,study),/Plaza/);
    assert.ok(!report.periods.nov.plazaWaits);
  }
});
test('November report keeps all 12 bins separate from December and protects earlier CSV',{skip},()=>{
  const [report,study]=load();
  const csv=report.csv;
  attachWaits(report,study);
  const p=report.periods.nov;
  assert.equal(waitTable(report.periods.dec,4),'');
  const full=waitTable(p,0);
  assert.match(full,/33.76/);
  assert.match(full,/18.84/);
  assert.match(full,/3.12 to 4.02/);
  assert.match(waitTable(p,4),/66.07/);
  assert.match(waitTable(p,4),/20.92/);
  assert.match(waitTable(p,1),/Excluded/);
  assert.match(waitTable(p,6),/94.28/);
  assert.equal(report.csv,csv);
  const out=waitCsv(p);
  assert.equal(out.trimEnd().split('\r\n').length,37);
  assert.match(out,/2026-11-24, 13:31:39/);
});
