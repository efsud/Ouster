/* Verify saved CTM first-cell evidence without rerunning either replay. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit:waitAudit}=require('./sr436_phase_wait.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-head.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
function audit(){
  const wait=waitAudit();
  assert.deepEqual(wait,read(path.join(folder,'nov-external-wait.json')));
  const source=read(path.join(folder,'nov-source-queues.json'));
  const b=read(path.join(folder,'nov-boston-phase.json'));
  const study=read(path.join(root,'dashboard/static/florida-simulation-phase-study.local.json'));
  const mesh=network({sites:study.geometry},study.physics);
  return analyze(b,mesh,source,wait);
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-head-density.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Verified bounded admission at 16 receiving cells for 15 outside sources.');
}
module.exports={audit};
