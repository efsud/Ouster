/* Derive only the two aggregate CTM runs. Never copy raw tracks to static/. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {root,paths}=require('./sr436_plaza_trace.cjs');
const {adapt,exportPairs,exportTurns}=require('../dashboard/static/florida-shared-turn.js');
const directory=path.join(root,'data/mgctm/ctm-delay-20261215');
const file=stage=>path.join(directory,'shared-'+stage+'.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const target=path.join(root,'dashboard/static/florida-simulation-shared-turn.local.json');
function create(){
  const plan=read(file('freeze')),early=read(file('early')),out=read(file('later'));
  assert.equal(plan.candidate,'reserve-one-lane-GR');
  assert.equal(early.planHash,sha(file('freeze')));
  assert.equal(out.planHash,early.planHash);
  assert.equal(out.earlyHash,sha(file('early')));
  assert.deepEqual(out.early,early.result);
  for(const [source,hash] of Object.entries(plan.source))assert.equal(sha(path.join(root,source)),hash,source);
  const archive=read(path.join(root,paths.dashboard));
  const {start,qualifies,retained,before,after}=out;
  const sites=archive.geometry.map(s=>s.name);
  const scores=Object.fromEntries(['early','later','full'].map(k=>[k,out[k].metrics]));
  const packet={version:1,start,sites,retained,qualifies,scores,before,after};
  const check=adapt(packet,archive);
  assert.equal(exportPairs(check).trim().split('\r\n').length,169);
  assert.equal(exportTurns(check).trim().split('\r\n').length,973);
  return packet;
}
if(require.main===module){
  const output=JSON.stringify(create());
  if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===output,'Existing layer differs');
  else{
    const tmp=target+'.'+process.pid+'.part';
    fs.writeFileSync(tmp,output,{flag:'wx',mode:0o600});
    try{fs.linkSync(tmp,target);}finally{fs.unlinkSync(tmp);}
  }
  console.log('November shared-lane diagnostic verified. Timed CTM retained.');
}
module.exports={create,target};
