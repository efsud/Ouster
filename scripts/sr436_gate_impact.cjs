/* Exploratory gate audit. Reuse saved forecasts and change only boundary flows.
 * No fit, selection, parameter search or update of the prior test. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {simulate}=require('../dashboard/static/florida-simulation-engine.js');
const {replayInputs,phaseCoverage}=require('./calibrate_florida_ctm.cjs');
const {modes,summarize,values}=require('../dashboard/static/florida-gate-metrics.js');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'data/mgctm/gates-20261214');
const old=path.join(root,'data/mgctm/accuracy-20261213'),source=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const load=(d,name)=>JSON.parse(fs.readFileSync(path.join(d,name+'.json')));
const arms={W:'eastbound',E:'westbound'};
const sum=a=>a.reduce((x,y)=>x+y,0);
const digest=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function frozen(){
  const files=['final-selection','final-test-input','final-test-result'].map(f=>digest(path.join(old,f+'.json')));
  assert.deepEqual(files,['c51c827b7eb10234ac379f754ae7709994de3d19ac049a75839b65c3afbb3a07',
    'a8651131f77e41252356589bb896e12be325b0e678a0f648c14553389a3bb811','c8f1f18cfab79aec7e88cf860e975776f03f03f478ff1fec2faad6b1e84710ee']);
  return files;
}
function readSite(date,i){
  const key=date+'-'+i,s=load(dir,key),full=load(dir,key+'-full'),pairs=load(dir,key+'-pairs');
  for(const a of [full,pairs]){
    assert.equal(s.id,a.id);assert.equal(s.start,a.start);assert.equal(s.raw,a.raw);
  }
  assert.equal(full.interval,0);
  for(const d of Object.values(arms)){
    const r=s.directions[d];
    r.full=full.directions[d].wide;
    r.pairs=pairs.directions[d];
    for(const k of ['legacy','road']){
      assert.equal(r[k].rows.length,12);
      const precise=r[k].entry.total, rounded=sum(r[k].rows.map(v=>v.count));
      r[k].roundingDelta=rounded-precise;
    }
  }
  s.fullProcessed=full.processed;
  return s;
}
// Diagnostic thresholds only. Both dates must show recurring through traffic
// outside the old strip, within the mapped road, supported by direct frame pairs.
function evidence(a,gate){
  const w=a.wide[gate],p=a.pairs[gate==='entry'?70:10];
  return w.through>=50 && w.clippedOnRoad/w.through>=.02 &&
    w.clippedBins.filter(n=>n>0).length>=6 && p.road>0 && p.outsideOnRoad/p.road>=.02;
}
function compareMasks(nov,dec){
  for(const [i,s] of nov.entries()){
    assert.equal(s.id,dec[i].id);
    for(const d of Object.values(arms)){
      const fields=[s.directions[d],dec[i].directions[d]];
      const entry=fields.every(a=>evidence(a,'entry')),stop=fields.every(a=>evidence(a,'stop'));
      const mixed=!entry&&fields.every(a=>a.pairs[70].outsideOnRoad>=.02*a.pairs[70].road && a.pairs[70].road>=50);
      for(const a of fields)a.flags={entry,stop,mixed};
    }
  }
}
function ref(r,j,aligned){
  const obs=r.legacy.rows[j],road=r.road.rows[j];
  const volume=aligned&&r.flags.entry?road:obs;
  const delay=aligned&&(r.flags.entry||r.flags.stop)?road:obs;
  return {count:volume.count,delay:delay.delay,n:delay.n,stop:delay.stop,covered:obs.covered,
    countGate:{n:volume.n,stop:volume.stop}};
}
function scenario(net,physics,changes){
  const fresh=structuredClone(net);
  for(const [key,counts] of Object.entries(changes)){
    assert.ok(['0W','6E'].includes(key));
    assert.ok(counts.length===12&&counts.every(x=>Number.isInteger(x)&&x>0));
    fresh.sites[+key[0]].approaches[key[1]].rate=counts.map(v=>v/300);
  }
  const sim=simulate(fresh,{},'replay',{physics,fiveMinute:true,cellDensity:true});
  assert.ok(Math.abs(sim.audit.massResidual)<1e-6);
  return sim;
}
function build(date,sites,fixed){
  const prev=load(old,date==='nov'?'final-train-result':'final-test-result');
  const rec=date==='nov'?load(source,'nov24-ctm'):load(old,'final-test-input');
  const input=replayInputs(fixed.geometry,rec);
  assert.equal(rec.start,prev.start);
  assert.equal(rec.clock,'receipt_debursted');
  assert.equal(rec.end-rec.start,3600);
  const b=sites[6].directions.westbound,c=sites[0].directions.eastbound;
  assert.ok(b.flags.entry&&c.flags.mixed);
  const changed={'6E':b.road.rows.map(r=>r.count)};
  const addCranes={...changed,'0W':c.road.rows.map(r=>r.count)};
  for(const a of [b,c])assert.ok(a.road.rows.every(r=>r.covered>=240));
  const boston=scenario(input,fixed.physics,changed),both=scenario(input,fixed.physics,addCranes);
  const rows=[];
  for(const [i,s] of sites.entries()){
    assert.equal(s.id,fixed.geometry[i].id);
    assert.equal(s.start,rec.start);
    for(const [arm,direction] of Object.entries(arms)){
      const key=i+arm,r=s.directions[direction];
      const known=phaseCoverage(input.sites[i].replay,input.sites[i].approaches[arm].phases[0]);
      const prior=prev.rows.filter(x=>x.id===s.id&&x.direction.toLowerCase()===direction);
      assert.equal(prior.length,12);
      for(const [j,x] of prior.entries()){
        const original=ref(r,j,false),revised=ref(r,j,true);
        assert.equal(x.start,rec.start+300*j);assert.equal(x.knownSeconds,known[j]);
        if(key!=='5E'){
          assert.equal(x.observed.count,original.count);assert.equal(x.observed.n,original.n);
          assert.ok(Math.abs((x.observed.delay??0)-(original.delay??0))<1e-6);
        }
        if(x.boundary)assert.equal(input.sites[i].approaches[arm].rate[j],original.count/300);
        rows.push({i,direction,bin:j+1,start:x.start,boundary:x.boundary,known:x.knownSeconds,
          assumed:x.assumed,original,revised,prior:x.observed,baseline:x.model,
          boston:boston.fiveMinute[key][j],both:both.fiveMinute[key][j]});
      }
    }
  }
  return {start:rec.start,end:rec.end,sites,rows,
    audit:{baseline:prev.audit[0],boston:boston.audit,both:both.audit},
    density:{baseline:prev.density[0],boston:boston.cellDensity,both:both.cellDensity}};
}
function csv(report){
  const lines=[['archive','start_utc','start_ny','intersection','direction','bin','mode','metric','unit','original_reference','road_probe','revised_reference',
    'prior_study_reference','model_before','model_after','reference_before','reference_after','signed_error_before','signed_error_after',
    'change_absolute_error_paired','exclusion_before','exclusion_after','original_complete_trips','revised_complete_trips',
    'known_phase_seconds','frame_seconds','supplied_boundary','phase_assignment_assumed','entry_strip_changed','delay_strip_changed']];
  for(const [date,p] of Object.entries(report.periods))for(const r of p.rows){
    const a=p.sites[r.i].directions[r.direction],time=new Date(r.start*1000);
    for(const mode of Object.keys(modes))for(const metric of ['count','delay']){
      const v=values(r,metric,mode);
      lines.push([date,time.toISOString(),time.toLocaleString('en-CA',{timeZone:'America/New_York',hourCycle:'h23'}),
        report.geometry[r.i].name,r.direction,r.bin,mode,metric,metric==='count'?'vehicles per 5 min':'s per vehicle',
        r.original[metric],a.road.rows[r.bin-1][metric],r.revised[metric],r.prior[metric],v.x,v.y,v.a,v.b,v.oldError,v.newError,v.delta,
        v.before.join(' / '),v.after.join(' / '),r.original.n,r.revised.n,r.known,r.original.covered,r.boundary,r.assumed,a.flags.entry,a.flags.stop||a.flags.entry]);
    }
  }
  return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
}
function publish(){
  const before=frozen(),fixed=load(source,'frozen-model');
  assert.deepEqual(fixed.physics,load(old,'final-selection').base);
  const readDate=d=>fixed.geometry.map((s,i)=>readSite(d,i));
  const nov=readDate('nov'),dec=readDate('dec');
  compareMasks(nov,dec);
  const periods={nov:build('nov',nov,fixed),dec:build('dec',dec,fixed)};
  const geometry=structuredClone(fixed.geometry);
  for(const s of geometry)for(const a of Object.values(s.approaches))a.rate=Array(12).fill(0);
  const report={version:1,geometry,physics:fixed.physics,periods};
  for(const [date,p] of Object.entries(periods)){
    console.log(date,'gate decisions',p.sites.map(s=>Object.values(s.directions).map(a=>
      a.flags.entry?'entry':a.flags.stop?'stop':a.flags.mixed?'mixed':'keep').join('/')));
    for(const key of Object.keys(modes)){
      const line=(k,d)=>summarize(p.rows.filter(r=>!d||r.direction===d),k,key);
      console.log(date,key,JSON.stringify([line('count','eastbound'),line('count','westbound'),line('delay'),line('delay','westbound')]));
    }
  }
  assert.deepEqual(frozen(),before);
  writeReport(report);
}
function writeReport(report){
  report.csv=csv(report);
  const target=path.join(root,'dashboard/static/florida-simulation-gate-audit.local.json');
  for(const [name,contents] of [[path.join(dir,'gate-comparison.csv'),report.csv],[target,JSON.stringify(report)]]){
    const tmp=name+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,contents,{flag:'wx',mode:0o600});
    fs.renameSync(tmp,name);
  }
}
if(require.main===module){
  if(process.argv.includes('--export-only')){
    frozen();
    const report=load(path.join(root,'dashboard/static'),'florida-simulation-gate-audit.local');
    assert.equal(report.version,1);
    writeReport(report);
  }else publish();
}
module.exports={compareMasks,ref,scenario,csv,frozen,evidence};
