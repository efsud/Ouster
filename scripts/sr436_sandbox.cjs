/* CLI for the sealed study. The frozen module returns the entire packet
 * including its hash. Read its result without reopening any completed stage. */
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const study=require('./sr436_sandbox_study.cjs');

function report({hash,result:r}){
  assert.equal(study.digest(r),hash);
  const summary={stage:r.stage,hash};
  if(r.stage==='freeze')return {...summary,plans:r.info.plans,reference:r.control.change.value};
  if(r.stage==='train')return {...summary,newTrials:r.fresh.length,episodes:r.agent.n,
    learned:r.agent.episodes[r.agent.best].value,random:r.random.episodes[r.random.best].value};
  if(r.stage==='grid')return {...summary,total:r.total,feasible:r.feasible,qualified:r.qualifies,gaps:r.gaps};
  for(const mode of ['timed','flat'])if(r[mode]){
    const {refs,rows}=r[mode];
    summary[mode]=Object.fromEntries(Object.entries(refs).map(([label,id])=>[label,
      Object.fromEntries(Object.entries(rows[id].changes).map(([block,c])=>[block,
        {qualifies:c.qualifies,value:c.value}]))]));
  }
  return summary;
}
function execute(stage,api=study){
  assert.ok(api.stages.includes(stage),'Expected freeze, train, grid, validate or diagnostic');
  const {parents,prior}=api.history(api.folder,api.provenance(),stage);
  if(prior[stage])return {existing:true,...report({hash:parents[stage],result:prior[stage]})};
  const packet=api.run(stage);
  assert.equal(packet.result.stage,stage);
  const saved=api.history(api.folder,api.provenance(),stage);
  assert.equal(saved.parents[stage],packet.hash);
  return {existing:false,...report(packet)};
}
if(require.main===module){
  const stage=process.argv[2];
  if(stage==='status'){
    const source=study.provenance();
    for(const name of study.stages){
      if(!fs.existsSync(study.file(study.folder,name))){
        console.log('Next stage',name);
        break;
      }
      const {parents}=study.history(study.folder,source,name);
      console.log('Sealed',name,parents[name]);
    }
  }else console.log(JSON.stringify(execute(stage)));
}
module.exports={execute,report};
