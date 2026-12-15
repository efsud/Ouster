/* Local aggregate map overlay. This reads sealed outputs only. No weights,
 * fit traces, source identifiers or raw trajectories enter the dashboard. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {provenance,validateChain,folder,audit}=require('./sr436_graph_study.cjs');
const {root,paths}=require('./sr436_plaza_trace.cjs');
const pilot=require('../dashboard/static/florida-graph-pilot.js');
const {exportTurns}=require('../dashboard/static/florida-shared-turn.js');
const target=path.join(root,'dashboard/static/florida-simulation-graph-pilot.local.json');
function create(){
  const {chain}=validateChain(folder,provenance(),'diagnostic');
  assert.ok(chain.diagnostic,'No sealed graph diagnostic');
  const {retained,qualified,blocks,start,before,after}=chain.diagnostic;
  assert.equal(start,chain.freeze.start);
  assert.deepEqual(chain.train.selected.comparison,blocks.train);
  assert.deepEqual(chain.validate.validation.comparison,blocks.validate);
  const archive=JSON.parse(fs.readFileSync(path.join(root,paths.dashboard),'utf8'));
  const sites=archive.geometry.map(x=>x.name);
  function fields(run){
    audit(run,12);
    return {bins:run.bins,density:run.density,audit:run.audit};
  }
  const packet={version:1,start,sites,retained,qualified,blocks,before:fields(before),after:fields(after),transfers:after.transfers};
  const display=pilot.adapt(packet,archive);
  assert.equal(pilot.exportPairs(display).trim().split('\r\n').length,169);
  assert.equal(exportTurns(display).trim().split('\r\n').length,973);
  return packet;
}
if(require.main===module){
  const bytes=JSON.stringify(create());
  if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===bytes,'Existing graph overlay differs');
  else{
    const part=target+'.'+process.pid+'.part';
    fs.writeFileSync(part,bytes,{mode:0o600,flag:'wx'});
    try{fs.linkSync(part,target);}finally{fs.unlinkSync(part);}
  }
  console.log('Sealed graph diagnostic verified. Timed CTM retained.');
}
module.exports={target,create};
