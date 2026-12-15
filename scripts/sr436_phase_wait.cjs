/* Read-only consistency audit, using the two saved November clocks and flows. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit:serviceAudit}=require('./sr436_phase_side.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-wait.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
function audit(){
  const service=serviceAudit();
  assert.deepEqual(service,read(path.join(folder,'nov-side-service.json')));
  const source=read(path.join(folder,'nov-source-queues.json'));
  const b=read(path.join(folder,'nov-boston-phase.json'));
  const study=read(path.join(root,'dashboard/static/florida-simulation-phase-study.local.json'));
  const mesh=network({sites:study.geometry},study.physics);
  return analyze(study,b,mesh,source,service);
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-external-wait.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Checked exterior waiting for all 15 sources in the paired November summaries.');
}
module.exports={audit};
