/* Chronological support and balance checks. Running this file verifies the
 * disabled November control only. No field candidate is selected here. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const {near}=require('./sr436_phase_flow.cjs');
const {prepareNovember,verifyBaseline,paths,root,key,load}=require('./sr436_plaza_trace.cjs');
const folder=path.dirname(paths.observations);
const control=folder+'/nov-plaza-discharge-base.json';
const reference=folder+'/nov-plaza-cycles.json';
const protocol='docs/florida-plaza-discharge.md';
const files=[...Object.values(paths),protocol,reference,'scripts/sr436_plaza_discharge.cjs',
  'scripts/sr436_discharge_baseline.cjs','scripts/sr436_plaza_trace.cjs','scripts/sr436_phase_flow.cjs',
  'scripts/sr436_phase_replay.cjs','scripts/sr436_westbound.cjs','scripts/calibrate_florida_ctm.cjs',
  'dashboard/static/florida-simulation-engine.js','dashboard/static/florida-westbound-metrics.js'];
const digest=v=>createHash('sha256').update(v).digest('hex');
const hashes=list=>Object.fromEntries(list.map(p=>[p,digest(fs.readFileSync(path.join(root,p)))]));
const sum=(rows,fn=x=>x)=>rows.reduce((s,r)=>s+fn(r),0);

function once(relative,build){
  assert.equal(path.dirname(relative),folder);
  const dest=path.join(root,relative);
  if(!fs.existsSync(dest)){
    const temp=dest+'.part',fd=fs.openSync(temp,'wx',0o600);
    try{
      const result=build();
      fs.writeFileSync(fd,JSON.stringify(result,(k,x)=>{
        if(typeof x==='number')assert.ok(Number.isFinite(x),'Invalid numeric output '+k);
        return x;
      }));
      fs.linkSync(temp,dest);
    }finally{fs.closeSync(fd);fs.unlinkSync(temp);}
  }
  return load(relative);
}

function phaseDigest(sites,end){
  const sequences=sites.map(site=>site.replay.flatMap(([n,x])=>{
    assert.ok(Number.isInteger(n)&&n>0&&/^[GRY?]{8}$/.test(x));
    return Array(n).fill(x);
  }));
  for(const sequence of sequences)assert.equal(sequence.length,3600);
  const stream=Array.from({length:end},(_,i)=>sequences.map(s=>s[i]).join('')).join('');
  return digest(stream);
}

// Original report support drives the frozen scores. The physical replay
// may have additional archived signal seconds. Verify both clocks separately.
function coverage(net,recording,p,bins,endBin){
  assert.equal(p.start,recording.start);
  const details=[];
  for(const [i,site] of net.sites.entries()){
    const archive=recording.network.sites[i];
    assert.equal(archive.id,site.id);
    const expand=s=>s.replay.flatMap(([n,colors])=>Array(n).fill(colors)).slice(0,300*endBin);
    const old=expand(archive),now=expand(site);
    assert.equal(old.length,300*endBin);assert.equal(now.length,old.length);
    for(const [t,prior] of old.entries())for(let c=0;c<8;c++){
      if(prior[c]!=='?')assert.equal(now[t][c],prior[c],'Original signal changed');
    }
    for(const r of p.rows.filter(row=>row.i===i&&row.bin<=endBin)){
      const arm=key(r).slice(-1),phase=site.approaches[arm].phases[0];
      assert.equal(archive.approaches[arm].phases[0],phase);
      const count=xs=>xs.slice((r.bin-1)*300,r.bin*300).filter(x=>x[phase-1]!=='?').length;
      const original=count(old),replay=count(now);
      assert.equal(r.known,original,'Frozen signal coverage changed');
      assert.equal(bins[key(r)][r.bin-1].known,replay,'Simulation clock differs');
      if(replay!==original)details.push({arm:key(r),bin:r.bin,phase,original,replay});
    }
  }
  return details;
}

// Check the physical balance and the timing of green starts independently of the simulation time loop. Accept only a prefix.
function verifyRun(run,{net,p,profile,recording},endBin){
  const {audit:a,bins,density,trace}=run,end=endBin*300;
  assert.equal(a.seconds,end);assert.equal(a.preRoll,600);
  assert.equal(a.cells,217);assert.equal(density.length,endBin);
  assert.equal(trace.length,end);
  assert.equal(a.phaseHash,phaseDigest(net.sites,end));
  near(a.initial,p.audit.timed.initial,'Initial stock');
  near(a.preIn-a.preOut,a.initial,'Pre-recording stock');
  near(a.initial+a.entered-a.exited,a.final,'Mass balance');
  near(sum(Object.values(a.originFinal)),a.originBacklog,'External queues');
  assert.ok(a.originBacklog<=a.final+1e-7&&a.maxError<1e-6&&a.tagError<1e-6&&a.ageError<1e-5);
  assert.ok(a.maxUtilization<=1+1e-7);
  let demand=sum(profile.slice(0,end));
  for(const [i,site] of net.sites.entries()){
    for(const [arm,spec] of Object.entries(site.approaches)){
      const rows=bins[i+arm];
      if(!rows){assert.ok(!'WE'.includes(arm));continue;}
      if(!'WE'.includes(arm)||i===0&&arm==='W')demand+=300*sum(spec.rate.slice(0,endBin));
      assert.equal(rows.length,endBin);
      for(const b of rows){
        assert.ok(b.trips>=-1e-7&&b.service>=b.trips-1e-7&&b.count>=-1e-7);
        assert.ok(0<=b.green&&b.green<=b.known&&b.known<=300);
        assert.ok(b.queueMean>=0&&b.queueMean<=b.queueMax+1e-7&&b.queue95<=b.queueMax+1e-7&&b.queueMax<=60+1e-7);
        near(b.delay,b.trips>=1?b.delaySeconds/b.trips:null,'Delay arithmetic');
      }
    }
  }
  near(demand,a.entered,'Exogenous demand through cut');
  const covered=p.rows.filter(r=>r.bin<=endBin);
  assert.equal(new Set(covered.map(r=>key(r)+'-'+r.bin)).size,14*endBin);
  const recoveredCoverage=coverage(net,recording,p,bins,endBin);
  const slots=net.sites[4].replay.flatMap(([n,c])=>Array(n).fill(c[1]));
  const openings=new Set([...slots.slice(0,end).join('').matchAll(/(?<=G)[YR]+(?=G)/g)].map(m=>m.index+m[0].length));
  let last=-Infinity;
  const events=[];
  for(const [t,x] of trace.entries()){
    assert.equal(t,x.t);assert.equal(x.phase,slots[t]);
    assert.equal(x.onset,openings.has(t),'Causal onset at '+t);
    assert.equal(x.activated,!!(a.periods&&x.onset&&x.stock>a.threshold+1e-10));
    if(x.activated){last=t;events.push({t,stock:x.stock,queue:x.queue,limited:[],reducedOffer:0});}
    if(x.phase!=='G')last=-Infinity;
    const age=t-last;
    const limit=age+.5<a.duration?a.capacity*(age+.5)/a.duration:null;
    near(x.limit,limit,'Ramp cap');
    assert.equal(x.age,limit===null?null:age);
    near(x.allowed,limit===null?x.request:Math.min(limit,x.request),'Allowed flow');
    near(x.phase2+x.phase5,x.service,'Movement service');
    assert.ok(x.phase2<=x.allowed+1e-7&&x.service<=a.capacity+1e-7);
    if(x.factor<1){
      assert.ok(limit!==null&&x.request>limit&&x.factor>0);
      events.at(-1).limited.push(t);
      events.at(-1).reducedOffer+=x.request-x.allowed;
    }
  }
  for(let j=0;j<endBin;j++){
    const samples=trace.slice(j*300,(j+1)*300),r=bins['4E'][j];
    for(const [field,k] of [['count','entry'],['service','service'],['trips','trips'],['delaySeconds','delaySeconds']])
      near(r[field],sum(samples,x=>x[k]),'Plaza '+field);
    near(r.queueMean,sum(samples,x=>x.queue)/300,'Queue');
    assert.equal(density[j].length,217);
    assert.ok(density[j].every(d=>Number.isFinite(d)&&d>=-1e-6&&d<=145+1e-6));
    for(const arm of Object.values(bins))assert.ok(arm[j].backlog>=-1e-7);
  }
  near(sum(Object.values(bins),b=>b[endBin-1].backlog),a.originBacklog,'Backlog at cut');
  return {events,recoveredCoverage};
}

function verifyNovemberControl(run,data){
  verifyBaseline(run,data.p);
  assert.equal(run.audit.periods,0);
  const {events,recoveredCoverage}=verifyRun(run,data,12);
  assert.deepEqual(events,[]);
  const old=load(reference);
  assert.equal(old.start,data.p.start);
  assert.equal(old.five.length,720);
  for(const k of ['entered','initial','exited','final','originBacklog'])
    near(run.audit[k],data.p.audit.timed[k],'Timed reference '+k);
  let maxGate=0,maxDensity=0,maxFive=0;
  for(const r of data.p.rows)for(const k of ['count','trips','delay','delaySeconds']){
    const value=run.bins[key(r)][r.bin-1][k];
    if(value!==null)maxGate=Math.max(maxGate,Math.abs(value-r.timed[k]));
  }
  run.density.forEach((band,j)=>band.forEach((d,i)=>{
    maxDensity=Math.max(maxDensity,Math.abs(d-data.p.density.timed[j][i]));
  }));
  for(const [i,block] of old.five.entries()){
    const part=run.trace.slice(i*5,i*5+5);
    assert.equal(block.phase,part.map(x=>x.phase).join(''));
    for(const [k,field] of [['entry','entry'],['service','exit'],['trips','trips'],
      ['delaySeconds','delaySeconds'],['queue','meanQueue']]){
      const got=sum(part,x=>x[k])/(k==='queue'?5:1);
      near(got,block[field],'Five-second '+field);
      maxFive=Math.max(maxFive,Math.abs(got-block[field]));
    }
  }
  return {approachRows:data.p.rows.length,densities:run.density.flat().length,
    fiveSecondChecks:old.five.length,maxGate,maxDensity,maxFive,recoveredCoverage};
}

function baseline(){
  const source=hashes(files);
  const item=once(control,()=>{
    const data={...prepareNovember(),recording:load(paths.recording)},{net,profile,p}=data;
    const run=experiment(net,profile,0).advance(12);
    const checks=verifyNovemberControl(run,data);
    assert.deepEqual(hashes(files),source,'Changed baseline dependencies');
    return {version:1,start:p.start,source,checks,run};
  });
  assert.equal(item.version,1);
  assert.deepEqual(item.source,source,'Obsolete disabled replay');
  return item;
}
if(require.main===module){
  const item=baseline();
  console.log(item.checks);
  for(const k of ['phaseHash','initial','entered','exited','final','maxUtilization','maxError','tagError','ageError'])
    console.log(k,item.run.audit[k]);
}
module.exports={coverage,baseline,verifyRun,verifyNovemberControl,phaseDigest,once,hashes,digest,files,control,folder};
