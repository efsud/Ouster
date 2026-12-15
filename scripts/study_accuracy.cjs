/* Reproduce, fit, validate, lock, then run the SR-436 retrospective test once. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const {createHash}=require('node:crypto');
const engine=require('../dashboard/static/florida-simulation-engine.js');
const {scoreRows,replayInputs}=require('./calibrate_florida_ctm.cjs');
const {measure,audit}=require('./palm_gate_measurements.cjs');
const kpis=require('./florida_hour_kpis.cjs');
const root=path.resolve(__dirname,'..');
const old=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const folder=path.join(root,'data/mgctm/accuracy-20261213');
const testDir=path.join(root,'data/reconstruction/flank-reference/20261210T203920Z');
const read=(dir,file)=>JSON.parse(fs.readFileSync(path.join(dir,file)));
const save=(name,obj)=>fs.writeFileSync(path.join(folder,'final-'+name),JSON.stringify(obj)+'\n',{flag:'wx',mode:0o600});
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const fixed=read(old,'frozen-model.json');
const inventory=read(folder,'fdot.json');
for(const [i,site] of fixed.geometry.entries()){
  assert.equal(site.name,inventory.signals[i].name);
  for(const arm of 'WE'){
    const a=site.approaches[arm];
    assert.ok(Math.abs(a.speed-inventory.signals[i].mph*.44704)<1e-8);
    a.linkLanes=inventory.signals[i].lanes[arm];
    assert.ok(Number.isInteger(a.linkLanes));
  }
}
const dirs=['Eastbound','Westbound'];
const palm='OBC-AG-SA-C257225';
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const day=t=>new Date(t*1000).toLocaleDateString('en-CA',{timeZone:'America/New_York'});
function checkDate(rec,date){
  assert.equal(day(rec.start),date);
  assert.equal(rec.end-rec.start,3600);
  assert.equal(rec.clock,'receipt_debursted');
  assert.equal(rec.network.sites.length,7);
}
function target(r){
  return {count:r.count,delay:r.delay,n:r.n,coveredSeconds:r.covered};
}
function palmMap(rec,role){
  const [before,after]=read(folder,role+'-palm.json');
  assert.equal(before.raw_frames,after.raw_frames);
  assert.equal(after.id,palm);
  const rows=measure(after,'westbound',70,fixed.geometry[5].approaches.E.speed);
  assert.deepEqual(rows.map(r=>r.count),audit(after).tallies[70].bins);
  rec.gate={old:audit(before).tallies[70].unique,mapped:sum(rows.map(r=>r.count))};
  // The original matched paths used a different lateral aperture. Do not mix references.
  rec.targets['5E']=rows.map(r=>({observed:target(r),inclusive:{count:null,delay:null,n:0},
    completed:r.n,stopCrossings:r.stop}));
}
function development(){
  const train=read(old,'nov24-ctm.json'),valid=read(old,'check-ctm.json');
  checkDate(train,'2026-11-24');checkDate(valid,'2026-12-08');
  assert.equal(hash(train),fixed.trainHash);
  const updated=read(folder,'clock-updates.json');
  for(const u of updated){
    assert.equal(u.sourceHash,hash(read(old,'check-ctm.json')));
    assert.equal(u.start,valid.start);
    valid.network.sites.find(s=>s.id===u.site).replay=u.replay;
  }
  palmMap(train,'train');
  valid.gate={old:sum(valid.targets['5E'].map(x=>x.observed.count)),mapped:null};
  assert.equal(valid.gate.old,23);
  return {train,valid};
}
function buildTest(){
  const clock=read(folder,'test-clock.json'),snapshot=read(testDir,'snapshot.json');
  const layers=read(testDir,'reconstruction.json');
  const rec={start:snapshot.start,end:snapshot.end,clock:snapshot.time_basis,targets:{},movementCounts:{},
    network:{sites:fixed.geometry.map((s,i)=>{assert.equal(s.id,clock.clocks[i].id);return {...s,...clock.clocks[i]};})}};
  checkDate(rec,'2026-12-10');
  assert.equal(clock.start,rec.start);assert.equal(clock.end,rec.end);
  assert.equal(layers.snapshot_generated_at,snapshot.generated_at);
  assert.equal(layers.start,rec.start);assert.equal(layers.end,rec.end);
  const net=kpis.network(snapshot,layers);
  const withMatches=kpis.evaluate(snapshot,net,{},true,null);
  for(const [i,ref] of fixed.geometry.entries()){
    const site=snapshot.sites.find(s=>s.id===ref.id);
    const moves=new Map(site.movement_summary.movements.map(m=>[m.movement,m.observed_tracks]));
    for(const [arm,spec] of Object.entries(ref.approaches)){
      const key=i+arm;
      rec.movementCounts[key]=Array.from(spec.destinations,d=>moves.get(arm+d)??0);
      if(!'WE'.includes(arm))continue;
      const direction=arm==='W'?'eastbound':'westbound';
      const events=withMatches.get(ref.id+'|'+direction).events;
      const rows=measure(site,direction,70,spec.speed);
      rec.targets[key]=rows.map((r,j)=>{
        if(key==='0W'||key==='6E')assert.ok(r.covered>=240 && r.count>0,'Insufficient boundary support');
        const inBin=t=>Number.isFinite(t)&&t>=300*j&&t<300*(j+1);
        const ds=events.filter(e=>inBin(e.arrival)&&Number.isFinite(e.ent)&&e.ent<=e.arrival)
          .map(e=>e.arrival-e.ent-60/spec.speed);
        const inclusive={count:events.filter(e=>inBin(e.entry)).length,delay:ds.length?sum(ds)/ds.length:null,n:ds.length};
        return {observed:target(r),inclusive,completed:r.n,stopCrossings:r.stop};
      });
    }
  }
  palmMap(rec,'test');
  return rec;
}
function run(rec,physics,detail=false){
  const input=replayInputs(fixed.geometry,rec);
  const sim=engine.simulate(input,{},'replay',{physics,fiveMinute:true,cellDensity:detail});
  assert.ok(sim.audit.massResidual<1e-6);
  const rows=scoreRows(rec,input,sim);
  for(const r of rows){
    if(r.id===palm&&r.direction==='Westbound'&&rec.gate.mapped===null){
      for(const k of ['countReasons','delayReasons'])r[k].push('upstream tracks clipped by original Palm filter');
    }
  }
  return {physics,rows,audit:sim.audit,density:sim.cellDensity};
}
function compare(before,after,ref='observed'){
  assert.equal(before.rows.length,after.rows.length);
  function score(metric,direction){
    const a=[],b=[];let missing=0,lost=0,recovered=0;
    before.rows.forEach((r,i)=>{
      const c=after.rows[i];
      assert.ok(r.start===c.start&&r.id===c.id&&r.direction===c.direction);
      if(direction&&r.direction!==direction||r[metric+'Reasons'].length||metric==='count'&&r.boundary)return;
      const y=r[ref][metric],x=r.model[metric],z=c.model[metric];
      if(!Number.isFinite(y))return;
      if(!Number.isFinite(x)){missing++;if(Number.isFinite(z))recovered++;return;}
      a.push(Math.abs(x-y));
      if(!Number.isFinite(z)){lost++;return;}
      b.push(Math.abs(z-y));
    });
    const base=a.length?sum(a)/a.length:null, candidate=b.length&&!lost?sum(b)/b.length:null;
    return {base,candidate,n:a.length,missing,lost,recovered,
      pass:base!==null&&candidate!==null&&(metric==='count'?candidate<=base: candidate<base)};
  }
  const delay=score('delay'),eb=score('count',dirs[0]),wb=score('count',dirs[1]);
  return {delay,eb,wb,delayEB:score('delay',dirs[0]),delayWB:score('delay',dirs[1]),
    pass:delay.pass&&eb.pass&&wb.pass,conclusive:[delay,eb,wb].every(v=>v.n>0)};
}
function pair(rec,base,trial){
  const scores=compare(base,trial);
  const rows=base.rows.map((r,i)=>({...r,baseline:r.model,model:trial.rows[i].model,differences:undefined}));
  return {start:rec.start,end:rec.end,gate:rec.gate,rows,scores,sensitivity:compare(base,trial,'inclusive'),
    density:[base.density,trial.density],audit:[base.audit,trial.audit]};
}
function compact(physics,scores){
  return {physics,scores};
}
function fingerprint(){
  return hash([__filename,require.resolve('../dashboard/static/florida-simulation-engine.js'),
    require.resolve('./calibrate_florida_ctm.cjs'),require.resolve('./palm_gate_measurements.cjs'),
    require.resolve('./florida_hour_kpis.cjs')].map(f=>fs.readFileSync(f,'utf8')).concat([fixed]));
}
function develop(){
  assert.ok(!fs.existsSync(path.join(folder,'final-selection.json')),'Selection already frozen');
  const {train,valid}=development();
  const baseTrain=run(train,fixed.physics,true),baseValid=run(valid,fixed.physics,true);
  const boston=read(root,'dashboard/static/florida-simulation-boston-gap.local.json');
  assert.deepEqual(baseValid.density,boston.density.after);
  assert.deepEqual(baseTrain.rows.map(r=>r.model),read(old,'validation-report.json').train.rows.map(r=>r.model));
  console.log('Reproduced baseline on both dates. Palm',train.gate,valid.gate);
  console.log('Validation baseline',compare(baseValid,baseValid));
  const grid=[],shortlist=[];
  // Fit on November only. The first global screen retained only the original CTM.
  // Also allow eastbound discharge to change while preserving westbound physics.
  // Forward the best count-safe fit and best delay fit per family to validation.
  for(const eastOnly of [false,true])
  for(const laneRelease of [0,.25,.5,.75,1])for(const startupSeconds of [0,1,2]){
    const family=[];
    for(const arterialCapacityVph of [1700,1850,2000,2150,2300]){
      const physics={arterialCapacityVph,laneRelease,startupSeconds,
        ...(eastOnly?{eastOnly,referenceCapacityVph:fixed.physics.arterialCapacityVph}:{})};
      const scores=compare(baseTrain,run(train,physics));
      const row=compact(physics,scores);
      grid.push(row);
      if(scores.conclusive&&!scores.delay.lost&&scores.delay.pass)family.push(row);
    }
    family.sort((a,b)=>a.scores.delay.candidate-b.scores.delay.candidate);
    const guarded=family.find(r=>r.scores.eb.pass&&r.scores.wb.pass);
    if(family.length)shortlist.push(family[0]);
    if(guarded&&guarded!==family[0])shortlist.push(guarded);
  }
  // Compare the FDOT link widths with the same calibrated families. The aperture
  // and the last 60 m of turn pockets stay identical. No test data are read.
  const pool=[...shortlist.map(r=>r.physics),fixed.physics];
  for(const p of pool){
    const physics={...p,inventoryLinks:true};
    const scores=compare(baseTrain,run(train,physics));
    const item=compact(physics,scores);
    grid.push(item);
    if(scores.conclusive&&!scores.delay.lost&&scores.delay.pass)shortlist.push(item);
  }
  const validation=shortlist.map(({physics})=>compact(physics,compare(baseValid,run(valid,physics))));
  const accepted=validation.filter(row=>row.scores.pass).sort((a,b)=>a.scores.delay.candidate-b.scores.delay.candidate);
  const choice=accepted[0]?.physics??fixed.physics;
  const result={version:3,implementation:fingerprint(),trainHash:hash(train),validHash:hash(valid),
    base:fixed.physics,choice,advanced:!!accepted.length,grid,validation};
  for(const [label,rec,base] of [['train',train,baseTrain],['valid',valid,baseValid]])
    save(label+'-result.json',pair(rec,base,run(rec,choice,true)));
  const illustrative=validation.filter(r=>r.scores.delay.candidate!==null)
    .sort((a,b)=>a.scores.delay.candidate-b.scores.delay.candidate)[0];
  if(!accepted.length && illustrative){
    result.rejected=illustrative.physics;
    save('rejected-valid.json',pair(valid,baseValid,run(valid,illustrative.physics,true)));
  }
  save('selection.json',result);
  console.log('Fitted',grid.length,'candidates, validated',validation.length,'passed',accepted.length,choice);
  console.log('Validation',accepted[0]?.scores);
}
function test(){
  const selection=read(folder,'final-selection.json');
  assert.equal(fingerprint(),selection.implementation,'Locked model or scoring code changed');
  assert.ok(!fs.existsSync(path.join(folder,'final-test-result.json')),'Already tested');
  const rec=buildTest();
  assert.ok(rec.start>read(folder,'final-valid-result.json').end);
  save('test-input.json',rec);
  const b=run(rec,selection.base,true),a=selection.advanced?run(rec,selection.choice,true):b;
  const result=pair(rec,b,a);
  save('test-result.json',result);
  console.log('Retrospective comparison',result.scores,'Palm filter',rec.gate);
}
if(require.main===module){
  if(process.argv[2]==='develop')develop();
  else if(process.argv[2]==='test')test();
  else throw Error('Choose develop or test');
}
module.exports={compare,run,development,buildTest};
