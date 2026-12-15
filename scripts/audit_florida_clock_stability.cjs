'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const inventory=require('../dashboard/static/sr436-access.json');
const {build}=require('../dashboard/static/uncertain-connections.js');
const {readHandoffs}=require('./verified_florida_handoffs.cjs');
const {verify,runSiteTrials}=require('./verify_florida_kpi_matches.cjs');
const relativeShiftSeconds=.5;

// Each adjacent pair sees the same two relative offsets in opposite order.
// All samples at a sensor move together, including those used to test overlap.
function shiftedView(snapshot,signedRelativeShift){
  const sites=snapshot.sites.map(site=>{
    const index=inventory.sites.indexOf(site.id);
    assert(index>=0);
    const offset=(index%2?1:-1)*signedRelativeShift/2;
    const tracks=site.tracks.map(tr=>({...tr,points:tr.points.map(p=>{
      const sample=p.slice();sample[0]+=offset;return sample;
    })}));
    return {...site,tracks};
  });
  return {...snapshot,sites};
}
function identity(p){
  const {departure,arrival}=p.endpoint_provenance;
  return [departure.site,departure.source_fragment_indices[0],arrival.site,arrival.source_fragment_indices[0]].join('|');
}
function replayKeys(snapshot,layers,access,shift){
  const view=shiftedView(snapshot,shift);
  const result=build(view,layers,{access,corridorRecovery:true,reservationSnapshot:snapshot});
  const keys=new Set(result.paths.map(identity));
  assert.equal(keys.size,result.paths.length);
  return keys;
}
function bothReplays(snapshot,layers,access){
  return [replayKeys(snapshot,layers,access,-relativeShiftSeconds),replayKeys(snapshot,layers,access,relativeShiftSeconds)];
}
function stablePaths(snapshot,layers,access,baseline){
  if(!baseline.length)return [];
  const [minus,plus]=bothReplays(snapshot,layers,access);
  return baseline.filter(p=>{const id=identity(p);return minus.has(id)&&plus.has(id);});
}
function evaluate(folder,ref){
  const {snapshot,layers,access,assigned,sites,hours}=readHandoffs(folder,ref);
  const counts=new Map(),rows=[];
  const index=(a,b,h)=>[a,b,h].join('|');
  for(let hour=1;hour<=hours;hour++)for(const link of assigned.links){
    const [from,to]=link.sites;
    const row={hour,block:[from,to].map(id=>sites.get(id).name.split(' &')[0]).join(' → '),direction:link.direction,
      field:{proposed:0,stable:0,oneShift:0,neither:0},mask:{eligible:0,proposed:0,correct:0,retained:0,retainedCorrect:0}};
    rows.push(row);counts.set(index(from,to,hour),row);
  }
  const originalKeys=new Set(assigned.paths.map(identity));
  assert.deepEqual(replayKeys(snapshot,layers,access,0),originalKeys);
  const [minus,plus]=bothReplays(snapshot,layers,access);
  for(const p of assigned.paths){
    const hour=Math.min(hours,1+Math.floor(p.points.at(-1)[0]/3600));
    const row=counts.get(index(...p.sites,hour)).field;
    const key=identity(p),m=minus.has(key),q=plus.has(key);
    row.proposed++;if(m&&q)row.stable++;else if(m||q)row.oneShift++;else row.neither++;
  }
  function options(filtered,cohort){
    return {selectPaths:filtered?stablePaths:undefined,onTrial(t){
      const row=counts.get(index(t.from,t.to,t.hour));
      const m=row[cohort]??={eligible:0,proposed:0,correct:0,retained:0,retainedCorrect:0};
      if(filtered){m.retained+=t.proposed;m.retainedCorrect+=t.correct;}
      else{m.eligible+=t.eligible;m.proposed+=t.proposed;m.correct+=t.correct;}
    }};
  }
  const base=verify(snapshot,options(false,'mask')),candidate=verify(snapshot,options(true,'mask'));
  for(const d of ['eastbound','westbound']){
    const sum=k=>rows.filter(r=>r.direction===d).reduce((s,r)=>s+r.mask[k],0);
    assert.equal(base.byDirection[d].eligible,candidate.byDirection[d].eligible);
    for(const k of ['correct','proposed','eligible'])assert.equal(sum(k),base.byDirection[d][k]);
    assert.equal(sum('retained'),candidate.byDirection[d].proposed);
    assert.equal(sum('retainedCorrect'),candidate.byDirection[d].correct);
  }
  // The primary Renaissance westbound masks yielded no peak proposals. Replay
  // the receiving sensor separately without double-counting it in the headline.
  const from=sites.get('OBC-AG-SA-C251068'),to=sites.get('OBC-AG-SA-C257223');
  for(const filtered of [false,true]){
    runSiteTrials(snapshot,to,from,to,'westbound',options(filtered,'receiverMask'));
  }
  for(const {field:f,mask:m} of rows){
    assert.equal(f.proposed,f.stable+f.oneShift+f.neither);
    assert(m.retained<=m.proposed && m.retainedCorrect<=m.correct && m.retainedCorrect<=m.retained);
    assert(m.correct<=m.eligible && m.retained-m.retainedCorrect<=m.proposed-m.correct);
  }
  return {label:ref.label,start:ref.start,end:ref.end,snapshot_sha256:ref.snapshot_sha256,
    reconstruction_sha256:ref.reconstruction_sha256,rows};
}
function main([repo,output]){
  assert(repo&&output,'Usage: node scripts/audit_florida_clock_stability.cjs REPO OUTPUT_JSON');
  const old=require('../docs/validation/florida-hidden-stops.json').runs;
  const refs=old.map(r=>({...r,paths:r.rows.reduce((s,row)=>s+row.gaps,0)}));
  refs.push({label:'Dec 8 morning transfer',start:1796735547.570626,end:1796739147.570626,
    snapshot_sha256:'e1678c3549b98b32045406207fe5466ff7f42db707caaee42ffc444044312980',
    reconstruction_sha256:'dfe480f3a1ddb481e51d4fddfe5e65ca88243e41753b0aeee3048d78b7dfddf7'});
  const folders=['frozen/florida/20261113T140000Z','frozen/florida/20261113T230000Z','frozen/florida/20261124T194525Z',
    'reconstruction/shape-controls/20261204T043551Z','reconstruction/fifo-order/20261207T135539Z',
    'reconstruction/hidden-stops/20261208T020950Z','reconstruction/clock-stability/20261208T141227Z'];
  const runs=refs.map((ref,i)=>{
    if(i)assert(ref.start>=refs[i-1].end);
    return evaluate(path.join(repo,'data',folders[i]),ref);
  });
  fs.writeFileSync(output,JSON.stringify({method:'half_second_assignment_stability_v1',relativeShiftSeconds,runs},null,2)+'\n');
}
if(require.main===module)main(process.argv.slice(2));
module.exports={shiftedView,replayKeys,identity,stablePaths,evaluate};
