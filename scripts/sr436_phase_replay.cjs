/* Offline paired replay. Keep inputs, movements, physics, warm-up and original
 * observation masks fixed. Never train here or modify the frozen study. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const engine=require('../dashboard/static/florida-simulation-engine.js');
const root=path.resolve(__dirname,'..');
const archive=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const folder=path.join(root,'data/mgctm/phase-study-20261214');
const load=(dir,p)=>JSON.parse(fs.readFileSync(path.join(dir,p)));
const hash=value=>createHash('sha256').update(value).digest('hex');
const expanded=runs=>runs.flatMap(([length,state])=>Array(length).fill(state));
const total=a=>a.reduce((x,y)=>x+y,0);
const mean=a=>a.length?total(a)/a.length:null;

function p95(values){
  if(!values.length)return null;
  const s=values.slice().sort((a,b)=>a-b),i=.95*(s.length-1);
  return s[Math.floor(i)]+(s[Math.ceil(i)]-s[Math.floor(i)])*(i-Math.floor(i));
}

function revisedInput(net,signals){
  assert.equal(signals.sites.length,net.sites.length);
  const revised=structuredClone(net);
  for(const [i,s] of revised.sites.entries()){
    const evidence=signals.sites[i];
    assert.equal(s.name,evidence.name);
    const old=expanded(s.replay),next=expanded(evidence.replay);
    assert.equal(old.length,3600);assert.equal(next.length,3600);
    const added=Array(8).fill(0);
    for(let t=0;t<old.length;t++){
      assert.match(next[t],/^[GYR?]{8}$/);
      for(let p=0;p<8;p++){
        if(old[t][p]===next[t][p])continue;
        assert.equal(old[t][p],'?','An observed indication changed');
        added[p]++;
      }
    }
    added.forEach((count,p)=>assert.equal(count,total(evidence.bins.filter(b=>b.phase===p+1)
      .map(b=>b.addedRed+b.addedGreen+b.addedYellow))));
    s.replay=structuredClone(evidence.replay);
  }
  return revised;
}

function compare(rows,key){
  const pairs=rows.filter(r=>r.errors[key].before!==null&&r.errors[key].after!==null);
  const loss=rows.filter(r=>r.errors[key].before!==null&&r.errors[key].after===null).length;
  const gain=rows.filter(r=>r.errors[key].before===null&&r.errors[key].after!==null).length;
  const b=pairs.map(r=>r.errors[key].before),a=pairs.map(r=>r.errors[key].after);
  return {n:pairs.length,loss,gain,before:mean(b.map(Math.abs)),after:mean(a.map(Math.abs)),
    biasBefore:mean(b),biasAfter:mean(a),change:mean(a.map((v,j)=>Math.abs(v)-Math.abs(b[j])))};
}

function decision(rows){
  const delay=compare(rows,'delay'),east=compare(rows.filter(r=>r.direction==='eastbound'),'count');
  const west=compare(rows.filter(r=>r.direction==='westbound'),'count');
  const supported=[delay,east,west].every(r=>r.n>0&&!r.loss);
  return {delay,east,west,queue:compare(rows,'queue'),
    passes:supported&&delay.change< -1e-8&&east.change<=1e-8&&west.change<=1e-8};
}

function evaluate(row,baseline,after,queue){
  const shared=[...row.countReasons];
  if(row.boundary)shared.push('supplied boundary demand');
  const queueReasons=row.delayReasons.slice();
  if(row.observed.coveredSeconds!==300)queueReasons.push('queue requires all 300 covered seconds');
  const errs={};
  for(const key of ['count','delay','queue']){
    const reasons=key==='count'?shared:key==='delay'?row.delayReasons:queueReasons;
    const ref=key==='queue'?queue:row.observed[key];
    const err=m=>reasons.length||!Number.isFinite(m[key])||!Number.isFinite(ref)?null:m[key]-ref;
    const reasonsFor=m=>[...reasons,...(!Number.isFinite(m[key])?['no simulated value']:[]),
      ...(!Number.isFinite(ref)?['no observation']:[])];
    errs[key]={before:err(baseline),after:err(after),beforeReasons:reasonsFor(baseline),afterReasons:reasonsFor(after)};
  }
  return errs;
}

function run(day){
  assert.ok(['nov','dec8'].includes(day),'Only development and previously reviewed recordings are supported');
  const train=day==='nov', prefix=train?'nov24':'check';
  const signals=load(folder,day+'-signals.json');
  const bytes=fs.readFileSync(path.join(archive,prefix+'-ctm.json'));
  const rec=JSON.parse(bytes),refs=load(archive,prefix+'-refs.json');
  assert.equal(hash(bytes),signals.recordHash);
  assert.equal(rec.start,signals.start);assert.equal(refs.start,signals.start);
  const prior=load(archive,'validation-report.json')[train?'train':'check'];
  assert.equal(hash(JSON.stringify(rec)),prior.sourceHash);
  const fixed=load(archive,'frozen-model.json');
  const net=replayInputs(fixed.geometry,rec),afterNet=revisedInput(net,signals);
  const mesh=engine.network(net,fixed.physics);
  const opts={physics:fixed.physics,fiveMinute:true,cellDensity:true,queueSeries:true};
  const before=engine.simulate(net,{},'replay',opts), after=engine.simulate(afterNet,{},'replay',opts);
  for(const result of [before,after])assert.ok(Math.abs(result.audit.massResidual)<1e-6);
  const rows=prior.rows.map(r=>{
    const i=net.sites.findIndex(s=>s.id===r.id),dir=r.direction.toLowerCase(),j=r.bin-1;
    const key=i+(dir==='eastbound'?'W':'E'),site=signals.sites[i];
    const observed=refs.spatial.observed.sites[r.id][dir].bins[j];
    const evidence=site.bins.find(b=>b.phase===r.phase&&b.bin===r.bin);
    assert.equal(evidence.known,r.knownSeconds);
    assert.equal(observed.queueN,r.observed.coveredSeconds);
    assert.equal(r.start,signals.start+300*j);
    const link=mesh.cells.filter(c=>c.approach===key&&!c.inside);
    const values=sim=>{
      const density=sim.cellDensity[j];
      const occupancy=total(link.map(c=>density[c.id]*c.dx*c.lanes/1000));
      const max=total(link.map(c=>c.storage));
      const q=sim.queueSeries[key].slice(j*300,(j+1)*300);
      assert.equal(q.length,300);
      return {...sim.fiveMinute[key][j],queue:p95(q),linkPct:max?100*occupancy/max:null};
    };
    const original=values(before),candidate=values(after);
    for(const k of ['count','delay','trips','delaySeconds']){
      assert.ok(original[k]===r.model[k] || (Number.isFinite(original[k])&&Number.isFinite(r.model[k])
        && Math.abs(original[k]-r.model[k])<1e-7),'Archived CTM reference differs');
    }
    return {i,site:r.site,direction:dir,bin:r.bin,start:r.start,phase:r.phase,assumed:r.assumed,
      boundary:r.boundary,known:r.knownSeconds,addedGreen:evidence.addedGreen,remaining:evidence.unknown,
      completed:r.completed,exits:r.stopCrossings,observed:{...r.observed,queue:observed.v.queue},
      before:original,after:candidate,errors:evaluate(r,original,candidate,observed.v.queue)};
  });
  assert.equal(rows.length,168);
  const summary=decision(rows);
  for(const k of ['delay','count']){
    const scored=rows.filter(r=>r.errors[k].before!==null);
    assert.equal(scored.length,prior[k].n);
    assert.ok(Math.abs(mean(scored.map(r=>Math.abs(r.errors[k].before)))-prior[k].mae)<1e-7);
  }
  const projection=s=>({audit:s.audit,local:s.local,density:s.cellDensity});
  return {day,version:1,start:rec.start,end:rec.end,networkHash:signals.recordHash,physics:fixed.physics,rows,summary,
    before:projection(before),after:projection(after)};
}

if(require.main===module){
  const day=process.argv[2];assert.ok(['nov','dec8'].includes(day));
  const dest=path.join(folder,day+'-replay.json');
  assert.ok(!fs.existsSync(dest),'Existing experiment retained');
  const result=run(day);
  const tmp=dest+'.part';
  fs.writeFileSync(tmp,JSON.stringify(result),{flag:'wx',mode:0o600});
  fs.renameSync(tmp,dest);
  console.log(day,JSON.stringify(result.summary));
}
module.exports={compare,decision,evaluate,p95,revisedInput,run};
