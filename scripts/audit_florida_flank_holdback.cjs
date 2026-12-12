'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {endpoint,motion}=require('../dashboard/static/uncertain-connections.js');
const {verify,runSiteTrials}=require('./verify_florida_kpi_matches.cjs');
const {readHandoffs}=require('./verified_florida_handoffs.cjs');

const holdSeconds=1, maxAnchorOffset=1.5, thresholdMeters=2;

// Fit each outer speed using only observations on its own visible side.
function holdFlank(points,departure){
  let i=departure?points.length-1:0;
  if(!points.length)return null;
  const edgeTime=points[i][0],step=departure?-1:1,hidden=[];
  let previous=edgeTime;
  for(;i>=0 && i<points.length;i+=step){
    const [t,x]=points[i],span=(t-edgeTime)*step;
    if(!Number.isFinite(t)||!Number.isFinite(x)||span>maxAnchorOffset || (hidden.length && (t-previous)*step<=0))return null;
    if(span>=holdSeconds)break;
    hidden.push(points[i]);previous=t;
  }
  if(hidden.length<2 || i<0 || i>=points.length)return null;
  const visible=departure?points.slice(Math.max(0,i-8),i+1):points.slice(i,i+9);
  const anchor=endpoint({points:visible},departure,false);
  return anchor?{anchor,hidden}:null;
}
function checkPair(left,right,direction){
  const a=holdFlank(left,true),b=holdFlank(right,false);
  if(!a||!b)return {state:'insufficient'};
  const sign=direction==='eastbound'?1:-1;
  if(b.anchor.t<=a.anchor.t || sign*(b.anchor.x-a.anchor.x)<=0 ||
    sign*a.anchor.v<-.7 || sign*b.anchor.v<-.7)return {state:'infeasible'};
  const m=motion(a.anchor,b.anchor,sign);
  if(!m)return {state:'infeasible'};
  function flankError(points){
    let sum=0;
    for(const [t,x] of points){
      const u=(t-a.anchor.t)/m.dt;
      assert(u>0&&u<1);
      const predicted=a.anchor.x+sign*m.dt*u*(m.v0+u*(m.c2+u*m.c3));
      sum+=Math.abs(predicted-x);
    }
    return sum/points.length;
  }
  const leftMAE=flankError(a.hidden),rightMAE=flankError(b.hidden);
  return {state:Math.max(leftMAE,rightMAE)>thresholdMeters?'mismatch':'agreement',leftMAE,rightMAE};
}
function checkPath(sites,p){
  const {departure,arrival}=p.endpoint_provenance;
  const source=ref=>sites.get(ref.site).tracks[ref.source_fragment_indices[0]].points;
  return checkPair(source(departure),source(arrival),p.direction);
}
function maskCounts(){
  return {eligible:0,proposed:0,correct:0,testable:0,testableCorrect:0,vetoed:0,vetoedCorrect:0};
}
function evaluate(dir,ref){
  const {snapshot,assigned,sites,hours}=readHandoffs(dir,ref);
  const rows=[],byBlock=new Map();
  for(const link of assigned.links){
    const block=link.sites.map(id=>sites.get(id).name.split(' &')[0]).join(' → ');
    const grouped=Array.from({length:hours},(_,i)=>({block,direction:link.direction,hour:i+1,
      field:{agreement:0,mismatch:0,insufficient:0,infeasible:0},mask:maskCounts()}));
    byBlock.set(link.sites.join('|'),grouped);rows.push(...grouped);
  }
  for(const p of assigned.paths){
    const hour=Math.min(hours-1,Math.floor(p.points.at(-1)[0]/3600));
    const row=byBlock.get(p.sites.join('|'))[hour];
    row.field[checkPath(sites,p).state]++;
  }
  // The three scorings share the same original proposed pairs and true tracks.
  // The veto policy retains the full set minus the mismatches, including unscored pairs.
  function options(mode,cohort){
    return {
      selectPaths:mode==='all'?undefined:(view,_layers,_access,paths)=>{
        const sources=new Map(view.sites.map(s=>[s.id,s]));
        return paths.filter(p=>{
          const state=checkPath(sources,p).state;
          return state==='mismatch'||(mode==='testable'&&state==='agreement');
        });
      },
      onTrial(t){
        const row=byBlock.get(t.from+'|'+t.to)[t.hour-1];
        const counts=row[cohort]??=maskCounts();
        if(mode==='all'){counts.eligible+=t.eligible;counts.proposed+=t.proposed;counts.correct+=t.correct;}
        else if(mode==='testable'){counts.testable+=t.proposed;counts.testableCorrect+=t.correct;}
        else{counts.vetoed+=t.proposed;counts.vetoedCorrect+=t.correct;}
      }
    };
  }
  for(const mode of ['all','testable','mismatch']){
    verify(snapshot,options(mode,'mask'));
    // The established primary mask has no Renaissance westbound proposals in the peaks.
    // Count the adjacent receiver's surrogate separately for this block.
    const from=sites.get('OBC-AG-SA-C251068'),to=sites.get('OBC-AG-SA-C257223');
    runSiteTrials(snapshot,to,from,to,'westbound',options(mode,'receiverMask'));
  }
  for(const row of rows){
    for(const m of [row.mask,row.receiverMask].filter(Boolean)){
      assert(m.vetoed<=m.testable&&m.testable<=m.proposed);
      assert(m.vetoedCorrect<=m.testableCorrect&&m.testableCorrect<=m.correct&&m.correct<=m.eligible);
      assert(m.vetoed-m.vetoedCorrect<=m.testable-m.testableCorrect && m.testable-m.testableCorrect<=m.proposed-m.correct);
    }
    if(ref.rows){
      const prev=ref.rows.find(r=>r.block===row.block&&r.direction===row.direction&&r.hour===row.hour);
      assert.equal(Object.values(row.field).reduce((a,b)=>a+b,0),prev.field.proposed);
      for(const cohort of ['mask','receiverMask'])if(row[cohort]){
        for(const key of ['eligible','proposed','correct'])assert.equal(row[cohort][key],prev[cohort][key]);
      }
    }
  }
  return {label:ref.label,start:ref.start,end:ref.end,snapshot_sha256:ref.snapshot_sha256,
    reconstruction_sha256:ref.reconstruction_sha256,rows};
}
function main([root,output]){
  assert(root&&output,'Usage: node scripts/audit_florida_flank_holdback.cjs REPO OUTPUT');
  const old=require('../docs/validation/florida-clock-stability.json').runs;
  const refs=[...old,{label:'Dec 8 afternoon transfer',start:1796757151.074657,end:1796760751.074657,
    snapshot_sha256:'3fff5ae13b7245420817eeb8b9387600b199be8c0e7bcf4a618e5967ba20b287',
    reconstruction_sha256:'ad7ec9a0767c8fefe8d66fbeea9e9d41d3027518781fdadcbaf1e48b841849d9'}];
  const folders=['frozen/florida/20261113T140000Z','frozen/florida/20261113T230000Z','frozen/florida/20261124T194525Z',
    'reconstruction/shape-controls/20261204T043551Z','reconstruction/fifo-order/20261207T135539Z',
    'reconstruction/hidden-stops/20261208T020950Z','reconstruction/clock-stability/20261208T141227Z',
    'reconstruction/flank-holdback/20261208T201231Z'];
  const runs=refs.map((ref,i)=>{
    if(i)assert(ref.start>=refs[i-1].end);
    return evaluate(path.join(root,'data',folders[i]),ref);
  });
  fs.writeFileSync(output,JSON.stringify({method:'one_second_flank_holdback_v1',holdSeconds,maxAnchorOffset,thresholdMeters,runs},null,2)+'\n');
}
if(require.main===module)main(process.argv.slice(2));
module.exports={holdFlank,checkPair};
