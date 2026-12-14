/* Only November 24. Keep the locked result and its observed targets unchanged. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {development,run,compare}=require('./study_accuracy.cjs');
const folder=path.resolve(__dirname,'../data/mgctm/accuracy-20261213');
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name)));
const probe=read('nov-boston-audit.json');
const {train}=development();
const physics=read('final-selection.json').base;
const original=probe.original.westbound,mapped=probe.roadDiagnosticOnly.westbound;
assert.equal(train.start,probe.window);
assert.deepEqual(train.targets['6E'].map(r=>r.observed.count),original.allBins);
assert.ok(mapped.allBins.length===12 && mapped.allBins.every(v=>v>0));
const altered=structuredClone(train);
altered.targets['6E'].forEach((r,i)=>{r.observed.count=mapped.allBins[i];});
const baseline=run(train,physics),diagnostic=run(altered,physics);
// Changing the external demand makes the Boston WB trip target incomparable.
for(const r of [baseline,diagnostic]){
  for(const row of r.rows)if(row.boundary&&row.direction==='Westbound')row.delayReasons.push('changed demand boundary');
}
const scores=compare(baseline,diagnostic);
const report={start:train.start,description:'Training sensitivity only, Boston WB demand change. No validation or test rerun.',
  original:original.total,mapped:mapped.total,scores,
  mass:[baseline.audit.massResidual,diagnostic.audit.massResidual]};
console.log(JSON.stringify(report,null,2));
