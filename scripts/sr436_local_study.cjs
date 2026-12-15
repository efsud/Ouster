'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {solve,speed}=require('./sr436_local_solver.cjs');
const {group}=require('./sr436_westbound.cjs');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const {revisedInput}=require('./sr436_phase_replay.cjs');
const {near}=require('./sr436_phase_flow.cjs');
const {reasons}=require('../dashboard/static/florida-gate-metrics.js');
const {summary,tolerance}=require('../dashboard/static/florida-westbound-metrics.js');
const root=path.join(__dirname,'..'),data=path.join(root,'data/mgctm'),web=path.join(root,'dashboard/static');
const dest=path.join(data,'local-approaches'),old=path.join(data,'westbound-replay');
const archive=path.join(data,'validation-20261124-20261208T200100');
const load=(dir,file)=>JSON.parse(fs.readFileSync(path.join(dir,file+'.json')));
const base=fs.existsSync(path.join(web,'florida-simulation-westbound.local.json'))?
  load(web,'florida-simulation-westbound.local'):null;
const total=a=>a.reduce((x,y)=>x+y,0);
const key=r=>r.i+(r.direction==='westbound'?'E':'W');
const plaza=r=>key(r)==='4E';
function score(rows){
  const subset=(k,filter)=>summary(rows.filter(filter),k,'full');
  const s={west:subset('count',r=>r.direction==='westbound'),east:subset('count',r=>r.direction==='eastbound'),
    delay:subset('delay',()=>true),plaza:subset('delay',plaza),plazaCount:subset('count',plaza)};
  s.pass=[s.west,s.east,s.delay,s.plaza].every(v=>v.n&&!v.lost&&v.change<=tolerance)&&s.plaza.change< -tolerance;
  return s;
}
function prepare(day){
  assert.ok(day==='nov'||day==='dec');
  const p=base.periods[day],arr=load(old,day+'-arrivals');
  const evidence={h:load(dest,day+'-1'),p:load(dest,day+'-4')};
  const rec=day==='nov'?load(archive,'nov24-ctm'):load(path.join(data,'accuracy-20261213'),'final-test-input');
  const signals=day==='nov'?load(path.join(data,'phase-study-20261214'),'nov-signals'):arr.signals;
  const net=revisedInput(replayInputs(load(archive,'frozen-model').geometry,rec),signals);
  for(const x of [evidence.h,evidence.p,arr,rec,signals])assert.equal(x.start,p.start);
  assert.equal(base.selection.width,1);assert.equal(base.selection.share,.25);
  const profile=group(arr.counts,1,.25);
  const boston=net.sites[6].approaches.E;
  boston.rate=boston.rate.map((v,j)=>total(arr.counts.slice(300*j,300*j+300))/300);
  assert.equal(net.sites[4].approaches.E.phases[0],2);
  const before=solve(net,profile);
  for(const r of p.rows){
    const j=r.bin-1;
    for(const k of ['count','delay','trips','delaySeconds'])near(before.bins[key(r)][j][k],r.timed[k],'Previous replay');
    if(['1E','4E'].includes(key(r))){
      const source=evidence[r.i===1?'h':'p'].gates[70][j];
      for(const k of ['n','stop','count','delay','covered'])near(source[k],r.ref[k],'Rebuilt reference');
    }
  }
  for(const [j,band] of before.density.entries())band.forEach((v,i)=>near(v,p.density.timed[j][i],'Baseline density'));
  const run=settings=>{
    const after=solve(net,profile,settings);
    near(before.audit.entered,after.audit.entered,'External volume');
    const rows=p.rows.map(r=>({...r,phase:r.timed,timed:after.bins[key(r)][r.bin-1]}));
    return {settings,rows,scores:score(rows),after};
  };
  return {evidence,p,net,profile,before,run};
}
function candidates(plaza){
  const result=[];
  for(const layout of ['base','four','mapped'])for(const capacity of [2300,2000,1700]){
    for(const [scope,cruise] of [['inside',speed],['inside',plaza.speed[50]],['inside',plaza.speed[25]],
                                 ['approach',plaza.speed[50]],['approach',plaza.speed[25]]]){
      if(layout==='base'&&capacity===2300&&cruise===speed)continue;
      result.push({layout,capacity,scope,cruise});
    }
  }
  return result;
}
function train(){
  const set=prepare('nov');
  const trials=candidates(set.evidence.p).map(settings=>{
    const {scores}=set.run(settings);
    console.log(settings.layout,settings.capacity,settings.scope,settings.cruise.toFixed(2),scores.pass?'YES':'no',
      ...['plaza','west','east','delay','plazaCount'].map(k=>scores[k].change?.toFixed(6)));
    return {settings,scores};
  });
  return trials;
}

function previous(set){
  const {p,net,profile,before}=set;
  const oldNet=structuredClone(net);
  const rate=oldNet.sites[6].approaches.E;
  const dates=load(web,'florida-simulation-gate-audit.local').periods;
  const period=Object.values(dates).find(x=>x.start===p.start);
  rate.rate=period.rows.filter(r=>key(r)==='6E').map(r=>r.original.count/300);
  const phase=solve(oldNet,rate.rate.flatMap(v=>Array(300).fill(v)));
  const flat=solve(net,net.sites[6].approaches.E.rate.flatMap(v=>Array(300).fill(v)));
  const results={phase,flat,timed:before};
  for(const [field,run] of Object.entries(results))for(const r of p.rows){
    for(const k of ['count','delay','trips','delaySeconds'])near(run.bins[key(r)][r.bin-1][k],r[field][k],'Historical run');
  }
  return Object.fromEntries(Object.entries(results).map(([k,run])=>[k,run.platoons]));
}
function shortRows(set,g){
  const {p,before,evidence}=set;
  return p.rows.filter(r=>key(r)==='1E').map(r=>{
    const j=r.bin-1,m=evidence.h.gates[g][j],ref={...m,countGate:{n:m.n,stop:m.stop}};
    const model=g===70?r.timed:before.short[g][j];
    const row={...r,ref,model};
    return {i:1,direction:'westbound',bin:r.bin,start:r.start,known:r.known,ref,phase:model,timed:model,
      reasons:Object.fromEntries(['count','delay'].map(k=>[k,reasons(row,k,'ref','model')]))};
  });
}
function median(a){
  assert.ok(a.length&&a.every(Number.isFinite));
  const v=a.slice().sort((x,y)=>x-y),i=Math.floor(v.length/2);
  return (v[i]+v[v.length-1-i])/2;
}
function fitBias(rows){
  const eligible=rows.filter(r=>plaza(r)&&!r.reasons.delay.length&&Number.isFinite(r.timed.delay));
  const fit=rr=>median(rr.map(r=>r.ref.delay-r.timed.delay));
  // Leave out one contiguous quarter-hour at a time, including all its eligible rows.
  const folds=[];
  for(let lo=1;lo<=10;lo+=3){
    const held=r=>r.bin>=lo&&r.bin<lo+3;
    const train=eligible.filter(r=>!held(r)),check=eligible.filter(held),shift=fit(train);
    const err=v=>total(check.map(r=>Math.abs(r.timed.delay+v-r.ref.delay)));
    folds.push({lo,n:check.length,shift,before:err(0),all:err(shift),
      guarded:total(check.map(r=>Math.abs(r.timed.delay+(r.known===300?shift:0)-r.ref.delay)))});
  }
  return {shift:fit(eligible),n:eligible.length,folds};
}
function calibrate(rows,shift,guard=true){
  return rows.map(r=>{
    const before=r.timed;
    const applied=plaza(r)&&Number.isFinite(before.delay)&&(!guard||r.known===300);
    const after={count:before.count,delay:applied?Math.max(0,before.delay+shift):before.delay};
    return {i:r.i,bin:r.bin,direction:r.direction,start:r.start,known:r.known,assumed:r.assumed,
      boundary:r.boundary,ref:r.ref,reasons:r.reasons,phase:{count:before.count,delay:before.delay},timed:after,applied};
  });
}
function diagnosis(set,fit){
  const {p,evidence}=set;
  const rows=calibrate(p.rows,fit.shift),scores=score(rows);
  const groups=previous(set);
  const shorter=Object.fromEntries([70,50,30].map(g=>{
    const rr=shortRows(set,g);
    return [g,{rows:rr,count:summary(rr,'count','full'),delay:summary(rr,'delay','full')}];
  }));
  const assess=field=>summary(p.rows.filter(plaza).map(r=>({...r,timed:r[field]})),'delay','full');
  const byBin=p.rows.filter(plaza).map(r=>{
    const j=r.bin-1,result={};
    for(const field of ['phase','flat','timed']){
      const pred=r[field];
      const split={};
      for(const color of ['green','redYellow','unknown']){
        const z=groups[field][color][j];
        split[color]={trips:z.trips,delaySeconds:z.delaySeconds,contribution:pred.trips?z.delaySeconds/pred.trips:null};
      }
      result[field]={...pred,split};
    }
    const refs=evidence.p.arrivals[j];
    assert.equal(refs.green+refs.redYellow+refs.unknown,r.ref.n);
    return {bin:r.bin,scored:!r.reasons.delay.length,...result,refs};
  });
  return {rows,scores,start:p.start,unrestricted:score(calibrate(p.rows,fit.shift,false)),
    h:{...evidence.h,gates:undefined,shorter},p:{...evidence.p,gates:undefined,arrivals:undefined,byBin,
      gate:assess('flat'),combined:assess('timed')}};
}

function fingerprint(){
  const paths=[__filename,path.join(__dirname,'sr436_local_solver.cjs'),path.join(__dirname,'sr436_local_evidence.py'),
    ...['nov-1','nov-4'].map(x=>path.join(dest,x+'.json')),path.join(web,'florida-simulation-westbound.local.json')];
  return paths.map(f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex'));
}
function lock(){
  const trials=train(),fit=fitBias(base.periods.nov.rows);
  assert.equal(trials.filter(x=>x.scores.pass).length,0,'Review qualifying physical changes before calibration');
  const cv=Object.fromEntries(['before','guarded','all'].map(k=>[k,total(fit.folds.map(f=>f[k]))/fit.n]));
  assert.ok(cv.guarded<cv.before&&cv.guarded<cv.all);
  const selection={version:1,fit,trials,cv,hashes:fingerprint()};
  const target=path.join(dest,'local-selection-v1.json');
  if(fs.existsSync(target))assert.deepEqual(load(dest,'local-selection-v1'),selection);
  else fs.writeFileSync(target,JSON.stringify(selection),{mode:0o600,flag:'wx'});
  console.log('November blocked check',cv);
}
function csv(report){
  const lines=[['recording','start_utc','start_ny','site','direction','entry_m','downstream_m','metric','observed','ctm',
    'estimate','error_ctm','error_estimate','excluded','scope','corrected','trips','downstream','known_signal_s','frame_s']];
  for(const [day,p] of Object.entries(report.periods)){
    const add=(r,g)=>{
      const time=new Date(r.start*1000);
      for(const k of ['count','delay']){
        const a=r.phase[k],b=r.timed[k],ref=r.ref[k],errors=r.reasons[k].slice();
        if(![ref,a,b].every(Number.isFinite))errors.push('missing value');
        lines.push([day,time.toISOString(),time.toLocaleString('en-CA',{timeZone:'America/New_York',hourCycle:'h23'}),
          base.geometry[r.i].name,r.direction,g,10,k,ref,a,b,errors.length?null:a-ref,errors.length?null:b-ref,errors.join(' / '),
          g===70?'original footprint':'short segment only',k==='delay'&&!!r.applied,r.ref.n,r.ref.stop,r.known,r.ref.covered]);
      }
    };
    p.rows.forEach(r=>add(r,70));
    for(const g of [50,30])p.h.shorter[g].rows.forEach(r=>add(r,g));
  }
  return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
function publish(){
  const selected=load(dest,'local-selection-v1');
  assert.deepEqual(selected.hashes,fingerprint());
  const report={version:1,fit:selected.fit,cv:selected.cv,physical:selected.trials.length,periods:{}};
  for(const day of ['nov','dec']){
    const p=diagnosis(prepare(day),report.fit);
    for(const k of ['west','east','delay']){
      const last=base.periods[day].scores.full[k];
      near(p.scores[k].before,last.after,'Same reference');
      assert.equal(last.n,p.scores[k].n);
    }
    assert.ok(p.scores.pass,'Protect counts in both directions and corridor delay');
    report.periods[day]=p;
    console.log(day,p.scores.plaza,p.scores.delay);
  }
  const target=path.join(web,'florida-simulation-local-approaches.local.json');
  const tmp=target+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify({...report,csv:csv(report)}),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,target);
}
if(require.main===module){
  assert.ok(base,'Build the local Westbound CTM comparison first');
  if(process.argv[2]==='train')lock();
  else if(process.argv[2]==='publish')publish();
  else throw Error('Choose train or publish');
}
module.exports={fitBias,calibrate,score,median,shortRows,candidates,csv};
