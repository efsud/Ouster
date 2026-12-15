/* Locked comparison policy for the November discharge experiment.
 * Neither the calibrated output correction nor December targets are
 * accessible to the scoring or ranking functions. */
'use strict';
const assert=require('node:assert/strict');
const {values,summary,tolerance}=require('../dashboard/static/florida-westbound-metrics.js');
const {reasons}=require('../dashboard/static/florida-gate-metrics.js');
const {key}=require('./sr436_plaza_trace.cjs');

function pairRows(reference,scenario,first,last){
  assert.ok(Number.isInteger(first)&&Number.isInteger(last)&&first>=1&&last<=12&&first<=last);
  const ids=new Set();
  const rows=reference.filter(r=>r.bin>=first&&r.bin<=last).map(r=>{
    const arm=key(r),id=arm+'/'+r.bin;
    assert.ok(['eastbound','westbound'].includes(r.direction)&&Number.isInteger(r.i)&&r.i>=0&&r.i<7);
    assert.ok(!ids.has(id),'Duplicate approach and interval');ids.add(id);
    const next=scenario.bins[arm][r.bin-1];
    assert.ok(next.known>=r.known&&next.known<=300);
    for(const k of ['count','delay']){
      const exclusion=reasons({...r,present:{[k]:0}},k,'ref','present');
      assert.deepEqual(exclusion,r.reasons[k],'Archived exclusions differ for '+id);
      for(const v of [r.timed[k],next[k]])assert.ok(v===null||Number.isFinite(v),'Invalid metric for '+id);
    }
    // Keep the dashboard names for comparing two physical predictions.
    return {...r,phase:r.timed,timed:next,replayKnown:next.known};
  });
  assert.equal(ids.size,14*(last-first+1),'Incomplete approach grid');
  return rows;
}
function measure(rows,metric){
  const s=summary(rows,metric,'full');
  const mask=[],lost=[],gained=[];
  let signedBefore=0,signedAfter=0;
  for(const r of rows){
    const v=values(r,metric,'full'),id=key(r)+'/'+r.bin;
    if(v.change!==null){
      mask.push(id);signedBefore+=v.old;signedAfter+=v.next;
    }else if(v.old!==null)lost.push(id);
    else if(v.next!==null)gained.push(id);
  }
  assert.equal(s.n,mask.length);assert.equal(s.lost,lost.length);assert.equal(s.gained,gained.length);
  return {...s,mask,lostIds:lost,gainedIds:gained,
    signedBefore:s.n?signedBefore/s.n:null,signedAfter:s.n?signedAfter/s.n:null};
}
function score(rows){
  const metrics={
    west:measure(rows.filter(r=>r.direction==='westbound'),'count'),
    east:measure(rows.filter(r=>r.direction==='eastbound'),'count'),
    delay:measure(rows,'delay'),
    plaza:measure(rows.filter(r=>key(r)==='4E'),'delay')
  };
  const fails=[];
  for(const [k,s] of Object.entries(metrics)){
    if(!s.n)fails.push(k+' missing pairs');
    if(s.lost||s.gained)fails.push(k+' changed support');
    if(s.n&&k==='plaza'&&s.change>=-tolerance)fails.push('Plaza delay did not fall');
    if(s.n&&k!=='plaza'&&s.change>tolerance)fails.push(k+' error rose');
  }
  return {...metrics,pass:!fails.length,fails};
}

function order(a,b){
  for(const k of ['delay','plaza']){
    const x=a.scores[k].after??Infinity,y=b.scores[k].after??Infinity;
    if(Math.abs(x-y)>tolerance)return x<y?-1:1;
  }
  return a.periods-b.periods;
}
function choose(early){
  assert.deepEqual(early.map(x=>x.periods).sort(),[1,2]);
  for(const trial of early){
    assert.equal(trial.endBin,6,'Only the first half may rank settings');
    for(const k of ['west','east','delay','plaza']){
      const s=trial.scores[k];
      for(const id of [...s.mask,...s.lostIds,...s.gainedIds])assert.match(id,/^[0-6][EW]\/[1-6]$/);
    }
  }
  const ranked=early.slice().sort(order);
  const eligible=ranked.filter(r=>r.scores.pass);
  // Only for display when no admissible setting remains. Do not use a
  // different setting after seeing a later comparison.
  return {selected:eligible[0]?.periods??null,display:(eligible[0]??ranked[0]).periods};
}

function validate(early,all){
  const first=score(all.filter(r=>r.bin<=6));
  assert.deepEqual(first,early.scores,'First-half result changed on continuation');
  const later=score(all.filter(r=>r.bin>6));
  const hour=score(all);
  const omissions=Array.from({length:10},(_,i)=>({
    first:i+1,last:i+3,scores:score(all.filter(r=>r.bin<i+1||r.bin>i+3))
  }));
  return {periods:early.periods,later,hour,omissions};
}
function disposition(choice,late){
  assert.deepEqual(late.map(x=>x.periods).sort(),[1,2]);
  if(choice.selected===null)return {eligible:null,reason:'No setting passed the first half'};
  const check=late.find(r=>r.periods===choice.selected);
  if(!check.later.pass)return {eligible:null,reason:'Selected setting failed the later half'};
  if(!check.hour.pass)return {eligible:null,reason:'Selected setting failed the full hour'};
  return {eligible:choice.selected,reason:'Passed November checks only'};
}
module.exports={pairRows,measure,score,choose,validate,disposition};
