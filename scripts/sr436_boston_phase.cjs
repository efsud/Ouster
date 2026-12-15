/* November development diagnostic. Never refit or overwrite either source study. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const engine=require('../dashboard/static/florida-simulation-engine.js');
const gates=require('../dashboard/static/florida-gate-metrics.js');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {decision,revisedInput,compare}=require('./sr436_phase_replay.cjs');
const {near,checkFlows}=require('./sr436_phase_flow.cjs');
const {csv}=require('./publish_sr436_phase_study.cjs');
const root=path.join(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const archive=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const web=path.join(root,'dashboard/static');
const load=(dir,name)=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json')));
const digest=x=>createHash('sha256').update(x).digest('hex');
const sum=a=>a.reduce((s,v)=>s+v,0);
const keyOf=r=>r.i+(r.direction==='eastbound'?'W':'E');
const expanded=runs=>runs.flatMap(([n,x])=>Array(n).fill(x));
const configurations=['original','boston','phase','combined'];

function verifyChange(base,next){
  const check=structuredClone(next);
  let changed=0;
  for(const [i,s] of check.sites.entries()){
    const a=expanded(base.sites[i].replay),b=expanded(s.replay);
    assert.equal(a.length,3600);assert.equal(b.length,3600);
    for(const [t,state] of a.entries())for(let j=0;j<8;j++)if(state[j]!==b[t][j]){
      assert.ok(i===2&&t<620&&state[j]==='?'&&'GYR'.includes(b[t][j]),'Outside the Renaissance gap');
      changed++;
    }
    s.replay=base.sites[i].replay;
  }
  assert.deepEqual(check,base,'A non-signal input changed');
  assert.equal(changed,1722);
}
function score(r,model,k){
  const reasons=gates.reasons({...r,model},k,'revised','model');
  return {reasons,error:reasons.length?null:model[k]-r.revised[k]};
}
function paired(r,before,after,queue){
  const errors={};
  for(const k of ['count','delay']){
    const a=score(r,before,k),b=score(r,after,k);
    errors[k]={before:a.error,after:b.error,beforeReasons:a.reasons,afterReasons:b.reasons};
  }
  const missing=[];
  if(!Number.isFinite(queue))missing.push(r.direction==='westbound'?'no comparable mapped queue':'no recorded queue');
  if(r.revised.covered!==300)missing.push('requires 300 covered seconds');
  const a=[...errors.delay.beforeReasons,...missing],b=[...errors.delay.afterReasons,...missing];
  errors.queue={before:a.length?null:before.queue-queue,after:b.length?null:after.queue-queue,beforeReasons:a,afterReasons:b};
  return errors;
}
function factorial(records){
  const result={};
  for(const [key,metric,direction] of [['delay','delay'],['east','count','eastbound'],['west','count','westbound'],
      ['eastDelay','delay','eastbound'],['westDelay','delay','westbound']]){
    const all=records.filter(r=>!direction||r.direction===direction);
    const support=all.filter(row=>configurations.every(name=>Number.isFinite(score(row,row[name],metric).error)));
    const value={n:support.length};
    for(const name of configurations)value[name]=support.length?sum(support.map(r=>Math.abs(r[name][metric]-r.revised[metric])))/support.length:null;
    result[key]=value;
  }
  return result;
}
function build(){
  checkLock();
  const recBytes=fs.readFileSync(path.join(archive,'nov24-ctm.json')),rec=JSON.parse(recBytes);
  const fixed=load(archive,'frozen-model'),signals=load(folder,'nov-signals'),first=load(folder,'nov-retained');
  const g=load(web,'florida-simulation-gate-audit.local').periods.nov;
  assert.equal(digest(recBytes),signals.recordHash);assert.equal(first.recordHash,signals.recordHash);
  assert.equal(g.start,rec.start);assert.equal(g.end-g.start,3600);
  assert.equal(g.rows.length,168);assert.equal(g.sites.length,7);
  const input=replayInputs(fixed.geometry,rec),physics=fixed.physics;
  const boston=g.sites[6].directions.westbound.road.rows;
  assert.ok(boston.every(b=>b.covered>=240&&Number.isInteger(b.count)&&b.count>0));
  assert.equal(sum(boston.map(b=>b.count)),1437);
  near(sum(input.sites[6].approaches.E.rate)*300,409,'Original Boston input');
  input.sites[6].approaches.E.rate=boston.map(r=>r.count/300);
  const next=revisedInput(input,signals);
  verifyChange(input,next);
  const mapKey=digest(JSON.stringify(g));
  const config=digest(JSON.stringify([physics,next,signals.recordHash,mapKey]));
  const cache=path.join(folder,'nov-boston-combined.json');
  let sim;
  if(fs.existsSync(cache)){
    const saved=JSON.parse(fs.readFileSync(cache));
    assert.equal(saved.config,config);sim=saved.sim;
  }else{
    sim=engine.simulate(next,{},'replay',{physics,fiveMinute:true,cellDensity:true,queueSeries:true});
    near(sim.audit.massResidual,0,'Engine mass');
    const tmp=cache+'.part';
    fs.writeFileSync(tmp,JSON.stringify({config,sim}),{flag:'wx',mode:0o600});
    fs.renameSync(tmp,cache);
  }
  const bins={};
  for(const r of g.rows){
    const key=keyOf(r);
    (bins[key]??=[]).push(r.boston);
    assert.equal(bins[key].length,r.bin);
    assert.equal(r.start,g.start+(r.bin-1)*300);
  }
  const before=checkFlows(input,physics,{audit:g.audit.boston,density:g.density.boston,bins});
  const after=checkFlows(next,physics,{audit:sim.audit,density:sim.cellDensity,bins:sim.fiveMinute,queues:sim.queueSeries});
  near(before.checks.initial,after.checks.initial,'Warm-up');near(before.checks.entered,after.checks.entered,'Fixed arrivals');
  const records=[],rows=g.rows.map(r=>{
    const j=r.bin-1,key=keyOf(r);
    const x=first.rows.find(row=>row.bin===r.bin&&r.i===row.i&&row.direction===r.direction);
    assert.equal(r.known,x.known);assert.equal(x.start,r.start);
    for(const k of ['count','trips','delaySeconds','delay'])assert.equal(x.before[k],r.baseline[k]);
    const a=before.rows[key][j],b=after.rows[key][j],east=r.direction==='eastbound';
    const queue=east?x.observed.queue:null;
    if(east)for(const k of ['count','delay','n'])assert.equal(x.observed[k],r.revised[k]);
    records.push({...r,original:r.baseline,phase:x.after,combined:b});
    const errors=paired(r,a,b,queue);
    for(const k of ['count','delay']){
      const prior=gates.values(r,k,'demand');
      assert.equal(errors[k].before,prior.newError);
    }
    return {...x,observed:{count:r.revised.count,delay:r.revised.delay,n:r.revised.n,coveredSeconds:r.revised.covered,queue},
      completed:r.revised.n,exits:r.revised.stop,before:a,after:b,errors};
  });
  const summary=decision(rows),byDirection={};
  for(const d of ['eastbound','westbound'])byDirection[d]=compare(rows.filter(r=>r.direction===d),'delay');
  const four=factorial(records);
  for(const key of ['delay','east','west']){
    const prior=gates.summarize(g.rows.filter(r=>key==='delay'||r.direction===key+'bound'),key==='delay'?'delay':'count','demand');
    assert.equal(summary[key].n+summary[key].loss,prior.n);
    if(!summary[key].loss)near(prior.after,summary[key].before,'Gate baseline');
  }
  return {version:1,start:g.start,end:g.end,recordHash:signals.recordHash,mapKey,rows,summary,byDirection,four,
    density:{before:g.density.boston,after:sim.cellDensity},
    trace:{before:before.traces,after:after.traces},checks:{before:before.checks,after:after.checks},
    side:{before:before.side,after:after.side}};
}
function publish(result){
  const {recordHash,mapKey,...payload}=result;
  const first=load(web,'florida-simulation-phase-study.local').periods.nov;
  assert.equal(result.start,first.start);
  const phase=load(folder,'nov-signals');
  assert.equal(phase.recordHash,recordHash);
  first.evidence.forEach((v,i)=>assert.deepEqual(v.trial,phase.sites[i].replay));
  const file=path.join(web,'florida-simulation-phase-boston.local.json');
  const tmp=file+'.part';
  const sheet=csv({nov:payload}).replace('"retained","trial"','"boston_only","boston_plus_reports"')
    .replace('"retained_minus_observed","trial_minus_observed"','"boston_only_minus_observed","boston_plus_reports_minus_observed"');
  fs.writeFileSync(tmp,JSON.stringify({...payload,csv:sheet}),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,file);
}
if(require.main===module){
  const file=path.join(folder,'nov-boston-phase.json');
  if(!fs.existsSync(file)){
    const result=build();
    fs.writeFileSync(file+'.part',JSON.stringify(result),{flag:'wx',mode:0o600});
    fs.renameSync(file+'.part',file);
  }
  checkLock();
  const result=JSON.parse(fs.readFileSync(file));
  assert.equal(result.mapKey,digest(JSON.stringify(load(web,'florida-simulation-gate-audit.local').periods.nov)));
  publish(result);
  console.log(JSON.stringify({summary:result.summary,four:result.four,checks:result.checks}));
}
module.exports={verifyChange,paired,factorial,publish};
