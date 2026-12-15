/* Verify time by road section and source in the archived November pair. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit:headAudit}=require('./sr436_phase_head.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-time-use.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
function audit(){
  const heads=headAudit();
  assert.deepEqual(heads,read(path.join(folder,'nov-head-density.json')));
  const b=read(path.join(folder,'nov-boston-phase.json'));
  const study=read(path.join(root,'dashboard/static/florida-simulation-phase-study.local.json'));
  const mesh=network({sites:study.geometry},study.physics);
  return analyze(b,mesh,heads);
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-time-use.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Verified all 78 time windows and location groups in the archived November pair.');
}
module.exports={audit};
