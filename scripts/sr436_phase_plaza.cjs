/* Verify the Plaza supply check without changing any replay or calibration. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-plaza.js');
const {audit:carry}=require('./sr436_phase_carry.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
const map=k=>read(path.join(root,'dashboard/static','florida-simulation-phase-'+k+'.local.json'));

function audit(){
  const earlier=carry();
  assert.deepEqual(earlier,read(path.join(folder,'nov-essex-carry.json')));
  const study=map('study'),boston=map('boston'),saved=read(path.join(folder,'nov-boston-phase.json'));
  for(const k of ['start','end','density','trace','rows'])assert.deepEqual(boston[k],saved[k]);
  const mesh=network({sites:study.geometry},study.physics);
  const report=analyze(study,boston,mesh);
  assert.equal(earlier.shift.first,report.shift.start);
  assert.equal(earlier.shift.end,report.shift.end);
  assert.equal(earlier.shift.blocks,report.blocks.length);
  assert.ok(report.tight.seconds<=report.shift.seconds);
  assert.ok(report.tight.before<=report.tight.upper);
  return report;
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-plaza-supply.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Checked Plaza receiving capacity and delay from the two archived model traces.');
}
module.exports={audit};
