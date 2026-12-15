/* Read the frozen November signal sensitivity, without advancing the CTM.
 * The support clock, replay clock and hypothetical seconds stay distinct. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {root,key,load}=require('./sr436_plaza_trace.cjs');
const {inputs,study,sources,plan,mid,result}=require('./sr436_plaza_clock_study.cjs');
const {pairRows,score}=require('./sr436_discharge_metrics.cjs');
const {hashes}=require('./sr436_discharge_baseline.cjs');
const {series,compact,csv}=require('./sr436_discharge_map.cjs');
const published=path.join(root,'dashboard/static/florida-simulation-plaza-clock.local.json');
const fields={
  early:'first half',
  header:['signal_assumption','outcome','retained'],
  fields:t=>[t.mode,t.mode==='yellow'?'negative control':'rejected','timed CTM'],
  extraHeader:['through_phase_id','baseline_green_s','assumed_green_s','assumed_yellow_s',
    'trial_green_s','trial_unknown_s'],
  extraFields:r=>[r.through,r.baseGreen,r.addGreen,r.addYellow,r.baseGreen+r.addGreen,
    300-r.replayKnown-r.addGreen-r.addYellow]
};
function intervals(pair,base,local,net){
  const rows=pair.map(r=>({...r,replayKnown:base.bins[key(r)][r.bin-1].known}));
  return series(rows,base,local,null).map((row,j)=>{
    const k=key(row),through=net.sites[row.i].approaches[k.slice(-1)].phases[0];
    const current=pair[j].timed,baseGreen=base.bins[k][row.bin-1].green;
    const addGreen=current.green-baseGreen,addYellow=current.known-row.replayKnown-addGreen;
    assert.ok(addGreen>=0&&addYellow>=0&&current.known<=300);
    if(addGreen||addYellow)assert.ok(row.i===4&&through===(k==='4E'?2:6));
    return {...row,through,baseGreen,addGreen,addYellow};
  });
}
function omissions(rows){
  // Omit observations from scoring only. Keep the same running simulation.
  return Array.from({length:10},(_,j)=>{
    const first=j+1,last=j+3;
    return {first,last,scores:compact(score(rows.filter(r=>r.bin<first||r.bin>last)))};
  });
}
function build(){
  const saved=study(false),{base,data}=inputs(),{net,p}=data;
  const local=load('dashboard/static/florida-simulation-local-approaches.local.json').periods.nov;
  assert.equal(local.start,p.start);
  const packet={version:1,conditional:true,retained:'timed',start:p.start,sites:net.sites.map(s=>s.name),
    empirical:compact(saved.estimate.hour),trials:saved.trials.map(({mode,run},i)=>{
      const report=saved.stages[i];
      const pair=pairRows(p.rows,run,1,12),rows=intervals(pair,base,local,net);
      const scores={};
      for(const [key,s] of Object.entries(report)){
        assert.ok(s.same);
        const sub=rows.filter(r=>key==='hour'||(key==='early')===(r.bin<=6));
        assert.deepEqual(score(sub),s.scored);
        scores[key==='hour'?'full':key]=compact(s.scored);
      }
      assert.ok(!scores.later.pass);
      if(mode==='continuous')assert.ok(scores.early.pass&&scores.full.pass&&
        scores.later.fails.includes('west error rose')&&scores.later.fails.includes('Plaza delay did not fall'));
      return {mode,rows,scores,omissions:omissions(rows),density:{timed:run.density},
        maxError:run.audit.maxError,originBacklog:run.audit.originBacklog};
    })};
  packet.csv=csv(packet,fields);
  return packet;
}
if(require.main===module){
  const files=[...sources,plan,mid,result],before=hashes(files);
  const packet=build();
  assert.deepEqual(hashes(files),before);
  const body=JSON.stringify(packet,(k,v)=>{
    if(typeof v==='number')assert.ok(Number.isFinite(v),'Invalid '+k);
    return v;
  });
  if(fs.existsSync(published))assert.equal(fs.readFileSync(published,'utf8'),body,'Different packet already exists');
  else{
    const tmp=published+'.part';
    fs.writeFileSync(tmp,body,{flag:'wx',mode:0o600});
    fs.renameSync(tmp,published);
  }
  console.log('CSV rows',packet.csv.trim().split('\r\n').length-1,
    packet.trials.map(t=>[t.mode,t.omissions.filter(x=>x.scores.pass).length]));
}
module.exports={build,fields,omissions,published};
