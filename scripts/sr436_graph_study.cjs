/* Offline, write-once November study. The CLI stages run in this order:
 * freeze -> train -> validate -> diagnostic. Later stages reproduce the
 * chosen prefix and continue its state. Only "train" may fit weights. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {prepareNovember,paths,root}=require('./sr436_plaza_trace.cjs');
const {verifyControl,compare}=require('./sr436_shared_study.cjs');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const reference=require('./sr436_shared_turn.cjs');
const {pairRows}=require('./sr436_discharge_metrics.cjs');
const {makeRun}=require('./sr436_graph_solver.cjs');
const {fit,persistence}=require('./sr436_graph_fit.cjs');

const folder=path.join(root,'data/mgctm/ctm-delay-20261215');
const stages=['freeze','train','validate','diagnostic'];
const file=stage=>path.join(folder,'graph-'+stage+'.json');
const protocol='docs/florida-graph-ctm-protocol.md';
const zero=Object.freeze(Array(6).fill(0));
const sha=x=>createHash('sha256').update(x).digest('hex');
const encode=obj=>JSON.stringify(obj,(k,v)=>{
  if(typeof v==='number')assert.ok(Number.isFinite(v),'Nonfinite study output');
  return v;
});
const digest=obj=>sha(encode(obj));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function provenance(){
  const sources=new Set([...Object.values(paths),protocol]);
  const walk=m=>{
    const name=path.relative(root,m.filename);
    assert.ok(!name.startsWith('..'));
    if(sources.has(name))return;
    sources.add(name);
    m.children.forEach(walk);
  };
  walk(module);
  const list=Object.fromEntries([...sources].sort().map(s=>[s,sha(fs.readFileSync(path.join(root,s)))]));
  assert.equal(list[protocol],'86b270e84706ecd851ffac7921bbf63854b545a73971b81f255fc385bb9825de');
  return {node:process.version,platform:process.platform,arch:process.arch,files:list};
}
function read(file){
  const {hash,result}=JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(digest(result),hash,'Sealed content changed');
  return {hash,result};
}
function seal(file,result){
  const part=file+'.'+process.pid+'.part';
  const hash=digest(result);
  fs.writeFileSync(part,encode({hash,result}),{flag:'wx',mode:0o600});
  try{fs.linkSync(part,file);}finally{fs.unlinkSync(part);}
  const saved=read(file);
  assert.equal(saved.hash,hash);
  return saved;
}
function validateChain(dir,source,until){
  assert.ok(stages.includes(until));
  const chain={},parents={};
  for(const stage of stages){
    const target=path.join(dir,'graph-'+stage+'.json');
    if(stage===until&&!fs.existsSync(target))break;
    const packet=read(target);
    assert.equal(packet.result.stage,stage);
    assert.deepEqual(packet.result.parents,parents,'Stage ancestry changed');
    if(stage==='freeze')assert.deepEqual(packet.result.source,source,'Graph inputs changed after freeze');
    chain[stage]=packet.result;
    parents[stage]=packet.hash;
    if(stage===until)break;
  }
  return {chain,parents};
}
function prefix(period,end){
  const rows=period.rows.filter(r=>r.bin<=end);
  assert.equal(rows.length,14*end);
  return {start:period.start,rows,density:{timed:period.density.timed.slice(0,end)}};
}
function baseline(net,profile){
  const identity=makeRun(net,profile,zero);
  const independent=experiment(net,profile,0);
  const original=reference.makeRun(net,profile);
  return (p,hi)=>{
    const q=identity.advance(hi),b=original.advance(hi);
    verifyControl(q,independent.advance(hi),p,hi);
    assert.deepEqual(q.bins,b.bins);assert.deepEqual(q.density,b.density);
    assert.equal(q.audit.ordering.changed,0);assert.equal(q.audit.ordering.mass,0);
    for(const [k,v] of Object.entries(b.audit))assert.deepEqual(q.audit[k],v);
    return q;
  };
}
function audit(run,end){
  const a=run.audit,q=a.ordering;
  assert.equal(a.seconds,end*300);
  assert.ok(a.maxClass<1e-6&&a.maxLink<1e-8&&q.maxFraction<=.25);
  assert.ok(q.changed<=q.opportunities&&q.opportunities+q.masked<=q.links*a.seconds);
  assert.ok(/^[a-f0-9]{64}$/.test(a.stateHash));
  assert.equal(run.transfers.length,q.links);
  let total=0;
  for(const transfer of run.transfers){
    assert.equal(transfer.windows.length,end);
    for(const w of transfer.windows){
      assert.ok(Math.abs(sum(w.net))<1e-6&&w.mass>=0&&w.seconds<=300);
      total+=w.mass;
    }
  }
  assert.ok(Math.abs(total-q.mass)<1e-6);
  for(const [name,series] of Object.entries(run.ledger)){
    assert.equal(series.length,end);
    for(const [j,rows] of series.entries())for(const [m,v] of rows.entries()){
      const a=run.bins[name][j].moves[m];
      assert.ok(Math.abs(v.initial+a.entered-a.served-v.final)<1e-6);
      assert.ok(Math.abs(v.initialTags+a.entered-a.trips-v.finalTags)<1e-6);
      assert.equal(v.initialTags,series[j-1]?.[m].finalTags??0);
      if(j)assert.equal(v.initial,series[j-1][m].final);
    }
  }
}
function evaluate(before,after,p,lo,hi){
  assert.ok(p.rows.every(r=>r.bin<=hi));
  for(const state of [before,after])audit(state,hi);
  const result=compare(before,after,p,lo,hi);
  const rows=pairRows(p.rows,after,1,hi);
  const common=persistence(rows,lo,hi);
  for(const k of ['east','west','delay']){
    const m=result.metrics[k];
    assert.ok(m.n>0&&!m.lost&&!m.gained&&m.n===common[k].eligible,'Paired support changed');
  }
  return {...result,common};
}
function snapshot(before,after,p,lo,hi){
  return {control:digest(before),trial:digest(after),audit:after.audit,
    comparison:evaluate(before,after,p,lo,hi)};
}
function train(net,profile,control,p){
  assert.ok(p.rows.every(r=>r.bin<=4));
  const records=new Map();
  const learned=fit(w=>{
    const after=makeRun(net,profile,w).advance(4);
    const rec=snapshot(control,after,p,1,4);
    records.set(encode(w),rec);
    return rec.comparison;
  });
  const selected=records.get(encode(learned.weights));
  assert.ok(learned.evaluations<=105);
  assert.equal(learned.eligible,selected.comparison.metrics.pass);
  return {learned,selected};
}
// A prefix digest includes every per-bin observation-independent model output
// and a raw-byte fingerprint of stocks, tags, age moments and source queues.
function identical(x,y){
  assert.equal(digest(x),digest(y),'Replayed prefix changed');
}
function produce(stage,chain,source){
  const {net,profile,p}=prepareNovember();
  const base=baseline(net,profile);
  const first=prefix(p,4);
  const b4=base(first,4);
  assert.equal(b4.audit.ordering.links,16);
  const placebo=evaluate(b4,b4,first,1,4);
  assert.deepEqual(['east','west','delay'].map(k=>placebo.metrics[k].n),[12,15,35]);
  const frozen={start:p.start,source,control:digest(b4),audit:b4.audit,reference:placebo.metrics};
  if(stage==='freeze')return frozen;
  for(const [k,v] of Object.entries(frozen))identical(v,chain.freeze[k]);
  if(stage==='train')return train(net,profile,b4,first);
  const {learned,selected}=chain.train;
  assert.deepEqual(learned.weights,learned.centers[learned.selected].weights);
  const replay=makeRun(net,profile,learned.weights);
  const head=replay.advance(4);
  identical(snapshot(b4,head,first,1,4),selected);

  const six=prefix(p,6),b6=base(six,6),a6=replay.advance(6);
  const mid=snapshot(b6,a6,six,5,6);
  assert.deepEqual(['east','west','delay'].map(k=>mid.comparison.metrics[k].n),[6,9,17]);
  if(stage==='validate')return {validation:mid};
  assert.equal(stage,'diagnostic');
  identical(mid,chain.validate.validation);
  // Reach the final six bins only after both prefix checks succeed.
  const hour=prefix(p,12),before=base(hour,12),after=replay.advance(12);
  const blocks={train:selected.comparison,validate:mid.comparison,
    diagnostic:evaluate(before,after,hour,7,12),full:evaluate(before,after,hour,1,12)};
  const qualified=Object.values(blocks).every(x=>x.metrics.pass);
  return {start:p.start,blocks,qualified,retained:'timed',before,after};
}
function run(stage){
  assert.ok(stages.includes(stage),'Expected freeze, train, validate or diagnostic');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const lease=path.join(folder,'graph.running');
  fs.writeFileSync(lease,String(process.pid),{flag:'wx',mode:0o600});
  try{
    const source=provenance();
    const {chain,parents}=validateChain(folder,source,stage);
    if(chain[stage])return chain[stage];
    assert.equal(Object.keys(parents).length,stages.indexOf(stage));
    const result={stage,parents,...produce(stage,chain,source)};
    assert.deepEqual(source,provenance(),'Graph sources changed while running');
    assert.deepEqual(validateChain(folder,source,stage).parents,parents);
    return seal(file(stage),result).result;
  }finally{fs.unlinkSync(lease);}
}
if(require.main===module){
  const stage=process.argv[2],q=run(stage);
  if(stage==='freeze')console.log('Sealed November training control',q.control);
  if(stage==='train')console.log(q.learned.evaluations,'training evaluations. Eligible:',q.learned.eligible);
  const blocks=q.blocks??(q.selected?{train:q.selected.comparison}:q.validation?{validate:q.validation.comparison}:{});
  for(const [k,b] of Object.entries(blocks)){
    console.log(k,b.metrics.pass?'pass':'reject');
    for(const name of ['east','west','delay']){
      const m=b.metrics[name];
      console.log(name,m.n,m.before,m.after,m.change,m.lost,m.gained);
    }
  }
}
module.exports={run,provenance,seal,read,validateChain,prefix,baseline,audit,evaluate,snapshot,identical,file,folder};
