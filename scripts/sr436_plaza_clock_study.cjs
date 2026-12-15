/* November-only clock sensitivity. Save the fixed scenario definitions before
 * running. Commit both first halves to disk before continuing either case.
 * A sensitivity never becomes the retained signal clock. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {prepareNovember,paths,load,root,key}=require('./sr436_plaza_trace.cjs');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const {files,control,folder,once,verifyNovemberControl,verifyRun,hashes,digest}=require('./sr436_discharge_baseline.cjs');
const {apply,verify,expand,checkedEvidence,evidence,protocol,auditInputs,modes}=require('./sr436_plaza_clock_cases.cjs');
const {pairRows,score}=require('./sr436_discharge_metrics.cjs');
const plan=folder+'/nov-plaza-clock-plan.json',mid=folder+'/nov-plaza-clock-half.json',
  result=folder+'/nov-plaza-clock-results.json';
const separate='dashboard/static/florida-simulation-local-approaches.local.json';
const sources=[...new Set([...files,control,protocol,evidence,...auditInputs,separate,
  'dashboard/static/florida-gate-metrics.js','scripts/sr436_discharge_metrics.cjs',
  'scripts/sr436_plaza_clock_cases.cjs','scripts/sr436_plaza_clock_study.cjs'])];
const signature=value=>digest(JSON.stringify(value));
const fileHash=name=>hashes([name])[name];
const keys=['west','east','delay','plaza'];

function inputs(){
  const source=hashes(sources);
  const base=load(control),data={...prepareNovember(),recording:load(paths.recording)};
  assert.equal(data.p.start,base.start);
  assert.deepEqual(base.source,hashes(files));
  assert.deepEqual(verifyNovemberControl(base.run,data),base.checks);
  const info=checkedEvidence(base.start);
  const variants=modes.map(mode=>apply(data.net,info,mode));
  const list=variants.map(x=>x.check);
  const fixed={version:1,start:base.start,source,list,retained:'timed',conditional:true};
  assert.deepEqual(hashes(sources),source);
  return {base:base.run,data,info,variants,fixed};
}
function freeze(){
  const {fixed}=inputs();
  assert.deepEqual(once(plan,()=>fixed),fixed,'Different plan on disk');
  return fixed;
}
function confirm(name,expected){
  assert.deepEqual(load(name),expected,'Changed '+path.basename(name));
  return fileHash(name);
}

// Nothing in a yellow-only comparison may change physical service.
function negativeControl(run,base,endBin){
  assert.deepEqual(run.density,base.density.slice(0,endBin));
  assert.deepEqual(Object.keys(run.bins),Object.keys(base.bins));
  for(const [arm,series] of Object.entries(run.bins)){
    assert.equal(series.length,endBin);
    series.forEach((v,j)=>{
      const original=base.bins[arm][j];
      assert.deepEqual({...v,known:original.known},original,'Yellow changed '+arm+'/'+(j+1));
    });
  }
  for(const [i,v] of run.trace.entries()){
    const prior=base.trace[i];
    assert.deepEqual({...v,phase:prior.phase,onset:prior.onset},prior,'Yellow changed transfer at '+i);
  }
}
function check(run,context,variant,endBin){
  const {data,info,base}=context;
  const {net,check:spec}=variant;
  assert.deepEqual(verify(data.net,net,info,spec.mode),spec);
  assert.equal(run.audit.periods,0);
  const physics=verifyRun(run,{...data,net},endBin);
  assert.equal(physics.events.length,0);
  if(spec.mode==='yellow')negativeControl(run,base,endBin);
  const clock=expand(net.sites[4].replay);
  for(const r of run.trace){
    if(clock[r.t][1]!=='G')assert.equal(r.phase2,0);
    if(clock[r.t][4]!=='G')assert.equal(r.phase5,0);
  }
  const rows=pairRows(data.p.rows,run,1,endBin);
  const changed=[];
  for(const row of rows){
    const arm=key(row),original=base.bins[arm][row.bin-1];
    const ph=arm==='4E'?2:arm==='4W'?6:null;
    const edits=spec.changes.filter(v=>v.bin===row.bin&&v.phase===ph);
    assert.equal(row.timed.known,original.known+edits.length);
    assert.equal(row.timed.green,original.green+edits.filter(v=>v.assumption==='G').length);
    if(edits.length)changed.push({arm,bin:row.bin,scoring:row.known,replay:original.known,
      assumed:edits.length,greenAdded:row.timed.green-original.green});
  }
  return {changed,scores:score(rows),hash:signature(run)};
}
function chronological(variants,launch,audit,save){
  const handles=variants.map(variant=>{
    const solver=launch(variant),half=solver.advance(6);
    return {solver,variant,half,summary:audit(half,variant,6)};
  });
  const first=handles.map(x=>x.summary);
  const locked=save(structuredClone(first));
  assert.deepEqual(locked,first,'Half-hour results not preserved');
  return handles.map(({solver,variant,half,summary})=>{
    const run=solver.advance(12);
    assert.deepEqual(run.trace.slice(0,1800),half.trace);
    assert.deepEqual(run.density.slice(0,6),half.density);
    for(const [arm,items] of Object.entries(half.bins))assert.deepEqual(run.bins[arm].slice(0,6),items);
    return {mode:variant.check.mode,run,early:summary,hour:audit(run,variant,12)};
  });
}

function compare(context,r){
  const data=context.data,variant=context.variants.find(x=>x.check.mode===r.mode);
  assert.deepEqual(r.hour,check(r.run,context,variant,12));
  const rows=pairRows(data.p.rows,r.run,1,12);
  const periods={early:rows.filter(v=>v.bin<=6),later:rows.filter(v=>v.bin>6),hour:rows};
  const report={};
  for(const [name,pairs] of Object.entries(periods)){
    const scored=score(pairs);
    const expected=score(pairs.map(v=>({...v,timed:v.phase})));
    const same=keys.every(k=>scored[k].lost===0&&scored[k].gained===0&&
      scored[k].mask.join()===expected[k].mask.join());
    if(name==='hour')assert.deepEqual(keys.map(k=>expected[k].n),[52,36,109,8]);
    if(name!=='later')assert.deepEqual(scored,r[name].scores);
    report[name]={scored,same};
  }
  return report;
}
function estimate(data){
  const p=load(separate).periods.nov;
  assert.equal(p.start,data.p.start);
  const byId=new Map(p.rows.map(r=>[key(r)+'/'+r.bin,r]));
  assert.equal(byId.size,168);
  const rows=data.p.rows.map(b=>{
    const v=byId.get(key(b)+'/'+b.bin);
    assert.equal(b.start,v.start);
    for(const k of ['count','delay'])assert.equal(b.timed[k],v.phase[k]);
    assert.equal(v.timed.count,b.timed.count);
    if(!v.applied)assert.equal(v.timed.delay,b.timed.delay);
    else assert.ok(key(b)==='4E'&&b.known===300);
    return {...b,phase:b.timed,timed:v.timed};
  });
  const hour=score(rows);
  for(const k of keys)for(const field of ['n','before','after'])
    assert.ok(Math.abs(hour[k][field]-p.scores[k][field])<1e-8);
  return {hour,early:score(rows.filter(r=>r.bin<=6)),later:score(rows.filter(r=>r.bin>6))};
}

function study(create=false){
  if(!create)assert.ok(fs.existsSync(path.join(root,result)),'No saved result to check');
  const context=inputs(),{data,variants,fixed}=context;
  const planHash=confirm(plan,fixed);
  const output=once(result,()=>{
    assert.ok(create);
    const trials=chronological(variants,v=>experiment(v.net,data.profile,0),
      (run,v,n)=>check(run,context,v,n),early=>{
        const snapshot={version:1,planHash,early};
        assert.deepEqual(hashes(sources),fixed.source);
        assert.equal(confirm(plan,fixed),planHash);
        assert.deepEqual(once(mid,()=>snapshot),snapshot);
        return load(mid).early;
      });
    const stages=trials.map(t=>compare(context,t));
    assert.deepEqual(hashes(sources),fixed.source);
    const halfHash=confirm(mid,{version:1,planHash,early:trials.map(t=>t.early)});
    return {version:1,start:fixed.start,retained:'timed',conditional:true,planHash,halfHash,
      trials,stages,estimate:estimate(data)};
  });
  assert.deepEqual(output.trials.map(t=>t.mode),modes);
  assert.ok(output.conditional&&output.retained==='timed'&&output.start===fixed.start);
  assert.equal(output.planHash,planHash);
  assert.equal(output.halfHash,confirm(mid,{version:1,planHash,early:output.trials.map(t=>t.early)}));
  assert.deepEqual(output.stages,output.trials.map(t=>compare(context,t)));
  assert.deepEqual(output.estimate,estimate(data));
  assert.deepEqual(hashes(sources),fixed.source);
  return output;
}
if(require.main===module){
  const action=process.argv[2];
  assert.ok(['freeze','run','verify'].includes(action));
  if(action==='freeze'){
    const fixed=freeze();
    console.log('Locked',fileHash(plan),fixed.list.map(s=>[s.mode,s.changes.length]));
  }else{
    const result=study(action==='run');
    for(const [i,s] of result.stages.entries())for(const [period,part] of Object.entries(s)){
      console.log(result.trials[i].mode,period,part.same,part.scored.fails,
        keys.map(k=>[k,part.scored[k].n,part.scored[k].before,part.scored[k].after]));
    }
  }
}
module.exports={inputs,freeze,confirm,negativeControl,check,chronological,compare,estimate,study,
  sources,plan,mid,result};
