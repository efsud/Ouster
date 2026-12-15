/* Build the local map from the completed trial files. No solver calls.
 * Use physical density/queues only. Compare the prior empirical estimate
 * separately, after verifying the original selection and supported rows. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {prepareNovember,paths,load,root,key}=require('./sr436_plaza_trace.cjs');
const {control,verifyRun,verifyNovemberControl,hashes}=require('./sr436_discharge_baseline.cjs');
const {dependencies,selection,result,fileHash}=require('./sr436_discharge_study.cjs');
const {pairRows,score,choose,validate,disposition}=require('./sr436_discharge_metrics.cjs');
const {values}=require('../dashboard/static/florida-westbound-metrics.js');
const {near}=require('./sr436_phase_flow.cjs');
const published=path.join(root,'dashboard/static/florida-simulation-discharge.local.json');
const empirical='dashboard/static/florida-simulation-local-approaches.local.json';
const names=['west','east','delay','plaza'];
const stamp=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',hourCycle:'h23',
  day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const abs=v=>v===null?null:Math.abs(v);
const escape=v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"';

// Share the paired errors and support columns with the separate clock test.
function csv(packet,variant=null){
  const lines=[];
  const header=['start_utc','start_ny','zone','interval','stage','intersection','direction',
    ...(variant?.header??['ramp_seconds','selected_in_first_half','outcome']),'boundary_input','assumed_phase','frame_coverage_s',
    'original_known_s','replay_known_s','count_linked','count_downstream','delay_linked','delay_downstream',
    ...(variant?.extraHeader??['plaza_wb_ramp_starts','plaza_wb_limited_steps'])];
  for(const prefix of ['entries','delay_s_per_veh']){
    for(const k of ['observed','baseline','trial','baseline_signed','trial_signed',
      'baseline_absolute','trial_absolute','absolute_change','paired','exclusions'])header.push(prefix+'_'+k);
  }
  header.push('separate_estimate_applied','separate_estimate_s_per_veh','estimate_signed','estimate_absolute');
  for(const field of ['completed_veh','mean_queue_m','p95_queue_m','origin_backlog_veh'])
    header.push('baseline_'+field,'trial_'+field);
  lines.push(header);
  for(const trial of packet.trials)for(const r of trial.rows){
    const linked=r.ref.countGate;
    const d=new Date(r.start*1000);
    const fields=Object.fromEntries(stamp.formatToParts(d).map(x=>[x.type,x.value]));
    const local=fields.year+'-'+fields.month+'-'+fields.day+' '+fields.hour+':'+fields.minute+':'+fields.second;
    const cells=[d.toISOString(),local,'America/New_York',r.bin,r.bin<=6?(variant?.early??'selection'):'later check',
      packet.sites[r.i],r.direction,...(variant?.fields(trial)??[trial.duration,trial.periods===packet.selected,'rejected']),
      r.boundary,r.assumed,r.ref.covered,r.known,r.replayKnown,linked.n,linked.stop,r.ref.n,r.ref.stop,
      ...(variant?.extraFields(r)??[r.activations,r.limited])];
    for(const metric of ['count','delay']){
      const v=values(r,metric,'full');
      cells.push(v.obs,v.x,v.y,v.old,v.next,abs(v.old),abs(v.next),v.change,v.change!==null,v.why.join(' | '));
    }
    const error=values(r,'delay','full').change!==null&&Number.isFinite(r.estimate)?r.estimate-r.ref.delay:null;
    cells.push(r.applied,r.estimate,error,abs(error));
    for(const k of ['trips','queueMean','queue95','backlog'])cells.push(r.phase[k],r.timed[k]);
    assert.equal(cells.length,header.length);
    lines.push(cells);
  }
  return lines.map(row=>row.map(escape).join(',')).join('\r\n')+'\r\n';
}

function compact(scores){
  const result={pass:scores.pass,fails:scores.fails};
  for(const k of names){
    const {mask,lostIds,gainedIds,...metrics}=scores[k];
    assert.equal(lostIds.length+gainedIds.length,0);
    assert.equal(mask.length,metrics.n);
    result[k]=metrics;
  }
  return result;
}
function physical(b){
  const {count,delay,trips,queueMean,queue95,backlog}=b;
  return {count,delay,trips,queueMean,queue95,backlog};
}
function series(pair,base,local,events){
  const lookup=new Map(local.rows.map(x=>[key(x)+'/'+x.bin,x]));
  assert.equal(lookup.size,168);
  return pair.map(row=>{
    const {i,direction,start,bin,known,replayKnown,boundary,assumed,ref,reasons}=row;
    const b=base.bins[key(row)][bin-1],x=lookup.get(key(row)+'/'+bin);
    assert.equal(x.start,start);assert.equal(x.known,known);
    assert.equal(x.ref.delay,ref.delay);assert.equal(x.ref.count,ref.count);
    assert.equal(x.timed.count,row.phase.count);
    assert.equal(x.phase.delay,row.phase.delay);
    if(x.applied)assert.ok(i===4&&direction==='westbound'&&known===300);
    else assert.equal(x.timed.delay,row.phase.delay);
    assert.equal(b.known,replayKnown);
    const phase={...physical(b),...row.phase},timed=physical(row.timed);
    const core={i,direction,start,bin,known,replayKnown,boundary,assumed,ref,reasons,phase,timed,
      estimate:x.timed.delay,applied:x.applied};
    if(events===null)return core;
    const localArm=key(row)==='4E';
    const within=t=>Math.floor(t/300)+1===bin;
    return {...core,
      activations:localArm?events.filter(e=>within(e.t)).length:null,
      limited:localArm?events.flatMap(e=>e.limited).filter(within).length:null};
  });
}

function build(){
  const first=load(selection),final=load(result),disabled=load(control);
  assert.equal(first.version,1);assert.equal(final.version,1);
  assert.equal(fileHash(selection),final.lockedHash);
  assert.deepEqual(first.source,hashes(dependencies));
  const {early,choice}=first.planned;
  assert.deepEqual(choose(early),choice);
  assert.deepEqual(disposition(choice,final.late),final.decision);
  assert.equal(final.decision.eligible,null,'This view only presents the rejected November trials');
  const data={...prepareNovember(),recording:load(paths.recording)};
  const local=load(empirical).periods.nov;
  const {p,net}=data;
  for(const x of [first,final,disabled,local])assert.equal(x.start,p.start);
  assert.deepEqual(verifyNovemberControl(disabled.run,data),disabled.checks);
  const packet={version:1,start:p.start,selected:choice.selected,retained:'timed',sites:net.sites.map(s=>s.name),
    trials:final.late.map((item,i)=>{
      const {run,checks,...saved}=item;
      assert.equal(item.periods,early[i].periods);
      assert.deepEqual(verifyRun(run,data,12),checks);
      const pair=pairRows(p.rows,run,1,12);
      assert.deepEqual(validate(early[i],pair),saved);
      assert.ok(!item.later.pass&&!item.hour.pass&&item.hour.fails.includes('west error rose'));
      const rows=series(pair,disabled.run,local,checks.events);
      assert.deepEqual(score(rows),item.hour);
      return {periods:item.periods,duration:run.audit.duration,rows,density:{timed:run.density},
        scores:{full:compact(item.hour),early:compact(early[i].scores),later:compact(item.later)},
        omissions:item.omissions.map(x=>({first:x.first,last:x.last,pass:x.scores.pass})),
        maxError:run.audit.maxError,originBacklog:run.audit.originBacklog};
    })};
  const estimates=packet.trials[0].rows.map(r=>({...r,timed:{count:r.phase.count,delay:r.estimate}}));
  packet.empirical=compact(score(estimates));
  for(const k of ['delay','plaza'])for(const field of ['before','after','n'])
    near(packet.empirical[k][field],local.scores[k][field],'Separate adjustment');
  packet.csv=csv(packet);
  return packet;
}
function main(){
  const inputs=[...dependencies,selection,result,empirical],before=hashes(inputs);
  const packet=build();
  assert.deepEqual(before,hashes(inputs));
  const tmp=published+'.part';
  fs.writeFileSync(tmp,JSON.stringify(packet,(k,x)=>{
    if(typeof x==='number')assert.ok(Number.isFinite(x),'Nonfinite '+k);
    return x;
  }),{mode:0o600,flag:'wx'});
  fs.renameSync(tmp,published);
  console.log('Verified local map, trials',packet.trials.length,'CSV rows',packet.csv.trim().split('\r\n').length-1);
}
if(require.main===module)main();
module.exports={build,csv,published,series,compact};
