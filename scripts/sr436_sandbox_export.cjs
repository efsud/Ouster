/* Read sealed outcomes only. No fitted policy tables, raw clocks, object
 * identifiers, controller commands or observation targets enter this file. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const study=require('./sr436_sandbox_study.cjs');
const {files}=require('./sr436_sandbox_clock.cjs');
const {prepareNovember,root}=require('./sr436_plaza_trace.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {geometry}=require('../dashboard/static/florida-ctm-map.js');
const {inspect}=require('../dashboard/static/florida-phase-budget.js');
const view=require('../dashboard/static/florida-sandbox-data.js');
const web=path.join(root,'dashboard/static');
const target=path.join(web,'florida-simulation-sandbox.local.json');
const load=f=>JSON.parse(fs.readFileSync(f));
function scenario(r){
  const {run,changes,outcomes}=r;
  const bins=Object.fromEntries(Object.entries(run.bins).map(([key,array])=>[key,array.map(b=>({
    entries:b.count,trips:b.trips,delaySeconds:b.delaySeconds,queue:b.queueMean,served:b.service,
    through:b.moves[0].served,left:b.moves[1].served,right:b.moves[2].served,
    green:b.green,unknown:300-b.known,backlog:b.backlog,wait:b.outsideS
  }))]));
  const scores=Object.fromEntries(Object.entries(outcomes).map(([name,row])=>{
    const {value,qualifies,failures}=changes[name];
    const {main,east,west,side,final}=row;
    return [name,{main,east,west,side,final,value,qualifies,failures}];
  }));
  return {plan:r.plan,bins,scores,density:run.density};
}
function create(){
  const {prior:q}=study.history(study.folder,study.provenance(),'diagnostic');
  assert.ok(q.diagnostic,'Timing experiment is incomplete');
  const {info}=q.freeze;
  const {net}=prepareNovember();
  const original=load(files.original),roads=load(path.join(web,'sr436-heatmap-roads.json'));
  const {sideAxes}=load(path.join(web,'florida-simulation-figures.local.json'));
  const {cells}=network(net,{arterialCapacityVph:2300});
  const locate=geometry(net.sites,roads,sideAxes);
  const positions=cells.map(c=>({id:c.id,coords:locate(c).coords,key:c.approach,group:c.group,lanes:c.lanes,dx:c.dx}));
  const sites=info.rows.map((s,i)=>{
    const {origin,name,approaches}=net.sites[i];
    assert.equal(name,s.name);
    const recorded=original.sites[i].replay.flatMap(([n,v])=>Array(n).fill(v));
    const originalBudget=inspect(recorded).phases;
    const phases=Object.fromEntries(Object.entries(approaches).map(([k,v])=>[k,v.phases]));
    const options=Object.fromEntries(s.actions.map(a=>[a.code,a.budget.phases]));
    return {name,origin:[origin.lat,origin.lng],cycle:s.template.cycle,missing:s.quality.missing,
      phases,original:originalBudget,options};
  });
  const out={version:1,simulation:true,start:info.start,sites,cells:positions,grid:q.grid.total,
    feasible:q.grid.feasible,qualified:q.grid.qualifies,agent:q.train.agent.curve,random:q.train.random.curve};
  for(const mode of ['timed','flat']){
    const {rows,refs}=q.diagnostic[mode];
    assert.equal(refs.learned,refs.example);
    if(mode==='timed'){
      assert.equal(refs.learned,refs.random);
      assert.equal(refs.fixedSplit,refs.exampleSplit);
    }
    out[mode]=Object.fromEntries(Object.entries(refs).filter(([k])=>k==='reference'||Object.hasOwn(view.cases,k))
      .map(([k,v])=>[k,scenario(rows[v])]));
  }
  return view.verify(out);
}
if(require.main===module){
  const raw=JSON.stringify(create());
  if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===raw,'Existing private view differs');
  else{
    const part=target+'.'+process.pid+'.part';
    fs.writeFileSync(part,raw,{flag:'wx',mode:0o600});
    try{fs.linkSync(part,target);}finally{fs.unlinkSync(part);}
  }
  console.log('Verified sealed offline scenarios and five-minute measures.');
}
module.exports={create,target};
