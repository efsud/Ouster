/* Can a different phase ID reproduce an observed clock? November only.
 * No substitutions, controller actions, parameter changes, or CTM runs.
 * Output aggregated clock comparisons and timed stop-cell exposures only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {inputs,expand,auditSite}=require('./sr436_movement_coverage.cjs');
const root=path.resolve(__dirname,'..'),web=path.join(root,'dashboard/static');
const folder=path.join(root,'data/mgctm/ctm-delay-20261215');
const files={nov:inputs.nov,novClock:inputs.novClock,
  movements:path.join(web,'florida-simulation-movements.local.json'),
  control:path.join(folder,'shared-later.json')};
const target=path.join(web,'florida-simulation-joint-phases.local.json');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const states=()=>({G:0,Y:0,R:0});
const zeros=()=>({known:0,different:0,falseGreen:0,missedGreen:0});
function checkPair(s,t){
  assert.ok(typeof s==='string'&&s.length===t.length&&typeof t==='string');
  assert.ok(/^[RYG?]+$/.test(s)&&/^[RYG?]+$/.test(t));
}
function score(row,source,truth){
  assert.ok(source!=='?'&&truth!=='?');
  row.known++;
  row.different+=+(source!==truth);
  row.falseGreen+=+(source==='G'&&truth!=='G');
  row.missedGreen+=+(source!=='G'&&truth==='G');
}
// Prediction depends only on the other channel. Truth is used for scoring.
function half(source,truth){
  checkPair(source,truth);
  const h={...zeros(),source:states(),target:states(),cycles:0,starts:0,changes:0};
  let joint='',prior='?';
  for(let i=0;i<truth.length;i++){
    const s=source[i],t=truth[i];
    if(s==='?'||t==='?'){joint+='?';prior='?';continue;}
    score(h,s,t);
    h.source[s]++;h.target[t]++;joint+=t;
    if(prior!=='?'){
      h.starts+=+(prior==='R'&&t==='G');
      h.changes+=+(prior!==t);
    }
    prior=t;
  }
  // A red second may end one complete sequence and start the next.
  h.cycles=Array.from(joint.matchAll(/(?=RG+Y+R)/g)).length;
  h.agree=h.known-h.different;
  h.status=!h.known?'unsupported':h.different?'different':
    Math.max(...Object.values(h.target))===h.known?'constant':
    h.cycles<2||Object.values(h.target).includes(0)?'short':'same';
  return h;
}
// A common denominator is essential. Do not shift across the split or
// choose the lag with the smallest error.
function controls(source,truth){
  checkPair(source,truth);
  const offsets=[-15,0,15],test=offsets.map(lag=>({lag,...zeros()}));
  for(let i=15;i<truth.length-15;i++){
    if(truth[i]==='?'||offsets.some(l=>source[i+l]==='?'))continue;
    for(const item of test)score(item,source[i+item.lag],truth[i]);
  }
  return test;
}
function gapStats(source,truth){
  checkPair(source,truth);
  const c={bothUnknown:0,onlyTargetUnknown:0,sourceGreen:0,...zeros()};
  for(let i=0;i<truth.length;i++){
    const s=source[i],t=truth[i];
    if(t==='?'){
      if(s==='?')c.bothUnknown++;
      else{c.onlyTargetUnknown++;c.sourceGreen+=+(s==='G');}
    }else if(s!=='?')score(c,s,t);
  }
  return c;
}
function analyze(raw,timed){
  assert.equal(raw.length,3600);assert.equal(timed.length,3600);
  for(const [i,s] of raw.entries()){
    assert.match(s,/^[GYR?]{8}$/);assert.match(timed[i],/^[GYR?]{8}$/);
    for(let m=0;m<8;m++)assert.ok(s[m]==='?'||timed[i][m]===s[m],'Original color changed');
  }
  const series=x=>Array.from({length:8},(_,j)=>x.map(s=>s[j]).join(''));
  const original=series(raw),used=series(timed);
  const pairs=[];
  for(const [t,actual] of original.entries())for(const [s,source] of original.entries()){
    if(s===t)continue;
    const early=half(source.slice(0,1800),actual.slice(0,1800));
    const later=half(source.slice(1800),actual.slice(1800));
    const selected=early.status==='same',confirmed=selected&&later.status==='same';
    // Always keep the control panel descriptive. It cannot admit a failed pair.
    const diagnostic=controls(source.slice(1800),actual.slice(1800));
    const initial=gapStats(source,actual),replay=gapStats(used[s],used[t]);
    assert.equal(initial.known,early.known+later.known);
    assert.equal(initial.different,early.different+later.different);
    const addedDisagreements=replay.different-initial.different;
    assert.ok(addedDisagreements>=0&&replay.known>=initial.known);
    pairs.push({target:t+1,source:s+1,early,later,diagnostic,initial,replay,addedDisagreements,
      selected,confirmed,consistent:confirmed&&addedDisagreements===0});
  }
  // Count each missing target-second once, even with several sources.
  const phases=used.map((clock,j)=>{
    const valid=pairs.filter(p=>p.target===j+1&&p.consistent).map(p=>p.source);
    const item={phase:j+1,originalMissing:0,recovered:0,missing:0,withPeer:0,withGreen:0,conflict:0,valid};
    for(let t=0;t<clock.length;t++){
      if(original[j][t]==='?'){
        item.originalMissing++;
        if(clock[t]!=='?')item.recovered++;
      }
      if(clock[t]!=='?')continue;
      item.missing++;
      const colors=new Set(valid.map(s=>used[s-1][t]).filter(c=>c!=='?'));
      if(colors.size)item.withPeer++;
      if(colors.size>1)item.conflict++;
      if(colors.size===1&&colors.has('G'))item.withGreen++;
    }
    assert.equal(item.originalMissing,item.missing+item.recovered);
    return item;
  });
  return {pairs,phases};
}
function exposure(site,i,run,clock){
  const rows=[];
  for(const arm of 'WENS'){
    const a=site.arms[arm],bins=run.bins[i+arm];
    assert.equal(!!bins,a.active);
    if(!a.active)continue;
    assert.equal(bins.length,12);
    for(const [move,phase] of a.phases.entries()){
      const observed=clock.map(s=>s[phase-1]);
      const windows=bins.map((b,j)=>{
        const v=b.moves[move],part=observed.slice(j*300,j*300+300);
        const result={};
        for(const [key,code] of Object.entries({greenStockS:'G',yellowStockS:'Y',redStockS:'R',unknownStockS:'?'})){
          result[key]=v[key];assert.ok(Number.isFinite(v[key])&&v[key]>=-1e-7);
          if(!part.includes(code))assert.equal(v[key],0);
        }
        assert.ok(v.served>=-1e-7&&v.served<=v.greenStockS+1e-7);
        if(!a.nov[move])assert.equal(v.served,0);
        if(!move){
          assert.equal(b.known,part.filter(c=>c!=='?').length);
          assert.equal(b.green,part.filter(c=>c==='G').length);
        }
        return {...result,served:v.served};
      });
      rows.push({arm,move,phase,positive:a.nov[move]>0,windows});
    }
    for(const [j,b] of bins.entries())assert.ok(Math.abs(sum(b.moves.map(m=>m.served))-b.service)<1e-7);
  }
  return rows;
}
function build(){
  const source={},data={};
  for(const [key,file] of Object.entries(files)){
    const bytes=fs.readFileSync(file);
    source[key]=sha(bytes);data[key]=JSON.parse(bytes);
  }
  const {nov,novClock,movements,control}=data,start=nov.start,run=control.before;
  assert.equal(novClock.recordHash,source.nov);
  assert.equal(source.control,'82bee4f071fc604639a6ccabf5b5dc9548d3c6c7540384cad14f9042f6555327');
  assert.equal(movements.source.nov,source.nov);assert.equal(movements.source.novClock,source.novClock);
  assert.ok(new Date(start*1000).toISOString().startsWith('2026-11-24'));
  assert.equal(nov.clock,'receipt_debursted');
  for(const p of [novClock,movements.periods.nov,control])assert.equal(start,p.start);
  const clocks=novClock.sites.map(s=>expand(s.replay));
  assert.equal(clocks.length,7);assert.equal(movements.sites.length,7);
  const hash=createHash('sha256');
  for(let j=0;j<3600;j++)hash.update(clocks.map(c=>c[j]).join(''));
  assert.equal(run.audit.phaseHash,hash.digest('hex'));
  const sites=movements.sites.map((site,i)=>{
    const original=nov.network.sites[i],timed=novClock.sites[i];
    assert.equal(original.name,site.name);assert.equal(timed.name,site.name);
    const bins=auditSite(original,timed);
    assert.deepEqual(bins,movements.periods.nov.bins[i]);
    const {pairs,phases}=analyze(expand(original.replay),clocks[i]);
    for(const [j,p] of phases.entries()){
      const part=bins.map(b=>b.phases[j]);
      assert.equal(p.recovered,sum(part.map(b=>b.addedG+b.addedY+b.addedR)));
      assert.equal(p.missing,sum(part.map(b=>b.missing)));
    }
    const moves=exposure(site,i,run,clocks[i]);
    return {name:site.name,pairs,phases,moves};
  });
  return {version:1,start,source,sites};
}
function publish(report){
  const content=JSON.stringify(report);
  if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===content,'Existing signal comparison differs');
  else{
    const tmp=target+'.'+process.pid+'.part';
    fs.writeFileSync(tmp,content,{mode:0o600,flag:'wx'});
    try{fs.linkSync(tmp,target);}finally{fs.unlinkSync(tmp);}
  }
}
if(require.main===module){
  const report=build();
  if(process.argv.includes('--publish'))publish(report);
  for(const s of report.sites){
    const n=key=>s.pairs.filter(p=>p[key]).length;
    console.log(s.name,'directed pairs',s.pairs.length,'early',n('selected'),'both halves',n('confirmed'),
      'consistent',n('consistent'),'potential seconds',sum(s.phases.map(p=>p.withPeer)));
  }
}
module.exports={analyze,controls,half,gapStats,build,publish,files,target};
