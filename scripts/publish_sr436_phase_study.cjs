/* Build a local, read-only dashboard supplement. No raw polls or vehicle IDs. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {decision,compare}=require('./sr436_phase_replay.cjs');
const {checkLock,changes}=require('./sr436_phase_compare.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const root=path.join(__dirname,'..'),data=path.join(root,'data/mgctm');
const dir=path.join(data,'phase-study-20261214');
const read=p=>JSON.parse(fs.readFileSync(p));
const definitions={count:'veh/5 min',delay:'s/veh',queue:'m'};
const time=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3,hourCycle:'h23'});
function csv(periods){
  const lines=[['start_America_New_York','epoch_seconds','bin','site','direction','metric','unit','observed','retained','trial',
    'retained_minus_observed','trial_minus_observed','paired','exclusions','phase','assumed_assignment','baseline_known_s',
    'recovered_s','recovered_green_s','unknown_s','observed_coverage_s','completed_tracks','stop_crossings','boundary_demand',
    'upstream_storage_before_pct','upstream_storage_after_pct']];
  for(const d of Object.values(periods))for(const r of d.rows)for(const [k,unit] of Object.entries(definitions)){
    const x=r.errors[k],reasons=[...new Set([...x.beforeReasons,...x.afterReasons])];
    const paired=Number.isFinite(x.before)&&Number.isFinite(x.after);
    assert.equal(paired,!reasons.length);
    lines.push([time.format(new Date(r.start*1000)),r.start,r.bin,r.site,r.direction,k,unit,r.observed[k],
      r.before[k],r.after[k],x.before,x.after,paired,reasons.join(' | '),r.phase,r.assumed,
      r.known,r.added,r.addedGreen,r.remaining,r.observed.coveredSeconds,r.completed,r.exits,r.boundary,r.before.linkPct,r.after.linkPct]);
  }
  return lines.map(line=>line.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
function period(day,geometry,count){
  const run=read(path.join(dir,day+'-retained.json')),s=read(path.join(dir,day+'-signals.json'));
  assert.equal(run.day,day);assert.equal(s.day,day);
  assert.equal(s.recordHash,run.recordHash);assert.equal(run.start,s.start);
  assert.equal(run.end-run.start,3600);
  const {start,end,summary,rows,clocks}=run;
  assert.deepEqual(decision(rows),summary);
  const keys=new Set();
  for(const r of rows){
    assert.equal(r.site,geometry[r.i].name);assert.equal(r.start,start+300*(r.bin-1));
    assert.ok(['eastbound','westbound'].includes(r.direction));
    const clock=clocks[r.i][r.bin-1][r.phase-1];
    assert.equal(clock.known+clock.added+clock.unknown,300);
    assert.deepEqual([clock.known,clock.added,clock.green,clock.unknown],[r.known,r.added,r.addedGreen,r.remaining]);
    keys.add([r.i,r.direction,r.bin].join('|'));
    for(const [k,err] of Object.entries(r.errors))for(const arm of ['before','after']){
      if(err[arm]!==null)assert.equal(err[arm],r[arm][k]-r.observed[k]);
    }
  }
  assert.equal(keys.size,168);assert.equal(rows.length,168);
  const evidence=s.sites.map((site,i)=>{
    assert.equal(site.name,geometry[i].name);
    assert.deepEqual(changes(run.originalSignals[i],site.replay),clocks[i]);
    return {observed:site.observed,prior:run.originalSignals[i],trial:site.replay};
  });
  const density={};
  for(const arm of ['before','after']){
    const result=run[arm];
    assert.ok(Math.abs(result.audit.massResidual)<1e-6);
    density[arm]=result.density;
    assert.equal(result.density.length,12);
    for(const band of result.density)assert.ok(band.length===count&&band.every(v=>Number.isFinite(v)&&v>=-1e-6));
  }
  const byDirection={};
  for(const d of ['eastbound','westbound'])byDirection[d]=compare(rows.filter(r=>r.direction===d),'delay');
  return {start,end,summary,rows,evidence,density,byDirection};
}
function build(){
  checkLock();
  const {geometry,physics}=read(path.join(data,'validation-20261124-20261208T200100/frozen-model.json'));
  for(const site of geometry)for(const arm of Object.values(site.approaches))arm.rate=Array(12).fill(0);
  const count=network({sites:geometry},physics).cells.length;
  const periods={};
  for(const day of ['nov','dec8'])periods[day]=period(day,geometry,count);
  return {version:1,geometry,physics,periods,csv:csv(periods)};
}
if(require.main===module){
  const result=build(),file=path.join(root,'dashboard/static/florida-simulation-phase-study.local.json');
  const tmp=file+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify(result),{flag:'wx',mode:0o600});
  fs.renameSync(tmp,file);
  console.log('Exported',result.csv.trim().split('\n').length-1,'local metric rows');
}
module.exports={build,csv};
