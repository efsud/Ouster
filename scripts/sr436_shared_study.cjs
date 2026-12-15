/* Single predeclared November experiment. Each stage is write-once.
 * Reproduce the sealed prefix before advancing its live state further.
 * December is not an input to the physical experiment or its decision. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {makeRun}=require('./sr436_shared_turn.cjs');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const {pairRows,measure}=require('./sr436_discharge_metrics.cjs');
const {prepareNovember,paths,root,key}=require('./sr436_plaza_trace.cjs');
const {tolerance}=require('../dashboard/static/florida-westbound-metrics.js');

const folder=path.join(root,'data/mgctm/ctm-delay-20261215');
const files=['freeze','early','later'].map(k=>path.join(folder,'shared-'+k+'.json'));
const digest=v=>createHash('sha256').update(v).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function encode(obj){
  return JSON.stringify(obj,(k,v)=>{
    if(typeof v==='number')assert.ok(Number.isFinite(v),'Invalid numeric output');
    return v;
  });
}
const sum=xs=>xs.reduce((s,x)=>s+x,0);
function near(v,w,label){
  if(v===null||w===null)assert.equal(v,w,label);
  else assert.ok(Number.isFinite(v)&&Number.isFinite(w)&&Math.abs(v-w)<=1e-7,label);
}
function provenance(){
  const list=new Set([...Object.values(paths),'docs/florida-shared-turn-protocol.md']);
  function walk(mod){
    const file=path.relative(root,mod.filename);
    if(list.has(file))return;
    assert.ok(!file.startsWith('..'));
    list.add(file);mod.children.forEach(walk);
  }
  walk(module);
  return Object.fromEntries([...list].sort().map(f=>[f,digest(fs.readFileSync(path.join(root,f)))]));
}
function seal(file,object){
  const bytes=encode(object);
  const part=file+'.'+process.pid+'.part';
  // Publish only a complete report. An older output cannot be replaced.
  fs.writeFileSync(part,bytes,{mode:0o600,flag:'wx'});
  try{fs.linkSync(part,file);}finally{fs.unlinkSync(part);}
  assert.equal(digest(fs.readFileSync(file)),digest(bytes));
}
function scores(rows){
  const west=rows.filter(r=>r.direction==='westbound'),east=rows.filter(r=>r.direction==='eastbound');
  const out={west:measure(west,'count'),east:measure(east,'count'),delay:measure(rows,'delay'),
    westDelay:measure(west,'delay'),eastDelay:measure(east,'delay'),
    plaza:measure(west.filter(r=>r.i===4),'delay'),renaissance:measure(west.filter(r=>r.i===2),'delay')};
  const fails=[];
  for(const k of ['west','east','delay']){
    const v=out[k];
    if(!v.n)fails.push(k+' has no pairs');
    if(v.lost||v.gained)fails.push(k+' changed support');
    if(v.n&&(k==='delay'?v.change>=-tolerance:v.change>tolerance))
      fails.push(k==='delay'?'corridor delay did not fall':k+' count error rose');
  }
  return {...out,pass:!fails.length,fails};
}
function effects(run,lo,hi,side){
  const keys=Object.keys(run.bins).filter(k=>('NS'.includes(k[1]))===side);
  const rows=keys.flatMap(k=>run.bins[k].slice(lo-1,hi)),total=k=>sum(rows.map(x=>x[k]));
  const trips=total('trips');
  const moveTotals=k=>[0,1,2].map(m=>sum(rows.map(b=>b.moves[m][k])));
  const first=lo===1?sum(keys.map(k=>run.audit.originInitial[k])):sum(keys.map(k=>run.bins[k][lo-2].backlog));
  return {approaches:keys.length,trips,arrivals:moveTotals('arrivals'),entries:total('count'),delaySeconds:total('delaySeconds'),
    delayPerCompletion:trips?total('delaySeconds')/trips:null,meanThroughQueue:total('queueMean')/rows.length,
    initialBacklog:first,finalBacklog:sum(keys.map(k=>run.bins[k][hi-1].backlog)),
    boundaryWait:total('outsideS'),roadTime:total('vehicleSeconds'),
    activeSeconds:total('activeSeconds'),extraOffered:total('extraOffered'),
    served:moveTotals('served'),heldBySupply:moveTotals('heldBySupply'),unknownStockS:moveTotals('unknownStockS')};
}
function verifyControl(actual,reference,period,end){
  assert.equal(actual.audit.seconds,300*end);
  assert.equal(actual.audit.phaseHash,reference.audit.phaseHash);
  for(const k of ['initial','entered','exited','final','originBacklog'])near(actual.audit[k],reference.audit[k],k);
  assert.equal(Object.keys(reference.bins).length,27);
  assert.deepEqual(Object.keys(actual.bins),Object.keys(reference.bins));
  for(const [arm,rows] of Object.entries(reference.bins)){
    assert.equal(rows.length,end);
    near(actual.audit.originInitial[arm],reference.audit.originInitial[arm]??0,arm+' warmup backlog');
    for(const [j,r] of rows.entries())for(const k of Object.keys(r))
      near(actual.bins[arm][j][k],r[k],arm+'/'+(j+1)+' '+k);
  }
  assert.equal(actual.density.length,end);
  for(const [j,band] of actual.density.entries()){
    assert.equal(band.length,217);
    band.forEach((v,i)=>{
      near(v,reference.density[j][i],'Control density');
      near(v,period.density.timed[j][i],'Archived density');
    });
  }
  const rows=period.rows.filter(r=>r.bin<=end);
  assert.equal(rows.length,14*end);
  for(const r of rows)for(const k of ['count','trips','delaySeconds','delay'])
    near(actual.bins[key(r)][r.bin-1][k],r.timed[k],'Archived '+k);
}
function compare(before,after,p,lo,hi){
  assert.equal(before.audit.phaseHash,after.audit.phaseHash);
  for(const field of ['initial','initialOutside','entered','seconds'])near(before.audit[field],after.audit[field],field);
  assert.deepEqual(before.audit.originInitial,after.audit.originInitial);
  for(const run of [before,after]){
    const a=run.audit;
    assert.ok(a.maxMass<1e-6&&a.maxTags<1e-6&&a.maxAge<1e-5&&a.maxStock<=1+1e-7);
    assert.ok(Math.abs(a.initial+a.entered-a.exited-a.final)<1e-6);
    for(const [k,series] of Object.entries(run.bins)){
      for(const [j,b] of series.entries()){
        const ref=before.bins[k][j];
        assert.equal(b.green,ref.green);assert.equal(b.known,ref.known);
        for(const [m,v] of b.moves.entries()){
          assert.equal(v.arrivals,ref.moves[m].arrivals);
          near(v.served+v.heldBySupply,v.offered,'Movement asking and receiving');
          assert.ok(v.heldBySupply>=-1e-7&&v.served>=-1e-7);
        }
        assert.ok(b.delay===null||Number.isFinite(b.delay));
        assert.ok(b.queueMean>=0&&b.queueMax<=60+1e-7);
      }
    }
  }
  const rows=pairRows(p.rows,after,lo,hi);
  const metrics=scores(rows);
  const side=[before,after].map(v=>effects(v,lo,hi,true));
  const main=[before,after].map(v=>effects(v,lo,hi,false));
  return {lo,hi,metrics,side,main};
}
function runStages(stage){
  const idx=['freeze','early','later'].indexOf(stage);
  assert.ok(idx>=0,'Expected freeze, early or later');
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const source=provenance();
  const planFile=files[0],earlyFile=files[1];
  if(idx>0)assert.deepEqual(read(planFile).source,source,'Inputs or solver changed after freeze');
  const prior=idx===2?read(earlyFile):null;
  if(prior)assert.equal(prior.planHash,digest(fs.readFileSync(planFile)));
  if(fs.existsSync(files[idx])){
    const existing=read(files[idx]);
    if(idx===0)assert.deepEqual(existing.source,source);
    else assert.equal(existing.planHash,digest(fs.readFileSync(planFile)));
    if(idx===2)assert.equal(existing.earlyHash,digest(fs.readFileSync(earlyFile)));
    return existing;
  }
  const {net,profile,p}=prepareNovember();
  const baseline=makeRun(net,profile);
  const independent=experiment(net,profile,0);
  const initial=baseline.advance(6);
  verifyControl(initial,independent.advance(6),p,6);
  const plan={version:1,recording:'nov',start:p.start,source,arms:Object.keys(initial.bins),
    candidate:'reserve-one-lane-GR',tolerance,firstHalfDigest:digest(encode(initial))};
  let output=plan;
  if(idx>0){
    const planHash=digest(fs.readFileSync(planFile));
    assert.deepEqual(read(planFile),plan);
    const trial=makeRun(net,profile,{shared:true});
    const head=trial.advance(6);
    const early={planHash,afterDigest:digest(encode(head)),result:compare(initial,head,p,1,6),
      audit:[initial.audit,head.audit]};
    output=early;
    if(idx===2){
      assert.ok(encode(prior)===encode(early),'Early state or decision changed');
      const before=baseline.advance(12),after=trial.advance(12);
      verifyControl(before,independent.advance(12),p,12);
      const later=compare(before,after,p,7,12),full=compare(before,after,p,1,12);
      const checks=[early.result,later,full];
      const qualifies=checks.every(x=>x.metrics.pass);
      const earlyHash=digest(fs.readFileSync(earlyFile));
      output={planHash,earlyHash,start:p.start,qualifies,retained:'timed',early:early.result,later,full,before,after};
    }
  }
  assert.deepEqual(provenance(),source,'Dependency changed during execution');
  seal(files[idx],output);
  return output;
}
if(require.main===module){
  const stage=process.argv[2],r=runStages(stage);
  if(stage==='freeze')console.log('Frozen November control',r.firstHalfDigest,Object.keys(r.source).length,'source digests');
  for(const part of ['result','early','later','full'])if(r[part]){
    const m=r[part].metrics;
    console.log(part,m.pass?'passed':m.fails.join(', '));
    for(const k of ['west','east','delay','plaza'])console.log(k,m[k].n,m[k].before,m[k].after,m[k].lost,m[k].gained);
  }
}
module.exports={scores,effects,verifyControl,compare,runStages,files,provenance};
