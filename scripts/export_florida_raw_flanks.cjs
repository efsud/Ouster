'use strict';
// Local inputs for the raw-position audit. Contains sensor-local identifiers.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const {mouthRanges} = require('../dashboard/static/florida-access.js');
const inventory = require('../dashboard/static/sr436-access.json');
const refs = require('../docs/validation/florida-shape-controls.json').runs;

function exportPeak(root, peak, output, extraArchive) {
  const ids = ['20261113T140000Z', '20261113T230000Z', '20261124T194525Z'];
  assert(Number.isInteger(peak) && peak >= 0 && peak <= ids.length);
  const later = peak === ids.length;
  assert.equal(Boolean(extraArchive), later);
  const transfer = peak >= 2;
  const dir = later ? extraArchive : path.join(root, 'data/frozen/florida', ids[peak]);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
  const ref = later ? {
    start:manifest.start, end:manifest.end,
    snapshot_sha256:manifest.checksums['snapshot.json'],
    reconstruction_sha256:manifest.checksums['reconstruction.json'],
  } : refs[peak];
  const {snapshot, assigned, sites} = readHandoffs(dir, ref, {corridorRecovery:!later});
  assert.equal(snapshot.geometry_version, 'inter-sensor-chord-v1');
  assert.equal(snapshot.time_basis, transfer ? 'receipt_debursted' : 'receipt');
  if(transfer) assert(snapshot.processing_interval_s >= 0.49);
  const devices = [...sites.values()].map(s => ({
    id:s.id, name:s.name, station_m:s.station_m, projection_bearing_deg:s.projection_bearing_deg,
    transform:snapshot.transform_manifest.sites[s.id], endpoints:[],
  }));
  for(const s of devices){
    const recorded = sites.get(s.id);
    if (transfer) {
      const sealed = manifest.sites.find(site => site.site === s.id);
      assert.equal(recorded.raw_frames, sealed.snapshot_raw_frames);
      Object.assign(s, {
        expectedReceipts: recorded.raw_frames, plottedFrames: recorded.frames,
        cutoff: recorded.last_receipt, clockAudit: recorded.clock_audit,
        moderateClock: snapshot.moderate_timing_sites.includes(s.id),
      });
    } else {
      const source = manifest.derived_from.counts[s.id];
      assert.equal(recorded.raw_frames, source.sampled);
      s.expectedReceipts = source.received;
      s.expectedSampled = source.sampled;
      s.sampleMinimumSpacing = manifest.derived_from.sample_minimum_receipt_spacing_s;
      assert(s.sampleMinimumSpacing > 0.02);
    }
  }
  const byId = new Map(devices.map(s => [s.id,s]));
  const ranges = new Map(assigned.links.map(link => {
    const [up, down] = link.sites.map(id => sites.get(id));
    const bounds = mouthRanges(snapshot, inventory, up, down, link.direction).map(m => [m.low, m.high]);
    assert(bounds.every(pair => pair.every(Number.isFinite)));
    return [link.sites.join('|'), bounds];
  }));
  for (const p of assigned.paths) {
    const times = [p.points[0][0],p.points.at(-1)[0]];
    const hour = Math.min(1,Math.floor(times[1]/3600));
    for (const [index,side] of ['departure','arrival'].entries()) {
      const tr = sites.get(p.sites[index]).tracks[p.endpoint_provenance[side].source_fragment_indices[0]];
      assert.deepEqual(tr.source_key,p.endpoint_provenance[side].source_key);
      const departure = index === 0;
      const clock = tr[departure ? 'original_receipt_end':'original_receipt_start'];
      const displayClock = transfer ? tr[departure ? 'receipt_end' : 'receipt_start'] : clock;
      assert(Math.abs(displayClock-snapshot.start-times[index]) < 0.00501);
      const points = departure ? tr.points.slice(-9).reverse() : tr.points.slice(0,9);
      byId.get(p.sites[index]).endpoints.push({
        indices:['departure','arrival'].map(k => p.endpoint_provenance[k].source_fragment_indices[0]),
        key:tr.source_key.slice(0,2), side, hour, direction:p.direction, block:p.sites.join('|'),
        accessRanges:ranges.get(p.sites.join('|')),
        ...(transfer ? {displayClock, half:Math.floor(times[1] / 1800)} : {}),
        clock, flank:points.map(v => v.slice(0,2)), curve:p.points.map(v => v.slice(0,2)),
      });
    }
  }
  fs.writeFileSync(output,JSON.stringify({
    start:snapshot.start,end:snapshot.end, capture:transfer ? path.basename(dir) : manifest.derived_from.capture,
    ...(transfer ? {processingInterval:snapshot.processing_interval_s} : {}),ref:{
      snapshot:ref.snapshot_sha256,reconstruction:ref.reconstruction_sha256,
    }, devices,
  }),{mode:0o600,flag:'wx'});
}
if(require.main===module)exportPeak(process.argv[2],Number(process.argv[3]),process.argv[4],process.argv[5]);
