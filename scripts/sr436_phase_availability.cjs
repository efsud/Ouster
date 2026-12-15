/* Offline verification of the westbound Essex approach mass calculation.
 * Reads saved November model summaries, with no raw trajectories or simulator. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {signature}=require('../dashboard/static/florida-phase-essex.js');
const {calculate}=require('../dashboard/static/florida-phase-availability.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=(dir,k)=>JSON.parse(fs.readFileSync(path.join(dir,k+'.json')));
const map=k=>read(path.join(root,'dashboard/static'),'florida-simulation-phase-'+k+'.local');
const hash=b=>createHash('sha256').update(b).digest('hex');

function audit(){
  checkLock();
  const saved=read(folder,'nov-retained'),boston=read(folder,'nov-boston-phase');
  const report=read(folder,'nov-essex-through'),study=map('study'),published=map('boston');
  const frozen=read(path.join(root,'data/mgctm/validation-20261124-20261208T200100'),'frozen-model');
  for(const site of frozen.geometry)for(const a of Object.values(site.approaches))a.rate=Array(12).fill(0);
  assert.deepEqual(study.geometry,frozen.geometry);assert.deepEqual(study.physics,frozen.physics);
  assert.deepEqual(report,map('essex'));assert.deepEqual(published.trace,boston.trace);
  assert.equal(report.key,hash(signature(study,boston)));
  assert.equal(saved.recordHash,boston.recordHash);
  for(const i of [3,4]){
    const v=study.periods.nov.evidence[i];
    assert.deepEqual(v.prior,saved.originalSignals[i]);assert.deepEqual(v.trial,v.prior);
  }
  const mesh=network({sites:study.geometry},study.physics);
  const result=calculate(study,boston,report,mesh);
  for(const k of ['before','after']){
    const {bins,prefixes}=result[k];
    for(const [i,r] of prefixes.entries()){
      assert.equal(r.initial,bins[0].initial);
      assert.equal(r.final,bins[i].final);
      assert.ok(Math.abs(r.total-bins.slice(0,i+1).reduce((v,w)=>v+w.total,0))<1e-6);
      assert.ok(Math.abs(r.total-result.before.prefixes[i].total)<1e-6);
      assert.ok(Math.abs(r.stable-result.before.prefixes[i].stable)<1e-6);
      assert.ok(r.stableMin<=r.stableMax+1e-6);
    }
  }
  return result;
}
if(require.main===module){
  const report=audit(),bytes=JSON.stringify(report);
  const file=path.join(folder,'nov-essex-availability.json');
  if(fs.existsSync(file))assert.equal(hash(fs.readFileSync(file)),hash(bytes));
  else fs.writeFileSync(file,bytes,{mode:0o600,flag:'wx'});
  console.log('Verified two sets of four intervals and four cumulative bounds per clock.');
}
module.exports={audit};
