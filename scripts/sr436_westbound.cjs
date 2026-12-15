/* Independent SR-436 replay. No changes to the archived engines, clocks, scores or gates. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {simulate}=require('../dashboard/static/florida-simulation-engine.js');
const {reasons}=require('../dashboard/static/florida-gate-metrics.js');
const {modes,values,decision}=require('../dashboard/static/florida-westbound-metrics.js');
const {replayInputs,phaseCoverage}=require('./calibrate_florida_ctm.cjs');
const {revisedInput}=require('./sr436_phase_replay.cjs');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {near,replayBoston}=require('./sr436_phase_flow.cjs');

const root=path.resolve(__dirname,'..'),web=path.join(root,'dashboard/static');
const data=path.join(root,'data/mgctm'),study=path.join(data,'westbound-replay');
const source=path.join(data,'validation-20261124-20261208T200100'),phase=path.join(data,'phase-study-20261214');
const read=(folder,key)=>JSON.parse(fs.readFileSync(path.join(folder,key+'.json')));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const widths=[1,5,15,30,60,100,150];
const shares=[1,.75,.5,.25];
const key=r=>r.i+(r.direction==='westbound'?'E':'W');
const sum=a=>a.reduce((x,y)=>x+y,0);

function group(counts,width,share=1){
  assert.ok(Number.isFinite(share)&&share>=0&&share<=1);
  assert.ok(Number.isInteger(width)&&width>=1&&300%width===0);
  assert.ok(counts.length===3600&&counts.every(n=>Number.isInteger(n)&&n>=0));
  const out=[];
  for(let t=0;t<3600;t+=width)out.push(...Array(width).fill(sum(counts.slice(t,t+width))/width));
  if(share===1)return out;
  const uniform=group(counts,300);
  return out.map((v,t)=>share*v+(1-share)*uniform[t]);
}
function samePredictions(a,b){
  assert.equal(a.length,12);assert.equal(b.length,12);
  for(let j=0;j<12;j++)for(const k of ['count','trips','delaySeconds','delay'])near(a[j][k],b[j][k],k);
}
function scenario(day,period){
  const nov=day==='nov';
  const rec=nov?read(source,'nov24-ctm'):read(path.join(data,'accuracy-20261213'),'final-test-input');
  const inputs=read(study,day+'-arrivals');
  const signals=nov?read(phase,'nov-signals'):inputs.signals;
  const fixed=read(source,'frozen-model'),physics=fixed.physics;
  assert.equal(rec.clock,'receipt_debursted');
  for(const x of [period,signals,inputs])assert.equal(x.start,rec.start);
  assert.equal(period.end-period.start,3600);assert.equal(period.rows.length,168);
  const original=replayInputs(fixed.geometry,rec),net=revisedInput(original,signals);
  const updated=structuredClone(net);
  const boundary=period.rows.filter(r=>key(r)==='6E');
  assert.equal(boundary.length,12);
  updated.sites[6].approaches.E.rate=boundary.map((r,j)=>{
    const count=sum(inputs.counts.slice(j*300,j*300+300));
    assert.equal(r.bin,j+1);assert.ok(r.boundary&&r.revised.covered>=240);
    assert.equal(count,r.revised.count);assert.ok(count>0);
    near(net.sites[6].approaches.E.rate[j]*300,r.original.count,'Archived Boston rate');
    return count/300;
  });
  const run=input=>simulate(input,{},'replay',{physics,fiveMinute:true,cellDensity:true});
  const baseline=run(net),flat=run(updated);
  // The independent solver must reproduce both the original engine and all
  // five-minute densities under identical, constant-within-bin demand.
  const constant=replayBoston(updated,physics,group(inputs.counts,300));
  for(const arm of Object.keys(flat.fiveMinute))samePredictions(flat.fiveMinute[arm],constant.fiveMinute[arm]);
  for(const [j,band] of constant.cellDensity.entries()){
    assert.equal(band.length,217);
    band.forEach((v,i)=>near(v,flat.cellDensity[j][i],'Density'));
  }
  const prior=nov?read(phase,'nov-retained').rows:null;
  const rows=period.rows.map(r=>{
    const j=r.bin-1,arm=key(r),s=original.sites[r.i];
    assert.equal(s.id,period.sites[r.i].id);
    assert.equal(r.start,rec.start+j*300);
    assert.equal(phaseCoverage(s.replay,s.approaches[arm[1]].phases[0])[j],r.known);
    const phaseModel=baseline.fiveMinute[arm][j];
    if(prior){
      const row=prior.find(x=>x.i===r.i&&x.direction===r.direction&&x.bin===r.bin);
      for(const k of ['count','delay'])near(phaseModel[k],row.after[k],'Archived recovery');
    }
    const exclusions={};
    for(const metric of ['count','delay']){
      // Model availability checked per arm separately. All observation tests are shared.
      exclusions[metric]=reasons({...r,finite:{[metric]:0}},metric,'revised','finite');
    }
    return {i:r.i,bin:r.bin,direction:r.direction,start:r.start,known:r.known,assumed:r.assumed,
      boundary:r.boundary,ref:r.revised,reasons:exclusions,original:r.baseline,phase:phaseModel,flat:flat.fiveMinute[arm][j]};
  });
  assert.equal(new Set(rows.map(r=>key(r)+'/'+r.bin)).size,168);
  return (width,share=1)=>{
    const timed=replayBoston(updated,physics,group(inputs.counts,width,share));
    near(timed.audit.entered,flat.audit.entered,'Network arrivals');
    near(timed.audit.initial,flat.audit.initial,'Warm-up stock');
    const audit={phase:baseline.audit,flat:flat.audit,timed:timed.audit};
    for(const a of Object.values(audit)){assert.equal(a.cells,217);near(a.massResidual,0,'Mass balance');}
    const out=rows.map(r=>({...r,timed:timed.fiveMinute[key(r)][r.bin-1]}));
    const scores=Object.fromEntries(Object.keys(modes).map(mode=>[mode,decision(out,mode)]));
    return {start:period.start,rows:out,scores,audit,
      density:{phase:baseline.cellDensity,flat:flat.cellDensity,original:period.density.baseline,timed:timed.cellDensity},
      demand:{before:sum(boundary.map(r=>r.original.count)),after:sum(inputs.counts)},
      recovered:signals.sites.map(s=>sum(s.bins.map(b=>b.addedGreen+b.addedRed+b.addedYellow)))};
  };
}

function select(trials){
  // Protect both the phase-only and the previously available flat road-input replay.
  const eligible=trials.filter(t=>t.scores.full.passes&&t.scores.timing.passes);
  return eligible.sort((a,b)=>a.scores.full.west.after-b.scores.full.west.after||
    a.scores.full.delay.after-b.scores.full.delay.after||a.width-b.width)[0]??null;
}
function fingerprint(){
  const files=[__filename,path.join(__dirname,'sr436_phase_flow.cjs'),path.join(__dirname,'sr436_boston_arrivals.py'),
    ...['florida-gate-metrics.js','florida-westbound-metrics.js','florida-simulation-gate-audit.local.json'].map(f=>path.join(web,f)),
    path.join(study,'nov-arrivals.json')];
  return Object.fromEntries(files.map(f=>[path.basename(f),digest(fs.readFileSync(f))]));
}
function train(gate){
  const run=scenario('nov',gate.periods.nov);
  const trials=widths.flatMap(width=>shares.map(share=>({width,share,scores:run(width,share).scores})));
  const winner=select(trials);
  return {trials,width:winner?.width??null,share:winner?.share??null,files:fingerprint()};
}

function print(t){
  const show=s=>[s.west,s.east,s.delay].map(v=>[v.n,v.before?.toFixed(4),v.after?.toFixed(4),v.lost].join('/')).join(' ');
  console.log(t.width,t.share,show(t.scores.timing),t.scores.full.passes,t.scores.timing.passes);
}
function lock(gate){
  const fit=train(gate);
  fit.trials.forEach(print);
  if(!fit.width)throw Error('No November timing candidate meets both comparisons');
  const file=path.join(study,'selection.json');
  if(fs.existsSync(file))assert.deepEqual(read(study,'selection'),fit,'Prior selection differs');
  else fs.writeFileSync(file,JSON.stringify(fit),{flag:'wx',mode:0o600});
  console.log('Locked width and share',fit.width,fit.share);
}
function evaluate(gates){
  const fit=read(study,'selection');
  assert.deepEqual(fit.files,fingerprint(),'Selection inputs changed');
  const chosen=select(fit.trials);
  assert.ok(chosen&&chosen.width===fit.width&&chosen.share===fit.share);
  const periods={};
  for(const day of ['nov','dec']){
    const p=scenario(day,gates.periods[day])(fit.width,fit.share);
    if(day==='nov')assert.deepEqual(p.scores,chosen.scores);
    periods[day]=p;
    console.log(day,JSON.stringify(p.scores),p.recovered);
  }
  const all=Object.values(periods);
  const recommended=all.every(p=>p.scores.full.passes&&p.scores.timing.passes)?'timed':
    all.every(p=>p.scores.gate.passes)?'flat':'phase';
  return {version:1,geometry:gates.geometry,physics:gates.physics,periods,recommended,
    selection:{width:fit.width,share:fit.share,tried:fit.trials.length,
      qualified:fit.trials.filter(t=>t.scores.full.passes&&t.scores.timing.passes).length}};
}
function csv(report){
  const lines=[['date','start_utc','start_America_New_York','site','direction','bin','comparison','metric',
    'observed','model_before','model_after','signed_before','signed_after','change_absolute_error','exclusions',
    'boundary','known_seconds','covered_seconds','assumed_phase','intact_trips','downstream_crossings']];
  for(const [date,p] of Object.entries(report.periods))for(const r of p.rows){
    const when=new Date(r.start*1000);
    for(const [mode,pair] of Object.entries(modes))for(const k of ['count','delay']){
      const v=values(r,k,mode);
      lines.push([date,when.toISOString(),when.toLocaleString('en-CA',{timeZone:'America/New_York',hourCycle:'h23'}),
        report.geometry[r.i].name,r.direction,r.bin,pair.join(' to '),k,v.obs,v.x,v.y,v.old,v.next,v.change,v.why.join(' / '),
        r.boundary,r.known,r.ref.covered,r.assumed,r.ref.n,r.ref.stop]);
    }
  }
  return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
function publish(report){
  const file=path.join(web,'florida-simulation-westbound.local.json');
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify({...report,csv:csv(report)}),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,file);
  console.log('Best supported retrospective comparison',report.recommended);
}
if(require.main===module){
  checkLock();
  const gates=read(web,'florida-simulation-gate-audit.local');
  if(process.argv[2]==='train')lock(gates);
  else if(process.argv[2]==='compare')publish(evaluate(gates));
  else throw Error('Choose train or compare');
}
module.exports={group,scenario,select,train,csv};
