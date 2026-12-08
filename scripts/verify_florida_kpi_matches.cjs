'use strict';

// Keep original reference indices outside the matcher's inputs.
const assert = require('node:assert/strict');
const {build} = require('../dashboard/static/uncertain-connections.js');
const {review} = require('../dashboard/static/florida-access.js');
const inventory = require('../dashboard/static/sr436-access.json');
const vehicles = new Set(['1','2','3','4','5','6','7','8','9','15']);
const directions = ['eastbound','westbound'];
const trialSeconds = 1200;
const maskWidth = 40;

function totals() {
  return {eligible:0, proposed:0, correct:0, positionCases:0, sumPositionMAE:0, timed:0, sumAbsoluteSeconds:0, delayCases:0, wrongDelayCases:0, sumAbsoluteDelayError:0};
}
function usableFlank(points, departure) {
  if (points.length < 3) return false;
  const anchor = departure ? points.at(-1) : points[0];
  let span = 0, n = 0;
  for (let j = 1; j < points.length && j <= 8; j++) {
    const i = departure ? points.length-j : j;
    const delta = points[i][0]-points[i-1][0];
    if (delta <= 0 || delta > 1.5 || Math.max(Math.abs(points[i][0]-anchor[0]),Math.abs(points[i-1][0]-anchor[0])) > 3) break;
    span += delta;
    n++;
  }
  return n >= 2 && span >= .5;
}
function crossingTime(points, gate, sign) {
  for (let j = 1; j < points.length; j++) {
    const [t,x] = points[j-1], [u,y] = points[j];
    if (sign*(x-gate)<0 && sign*(y-gate)>=0) return t+(u-t)*(gate-x)/(y-x);
  }
  return null;
}
function positionError(curve, hidden) {
  let j = 1, sum = 0;
  for (const [t,x] of hidden) {
    while (j < curve.length-1 && curve[j][0] < t) j++;
    const [a,b] = curve[j-1], [c,d] = curve[j];
    assert(t>=a && t<=c && c>a);
    sum += Math.abs(b+(d-b)*(t-a)/(c-a)-x);
  }
  return sum / hidden.length;
}

function trial(snapshot, site, up, down, direction, tracks, tally, onCorrect, selectPaths) {
  const sign = direction==='eastbound' ? 1 : -1;
  const gate = site.station_m-sign*10;
  const left = [], right = [], references = new Map();
  for (const tr of tracks) {
    const p = tr.points;
    // Use contiguous flanks only. Keep one-sided tracks as real competitors.
    let i=0, j=p.length;
    while (i<p.length && sign*(p[i][1]-gate)<=-maskWidth/2) i++;
    while (j>i && sign*(p[j-1][1]-gate)>=maskWidth/2) j--;
    const a=p.slice(0,i), b=p.slice(j);
    const leftOK=usableFlank(a,true), rightOK=usableFlank(b,false);
    if (leftOK) left.push({tr,points:a});
    if (rightOK) right.push({tr,points:b});
    if (leftOK && rightOK) references.set(tr, p.slice(i,j));
  }
  tally.eligible += references.size;
  if (!left.length || !right.length) return;
  left.sort((a,b)=>a.points.at(-1)[0]-b.points.at(-1)[0]);
  right.sort((a,b)=>a.points[0][0]-b.points[0][0]);
  const view = (s,flanks) => ({
    id:s.id, station_m:s.station_m, projection_bearing_deg:s.projection_bearing_deg,
    tracks:flanks.map(({tr,points})=>({direction,class_type:tr.class_type,points:points.map(p=>p.slice(0,2))}))
  });
  const views={sites:[view(up,left),view(down,right)],generated_at:1,transform_manifest:snapshot.transform_manifest};
  const layers={state:'ready',snapshot_generated_at:1,within_intersection:[],between_intersections:[]};
  const access=review(views,layers,inventory);
  const result=build(views,layers,{access,corridorRecovery:true});
  const paths=selectPaths?selectPaths(views,layers,access,result.paths):result.paths;
  const usedLeft=new Set(),usedRight=new Set();
  for (const path of paths) {
    const prov=path.endpoint_provenance;
    const a=prov.departure.source_fragment_indices[0], b=prov.arrival.source_fragment_indices[0];
    assert(!usedLeft.has(a) && !usedRight.has(b)); usedLeft.add(a); usedRight.add(b);
    tally.proposed++;
    const sameTrack=left[a].tr===right[b].tr;
    const hidden=references.get(left[a].tr);
    const referenceTime=hidden ? crossingTime(hidden,gate,sign) : null;
    const estimatedTime=crossingTime(path.points,gate,sign);
    assert(estimatedTime!==null);
    // For this departure, observed entry time and free-flow baseline are shared.
    // Thus the difference in stop times is exactly the difference in approach delays.
    if (referenceTime!==null && crossingTime(left[a].points,site.station_m-sign*70,sign)!==null) {
      tally.delayCases++;
      if (!sameTrack) tally.wrongDelayCases++;
      tally.sumAbsoluteDelayError+=Math.abs(estimatedTime-referenceTime);
    }
    if (!sameTrack) continue;
    assert(hidden); tally.correct++;
    if (hidden.length) {
      tally.positionCases++;
      const error=positionError(path.points,hidden);
      tally.sumPositionMAE += error;
      onCorrect?.(path,hidden,site.station_m,error);
    }
    // Both reference points bracketing the gate must have been withheld.
    if (referenceTime!==null) {
      tally.timed++;
      tally.sumAbsoluteSeconds += Math.abs(estimatedTime-referenceTime);
    }
  }
}

function runSiteTrials(snapshot,site,up,down,direction,{onCorrect,selectPaths,onTrial}={},tally=totals()) {
  const length=snapshot.end-snapshot.start, batches=Math.round(length/trialSeconds);
  const sign=direction==='eastbound'?1:-1;
  const groups=Array.from({length:batches},()=>[]);
  for (const tr of site.tracks) {
    if (tr.method || tr.direction!==direction || !vehicles.has(String(tr.class_type))) continue;
    const p=tr.points;
    if (p.length<3 || !p.every(([t,x],i)=>Number.isFinite(t)&&Number.isFinite(x)&&(!i ||
        (t>p[i-1][0] && t-p[i-1][0]<=1.5 && sign*(x-p[i-1][1])>=-.3)))) continue;
    const b=Math.floor(p[0][0]/trialSeconds);
    if (b<0 || b>=batches || p.at(-1)[0]>Math.min(length,(b+1)*trialSeconds)) continue;
    groups[b].push(tr);
  }
  for (const [batch,tracks] of groups.entries()) {
    const before=onTrial && {...tally};
    trial(snapshot,site,up,down,direction,tracks,tally,onCorrect,selectPaths);
    if(onTrial)onTrial({from:up.id,to:down.id,hour:1+Math.floor(batch*trialSeconds/3600),
      eligible:tally.eligible-before.eligible,proposed:tally.proposed-before.proposed,correct:tally.correct-before.correct});
  }
  return tally;
}

function verify(snapshot, {onCorrect,selectPaths,onTrial}={}) {
  const sites=snapshot.sites.slice().sort((a,b)=>a.station_m-b.station_m);
  if (sites.length!==inventory.sites.length || sites.some((s,i)=>s.id!==inventory.sites[i])) return null;
  const length=snapshot.end-snapshot.start;
  const batches=Math.round(length/trialSeconds);
  if (batches<1 || Math.abs(batches*trialSeconds-length)>.01) return null;
  const byDirection={eastbound:totals(),westbound:totals()};
  for (const [siteIndex,site] of sites.entries()) for (const direction of directions) {
    const sign=direction==='eastbound'?1:-1;
    // Exactly one block policy per source site/direction; the terminal uses its inbound block.
    const pairIndex=Math.max(0,Math.min(sites.length-2,direction==='eastbound'?siteIndex:siteIndex-1));
    const [up,down]=sign===1?sites.slice(pairIndex,pairIndex+2):sites.slice(pairIndex,pairIndex+2).reverse();
    runSiteTrials(snapshot,site,up,down,direction,{onCorrect,selectPaths,onTrial},byDirection[direction]);
  }
  return {protocol:'stop-line-mask-40m-v1',start:snapshot.start,end:snapshot.end,byDirection};
}
module.exports={verify,usableFlank,runSiteTrials};

if (require.main===module) {
  const fs=require('node:fs'), path=require('node:path');
  const {readHandoffs}=require('./verified_florida_handoffs.cjs');
  const {readVerified}=require('./audit_florida_shape_controls.cjs');
  const {gateRows}=require('./audit_florida_gate_bins.cjs');
  const refs=require('../docs/validation/florida-fifo-order.json').runs;
  const [frozen, auditDir, output]=process.argv.slice(2);
  if (!output) throw Error('Usage: node verify_florida_kpi_matches.cjs FROZEN_ROOT AUDITED_HOUR_DIR OUTPUT_JSON');
  const windows=[
    [path.join(frozen,'20261113T140000Z'),1794571200],
    [path.join(frozen,'20261113T230000Z'),1794603600],
    [auditDir,1796355351.4130719]
  ];
  const runs=windows.map(([dir,start])=>{
    const ref=refs.find(r=>r.start===start);
    const replay=readHandoffs(dir,ref);
    const {snapshot,assigned}=replay;
    const rows=gateRows(replay);
    const gateTiming={};
    for(const direction of directions){
      const totals={crossings:0,fiveMinute:0,oneSecond:0};
      for(const row of rows.filter(r=>r.direction===direction)){
        totals.crossings+=row.interior;
        for(const key of ['fiveMinute','oneSecond'])totals[key]+=row[key].anchors+row[key].envelope;
      }
      gateTiming[direction]=totals;
    }
    const generation=readVerified(path.join(dir,'reconstruction.json'),ref.reconstruction_sha256).data.generated_at;
    return {...verify(snapshot), token:[ref.end,generation], snapshotSha256:ref.snapshot_sha256,
      reconstructionSha256:ref.reconstruction_sha256,
      gateTiming,checkedMapLinks:Object.fromEntries(directions.map(d=>[d,assigned.paths.filter(p=>p.direction===d).length]))};
  });
  fs.writeFileSync(output,JSON.stringify(runs,null,2)+'\n');
}
