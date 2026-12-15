/* Run only the two predeclared November physical replays. Each advances to
 * minute 30, then stops until selection has been written to a private file.
 * No December evaluator or fitted delay correction is imported. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const {prepareNovember,paths,load,root}=require('./sr436_plaza_trace.cjs');
const {pairRows,score,choose,validate,disposition}=require('./sr436_discharge_metrics.cjs');
const {files,baseline,verifyRun,verifyNovemberControl,once,hashes,digest,control,folder}=require('./sr436_discharge_baseline.cjs');
const dependencies=[...files,control,'scripts/sr436_discharge_metrics.cjs',
  'scripts/sr436_discharge_study.cjs','dashboard/static/florida-gate-metrics.js'];
const selection=folder+'/nov-plaza-discharge-selection.json';
const result=folder+'/nov-plaza-discharge-results.json';
const signature=x=>digest(JSON.stringify(x));
const fileHash=p=>digest(fs.readFileSync(path.join(root,p)));

function earlyTrial(periods,run,data){
  assert.ok(periods===1||periods===2);
  assert.equal(run.audit.periods,periods);
  const checks=verifyRun(run,data,6);
  const rows=pairRows(data.p.rows,run,1,6);
  return {periods,endBin:6,duration:run.audit.duration,signature:signature(run),
    scores:score(rows),checks};
}
function prefix(run,half){
  assert.deepEqual(run.trace.slice(0,1800),half.trace);
  assert.deepEqual(run.density.slice(0,6),half.density);
  for(const k of Object.keys(half.bins))assert.deepEqual(run.bins[k].slice(0,6),half.bins[k]);
}

function chronological(data,begin,writeSelection){
  const early=[],handles=[];
  for(const periods of [1,2]){
    const handle=begin(data.net,data.profile,periods);
    const half=handle.advance(6);
    early.push(earlyTrial(periods,half,data));
    handles.push({handle,half});
  }
  const planned={early,choice:choose(early)};
  // The writer must persist and read back the identical decision. A failed
  // write or a mismatch stops both simulations before t=1800.
  const locked=writeSelection(structuredClone(planned));
  assert.deepEqual(locked,planned,'Selection was not locked');
  const late=handles.map(({handle,half},i)=>{
    const run=handle.advance(12);
    prefix(run,half);
    const checks=verifyRun(run,data,12);
    const rows=pairRows(data.p.rows,run,1,12);
    return {...validate(locked.early[i],rows),checks,run};
  });
  return {late,decision:disposition(locked.choice,late)};
}

function datasets(){
  const base=baseline();
  const data={...prepareNovember(),recording:load(paths.recording)};
  assert.equal(base.start,data.p.start);
  assert.deepEqual(verifyNovemberControl(base.run,data),base.checks);
  return {base,data};
}
function study(){
  const {data}=datasets(),source=hashes(dependencies);
  const report=once(result,()=>{
    let lockedHash;
    const output=chronological(data,experiment,planned=>{
      assert.deepEqual(source,hashes(dependencies),'Inputs changed before selection');
      const saved=once(selection,()=>({version:1,start:data.p.start,source,planned}));
      assert.equal(saved.version,1);
      assert.equal(saved.start,data.p.start);
      assert.deepEqual(saved.source,source);
      lockedHash=fileHash(selection);
      console.log('First six intervals locked',lockedHash,saved.planned.choice);
      return saved.planned;
    });
    assert.equal(fileHash(selection),lockedHash,'Selection changed during later half');
    assert.deepEqual(source,hashes(dependencies),'Replay dependencies changed');
    return {version:1,start:data.p.start,lockedHash,...output};
  });
  const saved=load(selection);
  assert.equal(report.version,1);
  assert.equal(report.start,data.p.start);
  assert.equal(report.lockedHash,fileHash(selection));
  assert.deepEqual(saved.source,source);
  const {early,choice}=saved.planned;
  assert.deepEqual(choose(early),choice);
  for(const [i,item] of report.late.entries()){
    const {run,checks,...stats}=item;
    assert.equal(run.audit.periods,early[i].periods);
    assert.deepEqual(verifyRun(run,data,12),checks);
    assert.deepEqual(validate(early[i],pairRows(data.p.rows,run,1,12)),stats);
  }
  assert.deepEqual(report.decision,disposition(choice,report.late));
  return {early,choice,...report};
}
if(require.main===module){
  const out=study();
  for(const [i,trial] of out.late.entries()){
    const early=out.early[i];
    console.log(trial.periods,'wave travel times, seconds',early.duration);
    for(const [stage,s] of [['early',early.scores],['later',trial.later],['hour',trial.hour]]){
      console.log(stage,...['west','east','delay','plaza'].map(k=>k+' '+s[k].after?.toFixed(9)+
        ' ('+s[k].change?.toPrecision(5)+', n='+s[k].n+')'),s.fails);
    }
    console.log('Events',trial.checks.events.length,'15-minute omissions passing',
      trial.omissions.filter(r=>r.scores.pass).length,'of',trial.omissions.length);
  }
  console.log(out.choice,out.decision);
}
module.exports={chronological,earlyTrial,study,dependencies,selection,result,fileHash};
