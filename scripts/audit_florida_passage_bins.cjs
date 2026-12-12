'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {estimatedPositions} = require('../dashboard/static/westbound-motion.js');
const {gateTimes, classifyBin} = require('./audit_florida_gate_bins.cjs');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const {verify, runSiteTrials} = require('./verify_florida_kpi_matches.cjs');
const peakRefs = require('../docs/validation/florida-flank-holdback.json').runs.slice(0, 2);
const binSeconds = 5;
const bin = (epoch, t) => Math.floor((epoch + t) / binSeconds);

// Both bracketing positions must come from the hidden measurements. A small
// reversal back across the gate makes the passage ambiguous for this check.
function referenceBin(hidden, sign, gate, epoch) {
  if (hidden.length && sign*hidden[0][1] >= gate) {
    return {status:hidden.some(([,x])=>sign*x<gate)?'recrossed':'unbracketed'};
  }
  let crossing;
  for (let i = 1; i < hidden.length; i++) {
    const [t, x] = hidden[i-1], [u, y] = hidden[i];
    if (crossing && sign*y < gate) return {status:'recrossed'};
    if (sign*x < gate && sign*y >= gate) crossing = [t, u];
  }
  if (!crossing) return {status:'unbracketed'};
  const first=bin(epoch,crossing[0]), last=bin(epoch,crossing[1]);
  if (first !== last) return {status:'straddled', first, last};
  return {status:'resolved', bin:bin(epoch, crossing[1])};
}

function predict(p, epoch) {
  const sign = p.direction === 'eastbound' ? 1 : -1;
  const gate = sign*(p.points[0][1] + p.points.at(-1)[1])/2;
  const time = gateTimes(p.points, sign, gate).center;
  const range = estimatedPositions(p.points, p.direction);
  const state = range ? classifyBin(range, sign, gate, epoch, time, binSeconds) : 'missing';
  return {sign, gate, bin:bin(epoch, time), supported:state==='anchors' || state==='envelope', state};
}

const counts = () => ({withInterior:0, calibrationExcluded:0, unbracketed:0, recrossed:0,
  straddled:0, straddledIssued:0, straddledImpossible:0, straddledIssuedImpossible:0,
  resolved:0, correctBins:0, issued:0, correctIssued:0});
const mapCounts = () => ({proposed:0, anchors:0, envelope:0, unresolved:0, missing:0});

function study(snapshot, ref, field) {
  const sites = snapshot.sites.slice().sort((a,b)=>a.station_m-b.station_m);
  assert.equal(sites.length, 7);
  assert.equal(snapshot.start, ref.start);
  assert.equal(snapshot.end, ref.end);
  const hours = (ref.end-ref.start)/3600;
  assert.ok(Number.isInteger(hours));
  const rows = [], byKey = new Map();
  for (let i=1; i<sites.length; i++) {
    for (const direction of ['eastbound','westbound']) {
      const [up,down] = direction==='eastbound' ? [sites[i-1],sites[i]] : [sites[i],sites[i-1]];
      const block = [up,down].map(s=>s.name.split(' &')[0]).join(' → ');
      const perHour = Array.from({length:hours}, (_,j)=>({block,direction,hour:j+1,mask:counts(), field:field?mapCounts():null}));
      byKey.set(up.id+'|'+down.id, perHour);
      rows.push(...perHour);
    }
  }
  function rowOf(p) {
    const i = Math.min(hours-1, Math.floor(p.points.at(-1)[0]/3600));
    return byKey.get(p.sites.join('|'))[i];
  }
  for (const p of field?.paths ?? []) {
    const row = rowOf(p).field, prediction = predict(p, snapshot.start);
    row.proposed++;
    row[prediction.state]++;
  }
  function scorer(cohort) {
    return (p, hidden) => {
      const row = rowOf(p);
      const n = row[cohort] ??= counts();
      n.withInterior++;
      if (snapshot.start === peakRefs[0].start && p.points[0][0] < 1200) {
        n.calibrationExcluded++; return;
      }
      const prediction = predict(p, snapshot.start);
      const obs = referenceBin(hidden, prediction.sign, prediction.gate, snapshot.start);
      n[obs.status]++;
      if (obs.status === 'straddled') {
        const impossible=prediction.bin<obs.first || prediction.bin>obs.last;
        n.straddledIssued+=Number(prediction.supported);
        n.straddledImpossible+=Number(impossible);
        n.straddledIssuedImpossible+=Number(prediction.supported && impossible);
      }
      if (obs.status !== 'resolved') return;
      const correct = obs.bin === prediction.bin;
      n.correctBins += Number(correct);
      if (prediction.supported) {
        n.issued++;
        n.correctIssued += Number(correct);
      }
    };
  }
  const tested = verify(snapshot, {onCorrect:scorer('mask')});
  assert.ok(tested);
  for (const d of ['eastbound','westbound']) {
    const expected = tested.byDirection[d].positionCases;
    assert.equal(rows.filter(r=>r.direction===d).reduce((n,r)=>n+r.mask.withInterior,0), expected);
  }
  // Receiver-only surrogate for a policy with little local westbound visibility.
  const renaissance = sites.find(s=>s.id==='OBC-AG-SA-C251068');
  const hattaway = sites.find(s=>s.id==='OBC-AG-SA-C257223');
  runSiteTrials(snapshot,hattaway,renaissance,hattaway,'westbound',{onCorrect:scorer('receiverMask')});
  for (const row of rows) {
    for (const c of [row.mask,row.receiverMask].filter(Boolean)) {
      assert.equal(c.withInterior,c.calibrationExcluded+c.unbracketed+c.recrossed+c.straddled+c.resolved);
      assert(c.correctIssued<=c.issued && c.issued<=c.resolved);
      assert(c.correctIssued<=c.correctBins && c.issued-c.correctIssued<=c.resolved-c.correctBins);
    }
    if (row.field) assert.equal(row.field.proposed,row.field.anchors+row.field.envelope+row.field.unresolved+row.field.missing);
  }
  return {label:ref.label,start:ref.start,end:ref.end,snapshot_sha256:ref.snapshot_sha256,
    reconstruction_sha256:ref.reconstruction_sha256??null,rows:rows.sort((a,b)=>a.hour-b.hour)};
}

function main(root, output) {
  assert(root && output,'Usage: node scripts/audit_florida_passage_bins.cjs REPO NEW_OUTPUT');
  const dirs=['20261113T140000Z','20261113T230000Z'];
  const runs=peakRefs.map((ref,i)=>{
    const {snapshot,assigned}=readHandoffs(path.join(root,'data/frozen/florida',dirs[i]),ref);
    return study(snapshot,ref,assigned);
  });
  const ref={label:'Dec 8 evening',start:1796778060,end:1796781660,
    snapshot_sha256:'e3529d2c729a3bc40c74aa46d18ac74fa3fa5ba9c906b358efbe729ae1ba70f9'};
  const later=readVerified(path.join(root,'data/mgctm/validation-20261124-20261208T200100/check-snapshot.json'),ref.snapshot_sha256).data;
  assert(later.sites.every(s=>s.raw_frames>0 && s.frames>0));
  runs.push(study(later,ref,null));
  assert(runs.every((r,i)=>!i || r.start>=runs[i-1].end));
  fs.writeFileSync(output,JSON.stringify({method:'spatial_midpoint_5s_bins_v1',binSeconds,runs},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)main(...process.argv.slice(2));
module.exports={referenceBin,predict};
