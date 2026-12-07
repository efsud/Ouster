'use strict';
// Conditional sensitivity of gate event times on measured adjacent-gap proposals.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {estimatedPositions} = require('../dashboard/static/westbound-motion.js');
const {crossing} = require('./florida_hour_kpis.cjs');
const {review} = require('../dashboard/static/florida-access.js');
const {build} = require('../dashboard/static/uncertain-connections.js');
const inventory = require('../dashboard/static/sr436-access.json');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const reference = require('../docs/validation/florida-shape-controls.json').runs;

function gateTimes(points, sign, gate) {
  if (!(sign * points[0][1] < gate && gate < sign * points.at(-1)[1])) return null;
  for (let i = 1; i < points.length; i++) {
    const [t0, x0] = points[i-1], [t1, x1] = points[i];
    const t = crossing([t0, sign*x0], [t1, sign*x1], gate);
    if (t === null) continue;
    // The deployed center joins stored model samples linearly. Recover the
    // generating cubic (or constant-acceleration segment) from its derivatives.
    const dt=t1-t0, dx=sign*(x1-x0), v0=points[i-1][2], v1=points[i][2];
    const c2=3*dx-dt*(2*v0+v1), c3=dt*(v0+v1)-2*dx;
    let lo=0,hi=1;
    for (let j=0;j<42;j++) {
      const u=(lo+hi)/2, x=sign*x0+u*(dt*v0+u*(c2+u*c3));
      if (x<gate) lo=u; else hi=u;
    }
    return {center:t, curve:t0+hi*dt};
  }
  throw Error('Interior crossing missing from the displayed polyline');
}

// A forward trajectory must still be upstream at the left bin edge and
// already be downstream at the right edge. Test only those two boundaries.
// Equality inside a gap is inconclusive (a trajectory could dwell on the gate).
function classifyBin(range, sign, gate, epoch, center, seconds) {
  const lower = Math.floor((epoch+center)/seconds)*seconds-epoch, upper = lower+seconds;
  if (lower <= range.start && upper >= range.end) return 'anchors';
  const tolerance = 1e-7;
  if (lower > range.start) {
    const [lo, hi] = range.at(lower);
    if ((sign === 1 ? hi : -lo) >= gate-tolerance) return 'unresolved';
  }
  if (upper < range.end) {
    const [lo, hi] = range.at(upper);
    if ((sign === 1 ? lo : -hi) <= gate+tolerance) return 'unresolved';
  }
  return 'envelope';
}

function emptyRow(hour, direction, block) {
  const bins = () => ({anchors:0, envelope:0, unresolved:0});
  return {hour, direction, block, gaps:0, interior:0, missingRange:0, padded:0,
    fiveMinute:bins(), oneSecond:bins(), centerOutsideRange:0, curveOutsideRange:0,
    maxPositionExcessM:0, maxCurveShiftS:0, changedSecond:0, changedFiveMinute:0};
}

function evaluate(dir, ref) {
  const snapshot = readVerified(path.join(dir,'snapshot.json'), ref.snapshot_sha256).data;
  const layers = readVerified(path.join(dir,'reconstruction.json'), ref.reconstruction_sha256).data;
  assert.equal(layers.snapshot_generated_at,snapshot.generated_at);
  assert.equal(layers.state,'ready');
  assert(snapshot.transform_manifest);
  for (const k of ['start','end']) {
    assert.equal(snapshot[k],ref[k]);
    assert.equal(layers[k],ref[k]);
  }
  const access = review(snapshot,layers,inventory);
  const assigned = build(snapshot,layers,{access,corridorRecovery:true});
  assert.equal(assigned.paths.length,ref.paths);
  assert.equal(assigned.links.length,12);
  const sites = new Map(snapshot.sites.map(s=>[s.id,s]));
  const hours = (snapshot.end-snapshot.start)/3600;
  assert(Number.isInteger(hours) && hours>0);
  const rows = [];
  const byLink = new Map();
  for (const link of assigned.links) {
    const [from,to] = link.sites;
    assert.equal(inventory.sites.indexOf(to)-inventory.sites.indexOf(from),link.direction==='eastbound'?1:-1);
    const block = link.sites.map(id=>sites.get(id).name.split(' &')[0]).join(' → ');
    const hourly = Array.from({length:hours},(_,h)=>emptyRow(h+1,link.direction,block));
    byLink.set(link.sites.join('|'),hourly);
    rows.push(...hourly);
  }
  const used = {departure:new Set(),arrival:new Set()};
  for (const p of assigned.paths) {
    for (const [side,site,observed,end] of [
      ['departure',p.sites[0],-1,0],['arrival',p.sites[1],0,-1],
    ]) {
      const indices = p.endpoint_provenance[side].source_fragment_indices;
      assert.equal(indices.length,1);
      const tr = sites.get(site).tracks[indices[0]], key = site+'|'+indices[0];
      assert(!tr.method && !used[side].has(key) && !access.blocked[side].has(key));
      assert.equal(tr.direction,p.direction);
      assert.deepEqual(tr.points.at(observed).slice(0,2),p.points.at(end).slice(0,2));
      used[side].add(key);
    }
    const end = p.points.at(-1)[0];
    assert(p.points[0][0]>=0 && end<=hours*3600);
    const row = byLink.get(p.sites.join('|'))[Math.min(hours-1,Math.floor(end/3600))];
    row.gaps++;
    const sign = p.direction==='eastbound'?1:-1;
    const gate = sign*sites.get(p.sites[1]).station_m-70;
    const times = gateTimes(p.points,sign,gate);
    if (times===null) continue;
    row.interior++;
    const range = estimatedPositions(p.points,p.direction);
    if (!range) { row.missingRange++; continue; }
    if (range.padding>0) row.padded++;
    const excess = time => {
      const [lo,hi] = range.at(time);
      return Math.max(0,lo-sign*gate,sign*gate-hi);
    };
    const discrepancy=excess(times.center);
    if (discrepancy>1e-7) row.centerOutsideRange++;
    if (excess(times.curve)>1e-7) row.curveOutsideRange++;
    row.maxPositionExcessM=Math.max(row.maxPositionExcessM,discrepancy);
    row.maxCurveShiftS=Math.max(row.maxCurveShiftS,Math.abs(times.center-times.curve));
    for (const [seconds,name,changed] of [[300,'fiveMinute','changedFiveMinute'],[1,'oneSecond','changedSecond']]) {
      const status=classifyBin(range,sign,gate,snapshot.start,times.center,seconds);
      row[name][status]++;
      if (Math.floor((snapshot.start+times.center)/seconds)!==Math.floor((snapshot.start+times.curve)/seconds)) {
        row[changed]++;
        assert.equal(status,'unresolved');
      }
    }
  }
  for (const row of rows) for (const group of [row.oneSecond,row.fiveMinute]) {
    assert.equal(row.interior,row.missingRange+group.anchors+group.envelope+group.unresolved);
  }
  return {label:ref.label,start:ref.start,end:ref.end,
    snapshot_sha256:ref.snapshot_sha256,reconstruction_sha256:ref.reconstruction_sha256,
    rows:rows.sort((a,b)=>a.hour-b.hour)};
}

function main(args) {
  if (args.length!==3) throw Error('Usage: node scripts/audit_florida_gate_bins.cjs FROZEN_ROOT DEC3_PINNED_DIRECTORY OUTPUT_JSON');
  const [frozen,later,output] = args;
  const dirs = ['20261113T140000Z','20261113T230000Z','20261124T194525Z'].map(id=>path.join(frozen,id));
  const runs = [...dirs,later].map((dir,i)=>{
    const ref=reference[i];
    if(i) assert(ref.start>=reference[i-1].end);
    return evaluate(dir,ref);
  });
  fs.writeFileSync(output,JSON.stringify({method:'downstream_entry_bin_envelope_v1',runs},null,2)+'\n');
}
if (require.main===module) main(process.argv.slice(2));
module.exports={gateTimes,classifyBin};
