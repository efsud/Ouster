'use strict';
// Apply the actual overlap matcher to concurrent and deliberately nonconcurrent motion.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {overlaps} = require('../dashboard/static/florida-access.js');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const {readVerified} = require('./audit_florida_shape_controls.cjs');

function available(ends,reserved){
  return ends.filter(e=>!reserved.has(e.site+'|'+e.index));
}
function completeIn(site,ends,lo,hi,start){
  return ends.filter(e=>{
    const track=site.tracks[e.index],p=track.points;
    if(p[0][0]<lo || p.at(-1)[0]>=hi)return false;
    assert(Number.isFinite(track.original_receipt_start) && Number.isFinite(track.original_receipt_end));
    if(track.original_receipt_start<start+lo || track.original_receipt_end>=start+hi)return false;
    return !site.receipt_gaps.some(([a,b])=>start+a<track.original_receipt_end && track.original_receipt_start<start+b);
  });
}
function runMatcher(up,down,aa,bb){
  return overlaps(up,down,aa,bb,{departure:new Set(),arrival:new Set()});
}
function shiftDonors(site,ends,delta){
  const tracks=[];
  for(const e of ends){
    const tr=site.tracks[e.index];
    tracks[e.index]={...tr,points:tr.points.map(([t,...rest])=>[t+delta,...rest])};
  }
  return {site:{...site,tracks},ends:ends.map(e=>({...e,t:e.t+delta}))};
}
function supportedLonger(match,up){
  const [start,end]=match.overlap_time;
  if(end-start<2)return false;
  const pts=up.tracks[match.departure_index].points;
  const first=pts.find(p=>p[0]===start),last=pts.find(p=>p[0]===end);
  assert(first && last,'Both boundaries must be actual upstream samples');
  return Math.abs(last[1]-first[1])>=20;
}
const signature=e=>e.departure_index+'|'+e.arrival_index;

function blockStudy(up,down,departures,arrivals,used,direction,start,seconds){
  const aa=available(departures,used.departure),bb=available(arrivals,used.arrival);
  const full=runMatcher(up,down,aa,bb);
  const fullByPair=new Set(full.map(signature));
  const rows=[];
  for(let lo=0;lo+600<=seconds;lo+=600){
    const mid=lo+300, hi=lo+600;
    const upstream=completeIn(up,aa,mid,hi,start);
    const concurrent=completeIn(down,bb,mid,hi,start);
    const earlier=completeIn(down,bb,lo,mid,start);
    const row={offsetSeconds:mid,upstream:upstream.length,concurrentDownstream:concurrent.length,
      earlierDownstream:earlier.length};
    const native=runMatcher(up,down,upstream,concurrent);
    const shifted=shiftDonors(down,earlier,300);
    const control=runMatcher(up,shifted.site,upstream,shifted.ends);
    // A row cut can remove a rival. Expose disagreement with the full recorded run.
    const presentInFull=native.filter(e=>fullByPair.has(signature(e)));
    row.nativeAlsoInFull=presentInFull.length;
    row.longerAlsoInFull=presentInFull.filter(e=>supportedLonger(e,up)).length;
    const upstreamIds=new Set(upstream.map(e=>e.index)),downstreamIds=new Set(concurrent.map(e=>e.index));
    row.fullInWindow=full.filter(e=>upstreamIds.has(e.departure_index)&&downstreamIds.has(e.arrival_index)).length;
    for(const [name,matches] of [['concurrent',native],['control',control]]){
      row[name]=matches.length;
      row[name+'Longer']=matches.filter(e=>supportedLonger(e,up)).length;
      assert(matches.length<=upstream.length);
    }
    rows.push(row);
  }
  return {from:up.id,to:down.id,direction,fullCount:full.length,rows,fullByPair};
}

function audit(root){
  const doc=path.join(root,'docs/validation');
  const sources=readVerified(path.join(doc,'florida-edge-ownership.json'));
  const anchors=readVerified(path.join(doc,'florida-observed-edges.json'),sources.data.previousReportSha256);
  const ids=['20261113T140000Z','20261113T230000Z','20261124T194525Z','20261210T203920Z'];
  const runs=ids.map((id,i)=>{
    const s=sources.data.runs[i],original=anchors.data.runs[i];
    const ref={start:s.start,end:s.end,snapshot_sha256:s.snapshotSha256,reconstruction_sha256:s.layersSha256,
      paths:original.rows.reduce((sum,r)=>sum+r.ends,0)/2};
    const dir=path.join(root,i===3?'data/reconstruction/flank-reference':'data/frozen/florida',id);
    const results=[];
    const onOverlapPool=(up,down,aa,bb,used,dir)=>results.push(blockStudy(up,down,aa,bb,used,dir,s.start,s.end-s.start));
    const {snapshot,assigned}=readHandoffs(dir,ref,{corridorRecovery:i!==3,onOverlapPool});
    assert.equal(results.length,12);
    for(const result of results){
      const actual=assigned.overlaps.filter(e=>e.sites[0]===result.from && e.sites[1]===result.to);
      assert.equal(actual.length,result.fullCount);
      assert.deepEqual(new Set(actual.map(signature)),result.fullByPair);
      delete result.fullByPair;
    }
    return {start:s.start,end:s.end,timeBasis:snapshot.time_basis,snapshotSha256:s.snapshotSha256,
      reconstructionSha256:s.layersSha256,blocks:results};
  });
  assert(runs.every((r,i)=>!i||runs[i-1].end<=r.start));
  return {method:'conditional_overlap_shifted_downstream_v1',sourceReportSha256:sources.sha256,runs};
}

if(require.main===module){
  const result=audit(path.resolve(__dirname,'..'));
  fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}
module.exports={available,completeIn,shiftDonors,supportedLonger,blockStudy};
