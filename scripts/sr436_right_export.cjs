/* Only aggregated speeds, channel counts and simulation results reach the local viewer. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {root,paths}=require('./sr436_plaza_trace.cjs');
const {evidence,file,digest}=require('./sr436_right_study.cjs');
const view=require('../dashboard/static/florida-right-turn.js');
const shared=require('../dashboard/static/florida-shared-turn.js');
const ledger=require('../dashboard/static/florida-error-ledger.js');
const target=path.join(root,'dashboard/static/florida-simulation-right-turn.local.json');
const read=k=>JSON.parse(fs.readFileSync(k));
function create(){
  assert.equal(digest(file('later')),'a37acc0842530bdffbed40e110cbad42d565f1ce38cd9e3edf7a6a297d537de0');
  const result=read(file('later')),early=read(file('early')),plan=read(file('freeze'));
  assert.equal(result.planHash,digest(file('freeze')));
  assert.equal(result.earlyHash,digest(file('early')));
  assert.equal(early.planHash,result.planHash);
  assert.deepEqual(result.early,early.result);
  for(const [name,h] of Object.entries(plan.source))assert.equal(digest(path.join(root,name)),h,name);
  const ev=evidence(),archive=read(path.join(root,paths.dashboard));
  const {start,before,after,retained,qualifies,phaseDelta}=result;
  assert.equal(ev.start,start);
  const sites=ev.sites.map(s=>s.name);
  const info=ev.sites.map(s=>({name:s.name,turns:s.turns,
    channels:Object.fromEntries(Object.entries(s.phases).map(([k,v])=>[k,v.bins.map(b=>b.remaining)]))}));
  const scores=Object.fromEntries(['early','later','full'].map(k=>[k,result[k].metrics]));
  const data={version:1,study:'right',start,before,after,retained,qualifies,phaseDelta,scores,sites,evidence:info};
  const verified=view.adapt(data,archive);
  assert.equal(ledger.inspect(verified).trial,'right');
  assert.equal(view.exportEvidence(verified).trim().split('\r\n').length,337);
  assert.equal(shared.exportPairs(verified).trim().split('\r\n').length,169);
  return data;
}
if(require.main===module){
  const bytes=JSON.stringify(create());
  if(!fs.existsSync(target)){
    const tmp=target+'.'+process.pid+'.part';
    fs.writeFileSync(tmp,bytes,{flag:'wx',mode:0o600});
    try{fs.linkSync(tmp,target);}finally{fs.unlinkSync(tmp);}
  }
  assert.equal(fs.readFileSync(target,'utf8'),bytes);
  console.log('Verified sealed November right-turn map data.');
}
module.exports={create,target};
