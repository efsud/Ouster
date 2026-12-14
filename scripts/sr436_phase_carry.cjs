/* Joint Essex WB stock diagnostic, from saved local November summaries only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit:availability}=require('./sr436_phase_availability.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-carry.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
const map=k=>read(path.join(root,'dashboard/static','florida-simulation-phase-'+k+'.local.json'));

function audit(){
  const baseline=availability();
  assert.deepEqual(baseline,read(path.join(folder,'nov-essex-availability.json')));
  const study=map('study'),mesh=network({sites:study.geometry},study.physics);
  const data=analyze(study,map('boston'),map('essex'),mesh);
  for(const [i,k] of ['before','after'].entries()){
    const {bins,prefixes}=baseline[k];
    assert.equal(bins[0].initial,data.initial);
    assert.equal(bins[3].initial,data.archived[i]);
    for(const key of ['continued','both']){
      const a=data[k][key];
      assert.deepEqual(a.targets,bins.map(b=>b[key]));
      if(a.unlimited.feasible){
        assert.ok(prefixes.every(b=>b.stable+1e-6>=b[key]));
      }else{
        const b=prefixes[a.unlimited.failed-1];
        assert.ok(b.stable<b[key]);
      }
      assert.ok(a.free.feasible);
      if(a.finite.feasible){
        for(const w of [a.finite.minimum,a.finite.maximum]){
          for(const [j,b] of prefixes.entries()){
            const released=w.passed.slice(0,j+1).reduce((s,v)=>s+v,0);
            assert.ok(released<=b.stable+1e-6);
            assert.ok(Math.abs(released+w.stocks[j+1]-b.throughMass)<1e-6);
          }
        }
      }
    }
  }
  return data;
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-essex-carry.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Checked four consecutive intervals for both passage subsets and both replays.');
}
module.exports={audit};
