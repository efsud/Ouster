'use strict';
// Run from the repository root. Only anonymous aggregate metrics leave this command.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const mean = values => values.reduce((s, x) => s + x, 0) / values.length;
const rounded = value => Number.isFinite(value) ? Number(value.toFixed(5)) : null;

function summarize(rows) {
  const objects = new Map();
  for (const row of rows) {
    const trials = objects.get(row.object) || new Map();
    const key = row.track + '|' + row.width;
    const copies = trials.get(key) || [];
    copies.push(row);
    trials.set(key, copies);
    objects.set(row.object, trials);
  }
  const baseline = [], candidate = [], changed = [];
  let appliedTrials = 0, uniqueTrials = 0;
  for (const trials of objects.values()) {
    const before = [], after = [];
    let applied = false;
    for (const copies of trials.values()) {
      uniqueTrials++;
      const used = copies.some(r => r.applied);
      if (used) { applied = true; appliedTrials++; }
      before.push(mean(copies.map(r => r.baseline)));
      after.push(mean(copies.map(r => r.candidate)));
    }
    const b = mean(before), c = mean(after);
    baseline.push(b); candidate.push(c);
    if (applied) changed.push(c - b);
  }
  function p95(a) {
    if (!a.length) return null;
    return rounded([...a].sort((x,y) => x-y)[Math.ceil(.95*a.length)-1]);
  }
  return {objects: objects.size, objects_with_candidate: changed.length, unique_mask_trials: uniqueTrials,
    trials_with_candidate: appliedTrials, baseline_mae_m: rounded(mean(baseline)), candidate_mae_m: rounded(mean(candidate)),
    delta_mae_m: rounded(mean(candidate) - mean(baseline)), baseline_p95_m: p95(baseline), candidate_p95_m: p95(candidate),
    delta_on_changed_objects_m: rounded(mean(changed)), improved_objects: changed.filter(d => d < -1e-8).length,
    worsened_objects: changed.filter(d => d > 1e-8).length};
}

function summarizeReport(file) {
  const report = JSON.parse(fs.readFileSync(file)), experiment = report.flank_shape;
  const source = fs.readFileSync(report.snapshot);
  assert.equal(createHash('sha256').update(source).digest('hex'), report.snapshot_sha256);
  const manifest = path.join(path.dirname(report.snapshot),'manifest.json');
  if (fs.existsSync(manifest)) {
    const frozen = JSON.parse(fs.readFileSync(manifest));
    assert.equal(frozen.checksums?.[path.basename(report.snapshot)] ?? frozen.snapshot_sha256, report.snapshot_sha256);
  }
  const sites = new Map(JSON.parse(source).sites.map(s => [s.id,s]));
  const rows = experiment.paired.map(row => {
    const track = sites.get(row.site).tracks[row.track];
    assert(!track.method && track.direction === row.direction && track.source_key?.length >= 2);
    return {...row,object:JSON.stringify([row.site,...track.source_key.slice(0,2)])};
  });
  const byDirection = {}, byBlock = {}, byWidth = {};
  for (const direction of ['eastbound','westbound']) {
    const selected = rows.filter(r => r.direction === direction);
    byDirection[direction] = summarize(selected);
    for (const block of new Set(report.rows.filter(r => r.direction === direction).map(r => r.link.join('>'))))
      byBlock[block] = summarize(selected.filter(r => r.block === block));
    byWidth[direction] = Object.fromEntries(report.widths_m.map(w => [w,summarize(selected.filter(r => r.width === w))]));
  }
  return {snapshot:report.snapshot, sha256:report.snapshot_sha256, start_utc:new Date(experiment.start_epoch*1000).toISOString(),
    end_utc:new Date(experiment.end_epoch*1000).toISOString(), source_plot_frames:experiment.frames_in_source,
    by_direction:byDirection, by_directed_block:byBlock, by_mask_width_m:byWidth};
}
if (require.main === module) {
  const files = process.argv.slice(2);
  assert.equal(files.length, 3, 'Expected three local reports in chronological order: AM, PM, later date');
  const periods = files.map(summarizeReport);
  for (let i = 0; i < periods.length; i++) {
    assert.equal(Object.keys(periods[i].by_directed_block).length, 12);
    if (i) assert(periods[i-1].end_utc < periods[i].start_utc);
  }
  console.log(JSON.stringify({design:'Fixed flank acceleration versus deployed shape; correctly matched single-sensor masks only.',
    masks_m:[5,15,40,80],periods},null,2));
}
module.exports = {summarize};
