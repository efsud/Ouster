/* Offline side service check. No CTM replay or changes to frozen inputs. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit:sourceAudit}=require('./sr436_phase_origins.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-side.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const archive=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const web=path.join(root,'dashboard/static');
const read=(dir,file)=>JSON.parse(fs.readFileSync(path.join(dir,file+'.json')));

function audit(){
  const {result}=sourceAudit();
  assert.deepEqual(result,read(folder,'nov-source-queues'));
  const b=read(folder,'nov-boston-phase'),study=read(web,'florida-simulation-phase-study.local');
  const signals=read(folder,'nov-signals'),record=read(archive,'nov24-ctm'),fixed=read(archive,'frozen-model');
  const mesh=network({sites:study.geometry},study.physics);
  const geometry=structuredClone(study.geometry);
  for(const site of geometry)for(const a of Object.values(site.approaches)){
    assert.deepEqual(a.rate,Array(12).fill(0));
    delete a.rate;
  }
  assert.deepEqual(geometry,fixed.geometry);
  assert.deepEqual(study.physics,fixed.physics);
  for(const [i,e] of study.periods.nov.evidence.entries()){
    assert.deepEqual(e.prior,record.network.sites[i].replay);
    assert.deepEqual(e.trial,signals.sites[i].replay);
  }
  for(const a of mesh.approaches.filter(a=>!a.main)){
    const arrivals=mesh.edges.filter(e=>e.to===a.head[0]);
    assert.equal(arrivals.length,a.mix.filter(x=>x>0).length);
    for(const e of arrivals)assert.ok(e.from===-1&&e.source!==undefined&&e.enter===a.index);
    for(const [m,weight] of a.mix.entries())if(weight>0){
      const exits=mesh.edges.filter(e=>e.leave===a.index&&e.m===m);
      assert.ok(exits.every(e=>e.from===a.stop[0]&&e.phase===a.phases[m]));
      assert.ok(Math.abs(exits.reduce((s,e)=>s+e.weight,0)-1)<1e-9);
    }
  }
  return analyze(study,b,mesh,result);
}
if(require.main===module){
  const result=audit(),name='nov-side-service';
  if(fs.existsSync(path.join(folder,name+'.json')))assert.deepEqual(result,read(folder,name));
  else fs.writeFileSync(path.join(folder,name+'.json'),JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Verified side service floors over 13 approaches, 13 time cuts and two archived clocks.');
}
module.exports={audit};
