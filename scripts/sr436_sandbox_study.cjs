/* One-way, read-only November signal experiment. Files are sealed locally.
 * Only the training block may supply rewards to either search method. */
'use strict';
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {files}=require('./sr436_sandbox_clock.cjs');
const {root,paths}=require('./sr436_plaza_trace.cjs');
const {hold,simulator,metrics,reward}=require('./sr436_sandbox_env.cjs');
const {budget,learn,randomSearch,grid,cases}=require('./sr436_sandbox_learn.cjs');
const folder=path.join(root,'data/mgctm/ctm-delay-20261215');
const stages=['freeze','train','grid','validate','diagnostic'];
const guide='docs/florida-sandbox-protocol.md',clocks='docs/florida-sandbox-clocks.md';
const sha=s=>createHash('sha256').update(s).digest('hex');
const encode=obj=>JSON.stringify(obj,(k,v)=>{
  if(typeof v==='number')assert.ok(Number.isFinite(v),'Invalid study output');
  return v;
});
const digest=obj=>sha(encode(obj));
const key=plan=>plan.join('|');
const file=(d,stage)=>path.join(d,'sandbox-'+stage+'.json');
function provenance(){
  const set=new Set([...Object.values(paths),...Object.values(files).map(f=>path.relative(root,f)),guide,clocks]);
  function visit(m){
    const name=path.relative(root,m.filename);
    assert.ok(!name.startsWith('..'));
    if(set.has(name))return;
    set.add(name);
    m.children.forEach(visit);
  }
  visit(module);
  const hashes=Object.fromEntries([...set].sort().map(f=>[f,sha(fs.readFileSync(path.join(root,f)))]));
  assert.equal(hashes[guide],'75e8896e395890e7f6207a1fd49caf51acd26ecb218b67bc2e26fbe42b1a9a90');
  assert.equal(hashes[clocks],'6c6f55b19e9a28d4ca5fa622c1ece8dbcb0b54205e0b7c5304d4d84efe219f3c');
  return {node:process.version,arch:process.arch,platform:process.platform,files:hashes};
}
function read(name){
  const packet=JSON.parse(fs.readFileSync(name));
  assert.equal(digest(packet.result),packet.hash,'Sealed signal result changed');
  return packet;
}
function seal(name,result){
  const part=name+'.'+process.pid+'.part';
  const hash=digest(result);
  fs.writeFileSync(part,encode({hash,result}),{mode:0o600,flag:'wx'});
  try{fs.linkSync(part,name);}finally{fs.unlinkSync(part);}
  const packet=read(name);
  assert.equal(packet.hash,hash);
  return packet;
}
function history(dir,source,until){
  assert.ok(stages.includes(until));
  const prior={},parents={};
  for(const stage of stages){
    const name=file(dir,stage);
    if(stage===until&&!fs.existsSync(name))break;
    const {hash,result}=read(name);
    assert.equal(result.stage,stage);
    assert.deepEqual(result.parents,parents);
    if(stage==='freeze')assert.deepEqual(result.source,source,'Sandbox files changed since freeze');
    prior[stage]=result;parents[stage]=hash;
    if(stage===until)break;
  }
  return {prior,parents};
}

function common(a,b){
  assert.deepEqual(a.originInitial,b.originInitial);
  for(const k of ['initial','initialOutside','seconds','entered'])assert.ok(Math.abs(a[k]-b[k])<1e-6);
}
function training(sim,plan,control){
  const states=sim.simulate(plan,4);
  assert.deepEqual(Object.keys(states),['4'],'Later data passed to training');
  const state=states[4],outcome=metrics(state);
  assert.equal(outcome.end,4);
  const {audit}=state;
  if(control)common(audit,control.audit);
  const change=reward(control?.outcome??outcome,outcome);
  return {plan,hash:digest(state),audit,outcome,change};
}
function cache(sim,control,stored=[]){
  const results=new Map([control,...stored].map(r=>[key(r.plan),r]));
  const fresh=[];
  function score(plan){
    const id=key(plan);
    if(!results.has(id)){
      const row=training(sim,plan,control);
      results.set(id,row);fresh.push(row);
    }
    return results.get(id).change.value;
  }
  return {results,fresh,score};
}
function train(sim,base){
  const {fresh,score}=cache(sim,base.control);
  const agent=learn(sim.options,score),random=randomSearch(sim.options,score);
  assert.equal(agent.n,budget);assert.equal(random.n,budget);
  const plans=cases(sim.options,agent,random);
  for(const plan of Object.values(plans))score(plan);
  return {agent,random,plans,fresh};
}
function enumerate(sim,base,trained){
  const {fresh,results,score}=cache(sim,base.control,trained.fresh);
  const all=grid(sim.options);
  const rows=all.map(plan=>{score(plan);return results.get(key(plan));});
  assert.equal(results.size,all.length);
  assert.equal(rows.length,base.info.plans);
  const best=rows.reduce((a,b)=>b.change.value>a.change.value?b:a);
  const winning=rows.filter(x=>Math.abs(x.change.value-best.change.value)<=1e-12);
  const gaps={};
  for(const k of ['agent','random']){
    const strategy=trained[k];
    assert.equal(strategy.episodes.length,budget);
    for(const r of strategy.episodes)assert.equal(results.get(key(r.plan)).change.value,r.value);
    gaps[k]=best.change.value-results.get(key(strategy.policy)).change.value;
    assert.ok(gaps[k]>=0);
  }
  return {fresh,total:rows.length,feasible:rows.filter(x=>x.change.feasible).length,
    qualifies:rows.filter(x=>x.change.qualifies).length,best:best.plan,score:best.change.value,
    tied:winning.length,gaps};
}

function compare(sim,prior,end,mode){
  assert.ok(end===6&&mode==='timed'||end===12&&['timed','flat'].includes(mode));
  const {plans}=prior.train;
  const refs=Object.fromEntries(Object.entries(plans)
    .filter(([k])=>mode==='timed'||['reference','learned','example','fixedBoth'].includes(k))
    .map(([k,v])=>[k,key(v)]));
  const saved=new Map([prior.freeze.control,...prior.train.fresh].map(x=>[key(x.plan),x]));
  const blocks=end===6?{validation:[6,5]}:{train:[4,1],validation:[6,5],later:[12,7],full:[12,1]};
  const rows={};
  for(const id of new Set(Object.values(refs))){
    const earlier=saved.get(id);
    assert.ok(earlier,'Unregistered timing case');
    const states=sim.simulate(earlier.plan,end,mode);
    if(mode==='timed'){
      assert.equal(digest(states[4]),earlier.hash,'Training prefix changed');
      if(end===12)assert.equal(digest(states[6]),prior.validate.timed.rows[id].hash,'Validation prefix changed');
    }
    const outcomes={},changes={};
    const ref=rows[refs.reference];
    if(ref)common(ref.audit,states[end].audit);
    else assert.equal(id,refs.reference);
    for(const [k,[stop,first]] of Object.entries(blocks)){
      outcomes[k]=metrics(states[stop],first,true);
      changes[k]=reward(ref?.outcomes[k]??outcomes[k],outcomes[k]);
    }
    if(mode==='timed'&&end===12){
      assert.deepEqual(changes.train,earlier.change);
      assert.deepEqual(changes.validation,prior.validate.timed.rows[id].changes.validation);
    }
    const final=states[end];
    rows[id]={plan:earlier.plan,hash:digest(final),audit:final.audit,outcomes,changes,
      ...(end===12?{run:final,consistent:Object.values(changes).every(v=>v.qualifies)}:{})};
  }
  return {mode,refs,rows};
}
function produce(stage,sim,prior,source){
  if(stage==='freeze'){
    assert.equal(sim.info.plans,1458);
    const control=training(sim,hold());
    assert.equal(control.change.value,0);
    return {source,info:sim.info,control};
  }
  assert.deepEqual(sim.info,prior.freeze.info);
  if(stage==='train')return train(sim,prior.freeze);
  if(stage==='grid')return enumerate(sim,prior.freeze,prior.train);
  if(stage==='validate')return {timed:compare(sim,prior,6,'timed')};
  assert.equal(stage,'diagnostic');
  const timed=compare(sim,prior,12,'timed'),flat=compare(sim,prior,12,'flat');
  for(const id of Object.keys(flat.rows)){
    const a=flat.rows[id],b=timed.rows[id];
    common(a.audit,b.audit);
    assert.equal(a.audit.phaseHash,b.audit.phaseHash);
    for(const [k,rows] of Object.entries(a.run.bins))for(const [j,r] of rows.entries())
      r.moves.forEach((m,i)=>assert.ok(Math.abs(m.arrivals-b.run.bins[k][j].moves[i].arrivals)<1e-6));
  }
  return {timed,flat};
}
function run(stage){
  assert.ok(stages.includes(stage));
  const lease=path.join(folder,'sandbox-running.lock');
  fs.writeFileSync(lease,String(process.pid),{flag:'wx',mode:0o600});
  try{
    const source=provenance(),{prior,parents}=history(folder,source,stage);
    assert.ok(!prior[stage],'Completed stage. No repeated experiment.');
    const result={stage,parents,...produce(stage,simulator(),prior,source)};
    assert.deepEqual(provenance(),source);
    assert.deepEqual(history(folder,source,stage).parents,parents);
    return seal(file(folder,stage),result);
  }finally{fs.unlinkSync(lease);}
}
if(require.main===module){
  const stage=process.argv[2],r=run(stage);
  if(stage==='freeze')console.log('Frozen plans',r.info.plans,'reference reward',r.control.change.value);
  if(stage==='train')console.log('Unique non-reference trials',r.fresh.length,'episodes per method',r.agent.n);
  if(stage==='grid')console.log('Total, feasible, qualified',r.total,r.feasible,r.qualifies,'reward gaps',r.gaps);
  for(const mode of ['timed','flat'])if(r[mode]){
    const x=r[mode];
    for(const [k,id] of Object.entries(x.refs)){
      const r=x.rows[id];
      console.log(mode,k,Object.entries(r.changes).map(([b,c])=>[b,c.qualifies,c.value.toFixed(6)].join('/')).join(' '));
    }
  }
}
module.exports={file,folder,stages,provenance,read,seal,history,digest,training,produce,run};
