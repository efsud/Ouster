'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const archived = require('../docs/validation/florida-shape-controls.json').runs;

// Maximum number of existing assignments compatible with first-in, first-out.
// Sorting tied departures by arrival gives them their most favorable ordering.
// The upper bound search permits tied arrivals without inventing their order.
function fifoRetained(pairs) {
  const byDeparture = [...pairs].sort((a,b) => a[0]-b[0] || a[1]-b[1]);
  const tails = [];
  for (const [,arrival] of byDeparture) {
    let lo = 0, hi = tails.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (tails[mid] <= arrival) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = arrival;
  }
  return tails.length;
}

// Locate each forward crossing once, bounded by two actual receipt timestamps.
// Keep one continuous run between gates and reject gaps, reversals of time,
// or multiple forward crossings. Interpolation is unnecessary for these bounds.
function gatePassage(track, site, snapshot) {
  if (track.method || track.stationary_context || track.timing_uncertain ||
      String(track.class_type) !== '2' || !Array.isArray(track.source_key) || track.source_key.length < 2 ||
      track.source_key.slice(0,2).some(x=>x==null || x==='') || !track.observed_class_counts ||
      Object.keys(track.observed_class_counts).some(k=>k!=='2') || !(track.observed_class_counts['2']>0)) return null;
  const pts = track.points, sign = track.direction === 'eastbound' ? 1 : -1;
  if (!['eastbound','westbound'].includes(track.direction) || !Array.isArray(pts) || pts.length < 2) return null;
  let receipt = track.original_receipt_offsets_s;
  if (!receipt && snapshot.time_basis === 'receipt') receipt = pts.map(p=>p[0]);
  if (!receipt || receipt.length !== pts.length || !Number.isFinite(track.original_receipt_start) ||
      !Number.isFinite(track.original_receipt_end) ||
      Math.abs(receipt[0] + snapshot.start - track.original_receipt_start) > 0.011 ||
      Math.abs(receipt.at(-1) + snapshot.start - track.original_receipt_end) > 0.011) return null;
  const gates = [-50, -20], crossings = [[], []];
  let lastBreak = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i-1], b = pts[i], left = receipt[i-1], right = receipt[i];
    if (![a[0],a[1],b[0],b[1],left,right].every(Number.isFinite) ||
        !(right>left && right-left<=1.5 && b[0]>a[0] && b[0]-a[0]<=1.5)) {
      lastBreak = i;
      continue;
    }
    const x = sign*(a[1]-site.station_m), y = sign*(b[1]-site.station_m);
    for (let g=0; g<2; g++) {
      if (x<gates[g] && gates[g]<=y) crossings[g].push({left,right,run:lastBreak,index:i});
    }
  }
  if (!crossings.every(list => list.length === 1)) return null;
  const first = crossings[0][0], second = crossings[1][0];
  if (first.run !== second.run || first.index > second.index) return null;
  return {first,second,session:track.source_key[0],key:JSON.stringify(track.source_key.slice(0,2))};
}

function localOrder(passages) {
  const out = {passages:passages.length, nearby:0, same:0, reversed:0, unresolved:0};
  const midpoint = p => (p.first.left+p.first.right)/2;
  const sessions = new Map();
  for (const p of passages) {
    if (!sessions.has(p.session)) sessions.set(p.session,[]);
    sessions.get(p.session).push(p);
  }
  for (const group of sessions.values()) {
    // Drop comparisons at tied upstream midpoints: no arbitrary choice of
    // neighbor at either side of a tied group should count as a resolved pair.
    group.sort((a,b)=>midpoint(a)-midpoint(b));
    for (let i=1; i<group.length; i++) {
      const a=group[i-1], b=group[i];
      if (midpoint(b)-midpoint(a)>5) continue;
      out.nearby++;
      const tied=(i>=2 && midpoint(group[i-2])===midpoint(a)) ||
        midpoint(a)===midpoint(b) || (i+1<group.length && midpoint(b)===midpoint(group[i+1]));
      if (tied || b.first.left-a.first.right<0.5) out.unresolved++;
      else if (b.second.left-a.second.right>=0.5) out.same++;
      else if (a.second.left-b.second.right>=0.5) out.reversed++;
      else out.unresolved++;
    }
  }
  assert.equal(out.nearby,out.same+out.reversed+out.unresolved);
  return out;
}

function evaluate(dir,ref) {
  const {snapshot,assigned,sites,hours}=readHandoffs(dir,ref);
  const groups = new Map(assigned.links.map(link=>[link.sites.join('|'),Array.from({length:hours},()=>[])]));
  for (const p of assigned.paths) {
    const departure=p.points[0][0],arrival=p.points.at(-1)[0];
    const hour=Math.min(hours-1,Math.floor(arrival/3600));
    groups.get(p.sites.join('|'))[hour].push([departure,arrival]);
  }
  const rows=[];
  for (const link of assigned.links) {
    const [up,down]=link.sites.map(id=>sites.get(id));
    const perVehicle=new Map();
    for (const tr of down.tracks) {
      if (tr.direction!==link.direction) continue;
      const result=gatePassage(tr,down,snapshot);
      if (result) perVehicle.set(result.key, perVehicle.has(result.key) ? null : result);
    }
    const local = Array.from({length:hours},()=>[]);
    for (const pass of perVehicle.values()) {
      if (!pass || pass.first.left<0 || pass.second.right>=hours*3600) continue;
      const hour=Math.floor(pass.first.left/3600);
      if (Math.floor(pass.second.right/3600)===hour) local[hour].push(pass);
    }
    groups.get(link.sites.join('|')).forEach((pairs,i)=>{
      const kept=fifoRetained(pairs);
      rows.push({hour:i+1,direction:link.direction,block:up.name.split(' &')[0]+' → '+down.name.split(' &')[0],
        assigned:pairs.length,maxFifoRetained:kept,minRemoved:pairs.length-kept,local:localOrder(local[i])});
    });
  }
  rows.sort((a,b)=>a.hour-b.hour);
  assert.equal(rows.reduce((n,row)=>n+row.assigned,0),assigned.paths.length);
  return {label:ref.label,start:ref.start,end:ref.end,snapshot_sha256:ref.snapshot_sha256,
    reconstruction_sha256:ref.reconstruction_sha256,time_basis:snapshot.time_basis,
    raw_frames_by_site:snapshot.sites.map(s=>({site:s.name,frames:s.raw_frames})),rows};
}

function main(args) {
  assert.equal(args.length,4,'Usage: node scripts/audit_florida_fifo.cjs FROZEN_ROOT DEC3_PIN DEC7_PIN OUTPUT');
  const [frozen,dec3,dec7,output]=args;
  const dirs=['20261113T140000Z','20261113T230000Z','20261124T194525Z'].map(id=>path.join(frozen,id));
  const refs=[...archived,{label:'Dec 7 transfer',start:1796648139.521684,end:1796651739.521684,
    snapshot_sha256:'12126e9a0d6ca1dfe1a1e703e951cda9d434c33f48ab305b849aec837dd08a6a',
    reconstruction_sha256:'37552f585c7a6d71e9ea7c92b59c7be40fa401d389811dff4a8f18f753239426'}];
  const runs=[...dirs,dec3,dec7].map((dir,i)=>{
    if (i) assert(refs[i].start>=refs[i-1].end);
    return evaluate(dir,refs[i]);
  });
  fs.writeFileSync(output,JSON.stringify({method:'tie_aware_endpoint_fifo_v1',runs},null,2)+'\n');
}
if (require.main===module) main(process.argv.slice(2));
module.exports={fifoRetained,gatePassage,localOrder};
