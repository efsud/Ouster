/* Development-hour diagnostics only. Reuse saved 5 s arrival totals.
 * Measured crossings are never assigned to CTM vehicles or injected as demand. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {prepareNovember,replay,verifyBaseline,paths,key,root}=require('./sr436_plaza_trace.cjs');
const {near}=require('./sr436_phase_flow.cjs');
const {summary}=require('../dashboard/static/florida-westbound-metrics.js');
const output=path.join(root,path.dirname(paths.observations),'nov-plaza-cycles.json');
const sum=(xs,fn=x=>x)=>xs.reduce((v,x,i)=>v+fn(x,i),0);
const ratio=(a,b)=>b>0?a/b:null;
const avg=(xs,fn)=>ratio(sum(xs,fn),xs.length);
const aggregate=(xs,k)=>sum(xs,r=>r[k]);
const totals=['entry','exit','trips','delaySeconds','fromPalm','fromSide','entryLoss','receivingLoss'];

// Include a whole window or none. No interpolation of a recorded bucket
// across an indication change, unknown phase, or edge of the hour.
function cycles(trace,entries,complete,margin=0){
  assert.ok(margin===0||margin===1);
  assert.equal(entries.length*5,trace.length);
  assert.ok(entries.every(n=>Number.isInteger(n)&&n>=0));
  const signal=trace.map(x=>x.phase).join('');
  assert.match(signal,/^[GRY?]+$/);
  assert.equal(signal.length,trace.length);
  const rows=[];
  for(const match of signal.matchAll(/(?<=G)[RY]+(?=G)/g)){
    const onset=match.index,release=onset+match[0].length;
    const first=5*Math.ceil((onset+margin)/5),end=5*Math.floor((release-margin)/5);
    if(end<=first)continue;
    const startBin=1+Math.floor(onset/300),bin=1+Math.floor(release/300);
    const obs=entries.slice(first/5,end/5),run=trace.slice(first,end);
    const observed=sum(obs),modeled=aggregate(run,'entry');
    const observedLead=ratio(sum(obs,(n,i)=>n*(release-first-5*i-2.5)),observed);
    const modelLead=ratio(sum(run,(r,i)=>r.entry*(release-first-i)),modeled);
    const both=observed>0&&modeled>=1;
    const difference=both?observedLead-modelLead:null;
    const green=signal.slice(release).match(/^G+/)[0].length;
    const next=trace.slice(release,release+Math.min(green,5));
    rows.push({onset,release,first,end,bin,startBin,full:bin===startBin&&complete.includes(bin),
      observed,modeled,observedLead,modelLead,both,difference,
      modeledFromPalm:aggregate(run,'fromPalm'),modeledFromSide:aggregate(run,'fromSide'),
      stockAtGreen:next[0].segment,queueAtGreen:next[0].queue,exitFirstFive:green>=5?aggregate(next,'exit'):null,
      entryLoss:aggregate(run,'entryLoss'),receivingLossFirstFive:green>=5?aggregate(next,'receivingLoss'):null});
  }
  return rows;
}

function compare(rows){
  const good=rows.filter(r=>r.both);
  const differences=good.map(r=>r.difference);
  return {windows:rows.length,paired:good.length,missing:rows.filter(r=>!r.both).map(r=>r.onset),
    observed:aggregate(good,'observed'),modeled:aggregate(good,'modeled'),
    observedLead:avg(good,r=>r.observedLead),modelLead:avg(good,r=>r.modelLead),
    difference:avg(good,r=>r.difference),earlier:good.filter(r=>r.difference>2.5).length,
    later:good.filter(r=>r.difference< -2.5).length,
    omitOne:differences.length<2?null:range(differences.map(d=>(sum(differences)-d)/(good.length-1)))};
}
function range(xs){return [Math.min(...xs),Math.max(...xs)];}
function timing(trace,entries,complete,margin){
  const runs=cycles(trace,entries,complete,margin);
  return {margin,runs,all:compare(runs),complete:compare(runs.filter(r=>r.full))};
}
function fiveSeconds(trace,obs){
  return obs.entries.map((observed,index)=>{
    const t=index*5,run=trace.slice(t,t+5);
    return {t,phase:run.map(x=>x.phase).join(''),observed,completed:obs.completions[index],
      ...Object.fromEntries(totals.map(k=>[k,aggregate(run,k)])),
      upstream:run[0].upstream,segment:run[0].segment,meanQueue:avg(run,r=>r.queue)};
  });
}
function warmupCheck(p,run,obs,complete){
  const rows=p.rows.map(r=>({...r,phase:r.timed,timed:run.bins[key(r)][r.bin-1]}));
  const plaza=rows.filter(r=>key(r)==='4E');
  const scores={
    west:summary(rows.filter(r=>r.direction==='westbound'),'count','full'),
    east:summary(rows.filter(r=>r.direction==='eastbound'),'count','full'),
    delay:summary(rows,'delay','full'),plaza:summary(plaza,'delay','full')
  };
  const detail=plaza.map(r=>{
    const samples=run.trace.slice(300*(r.bin-1),300*r.bin);
    const item=Object.fromEntries(totals.map(k=>[k,aggregate(samples,k)]));
    near(item.entry,r.timed.count,'Plaza entry');near(item.trips,r.timed.trips,'Plaza completion');
    near(item.delaySeconds,r.timed.delaySeconds,'Plaza delay');
    assert.equal(samples.filter(x=>x.phase!=='?').length,r.known);
    return {bin:r.bin,known:r.known,scored:!r.reasons.delay.length&&r.phase.delay!==null,
      measured:r.ref.delay,baseline:r.phase.delay,modeled:r.timed.delay,observed:r.ref.count,
      meanQueue:avg(samples,x=>x.queue),...item};
  });
  const cycles=timing(run.trace,obs.entries,complete,0);
  return {audit:run.audit,scores,detail,cycles};
}
function hashes(){
  const inputs=[...Object.values(paths),'scripts/sr436_plaza_cycles.cjs','scripts/sr436_plaza_trace.cjs',
    'scripts/sr436_phase_replay.cjs','scripts/sr436_westbound.cjs','scripts/calibrate_florida_ctm.cjs',
    'dashboard/static/florida-simulation-engine.js','dashboard/static/florida-westbound-metrics.js'];
  return Object.fromEntries(inputs.map(p=>[p,createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex')]));
}
function calculate(){
  const {net,profile,p,obs}=prepareNovember();
  const complete=p.rows.filter(r=>key(r)==='4E'&&!r.reasons.delay.length&&r.timed.delay!==null&&r.known===300).map(r=>r.bin);
  const baseline=replay(net,profile);
  verifyBaseline(baseline,p);
  for(const k of ['initial','entered','exited','final'])near(baseline.audit[k],p.audit.timed[k],k);
  near(baseline.audit.originFinal,p.audit.timed.originBacklog,'Boundary backlog');
  const sensitivity=[0,300,600,1200].map(seconds=>{
    const run=seconds===600?baseline:replay(net,profile,seconds);
    near(run.audit.entered,baseline.audit.entered,'Recorded-hour demand');
    return warmupCheck(p,run,obs,complete);
  });
  return {start:p.start,complete,sensitivity,marginCheck:timing(baseline.trace,obs.entries,complete,1),
    five:fiveSeconds(baseline.trace,obs)};
}
function main(){
  const before=hashes();
  // Exclusive creation protects the long-running job. Existing results
  // are readable only if every input and the analysis are unchanged.
  const temp=output+'.part';
  if(!fs.existsSync(output)){
    const fd=fs.openSync(temp,'wx',0o600);
    try{
      const record={hashes:before,...calculate()};
      assert.deepEqual(hashes(),before);
      fs.writeFileSync(fd,JSON.stringify(record));
      fs.linkSync(temp,output);
    }finally{fs.closeSync(fd);fs.unlinkSync(temp);}
  }
  const data=JSON.parse(fs.readFileSync(output));
  assert.deepEqual(data.hashes,before,'Stale November timing results');
  for(const a of data.sensitivity){
    const values=Object.values(a.scores).map(s=>[s.after?.toFixed(4),s.n,s.lost,s.gained].join('/'));
    console.log(a.audit.preRoll,...values,'maximum residual',a.audit.maxError);
  }
  console.log('Equal-window mean lead time at Plaza WB',data.sensitivity[2].cycles.complete);
}
if(require.main===module)main();
module.exports={cycles,compare,timing,fiveSeconds,warmupCheck};
