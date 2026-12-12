'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {review} = require('../dashboard/static/florida-access.js');
const {build} = require('../dashboard/static/uncertain-connections.js');
const inventory = require('../dashboard/static/sr436-access.json');

function readVerified(file, expected) {
  const bytes = fs.readFileSync(file);
  const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
  if (expected) assert.equal(sha256, expected, file);
  return {data: JSON.parse(bytes), sha256};
}

function measured(shape) {
  return shape?.samples >= 3 && Number.isFinite(shape.length_m) && shape.length_m > 0 &&
    Number.isFinite(shape.width_m) && shape.width_m > 0;
}

function agrees(a, b, length, width) {
  return Math.abs(a.length_m - b.length_m) <= length && Math.abs(a.width_m - b.width_m) <= width;
}

// Index each side by temporal quantile within the stratum, without replacement.
function rankPairs(early, late) {
  const ordered = list => [...list].sort((a, b) => a.departure - b.departure ||
    a.arrival - b.arrival || a.departureIndex - b.departureIndex);
  const donors = ordered(early), targets = ordered(late);
  const n = Math.min(donors.length, targets.length);
  const at = (list, i) => list[Math.floor((i + 0.5) * list.length / n)];
  return Array.from({length: n}, (_, i) => [at(donors, i), at(targets, i)]);
}

function scoreHour(proposals, start) {
  const groups = new Map();
  const row = {donors: 0, targets: 0, paired: 0, clockExcluded: 0, complete: 0, broadOriginal: 0,
    broadDecoy: 0, strictOriginal: 0, strictDecoy: 0, strictBoth: 0};
  for (const p of proposals) {
    const minute = (p.departure - start) / 60, end = (p.arrival - start) / 60;
    let slot;
    if (minute >= 0 && end < 20) slot = 'donors';
    else if (minute >= 30 && end < 50) slot = 'targets';
    else continue;
    const key = JSON.stringify([p.upClass, p.downClass, p.exposure]);
    if (!groups.has(key)) groups.set(key, {donors: [], targets: []});
    groups.get(key)[slot].push(p);
    row[slot]++;
  }
  for (const {donors, targets} of groups.values()) {
    for (const [donor, target] of rankPairs(donors, targets)) {
      assert(target.departure - donor.arrival >= 600);
      row.paired++;
      if (!Number.isFinite(target.receiptDeparture) || !Number.isFinite(donor.receiptArrival) ||
          target.receiptDeparture - donor.receiptArrival < 300) {
        row.clockExcluded++;
        continue;
      }
      const a = target.departureShape, b = target.arrivalShape, other = donor.arrivalShape;
      if (![a, b, other].every(measured)) continue;
      row.complete++;
      row.broadOriginal += agrees(a, b, 1, 0.4);
      row.broadDecoy += agrees(a, other, 1, 0.4);
      const original = agrees(a, b, 0.5, 0.2), decoy = agrees(a, other, 0.5, 0.2);
      row.strictOriginal += original;
      row.strictDecoy += decoy;
      row.strictBoth += original && decoy;
    }
  }
  return row;
}

function evaluate(label, snapFile, layersFile, checksums) {
  const snap = readVerified(snapFile, checksums['snapshot.json']);
  const layers = readVerified(layersFile, checksums['reconstruction.json']);
  const s = snap.data, l = layers.data;
  assert(s.transform_manifest && l.state === 'ready');
  assert.equal(l.snapshot_generated_at, s.generated_at);
  assert.equal(l.start, s.start);
  assert.equal(l.end, s.end);
  const hours = (s.end - s.start) / 3600;
  assert(Number.isInteger(hours) && hours >= 1);
  const access = review(s, l, inventory);
  const assigned = build(s, l, {access, corridorRecovery: true});
  const sites = new Map(s.sites.map(site => [site.id, site]));
  const blocks = new Map(assigned.links.map(link => [link.sites.join('|'), []]));
  assert.equal(blocks.size, 12);
  const reserved = {departure: new Set(), arrival: new Set()};
  for (const p of assigned.paths) {
    function source(side, site, i) {
      const index = p.endpoint_provenance[side].source_fragment_indices[0];
      const key = site + '|' + index;
      assert(!reserved[side].has(key) && !access.blocked[side].has(key));
      reserved[side].add(key);
      const tr = sites.get(site).tracks[index];
      assert.equal(tr.direction, p.direction);
      assert.deepEqual(tr.points.at(i).slice(0, 2), p.points.at(i === -1 ? 0 : -1).slice(0, 2));
      return {tr, index};
    }
    const up = source('departure', p.sites[0], -1), down = source('arrival', p.sites[1], 0);
    const departure = s.start + up.tr.points.at(-1)[0], arrival = s.start + down.tr.points[0][0];
    assert(departure < arrival);
    blocks.get(p.sites.join('|')).push({departure, arrival, departureIndex: up.index,
      receiptDeparture: up.tr.original_receipt_end ?? up.tr.receipt_end,
      receiptArrival: down.tr.original_receipt_start ?? down.tr.receipt_start,
      exposure: p.review.accessExposure, upClass: up.tr.class_type, downClass: down.tr.class_type,
      departureShape: up.tr.shape_end, arrivalShape: down.tr.shape_start});
  }
  const rows = [];
  for (let hour = 0; hour < hours; hour++) {
    for (const link of assigned.links) {
      const [up, down] = link.sites;
      assert.equal(inventory.sites.indexOf(down) - inventory.sites.indexOf(up),
        link.direction === 'eastbound' ? 1 : -1);
      const block = [up, down].map(id => sites.get(id).name.split(' &')[0]).join(' → ');
      rows.push({hour: hour + 1, direction: link.direction, block,
        ...scoreHour(blocks.get(link.sites.join('|')), s.start + hour * 3600)});
    }
  }
  return {label, start: s.start, end: s.end, paths: assigned.paths.length,
    snapshot_sha256: snap.sha256, reconstruction_sha256: layers.sha256, rows};
}

function main(args) {
  const [archive, output, extraSnapshot, extraLayers] = args;
  if (!archive || !output || Boolean(extraSnapshot) !== Boolean(extraLayers))
    throw Error('Usage: node scripts/audit_florida_shape_controls.cjs FROZEN_ROOT OUTPUT [LATER_SNAPSHOT LATER_LAYERS]');
  const runs = [];
  for (const [label, id] of [['Nov 13 AM', '20261113T140000Z'], ['Nov 13 PM', '20261113T230000Z'],
    ['Nov 24 transfer', '20261124T194525Z']]) {
    const dir = path.join(archive, id);
    const m = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json')));
    assert(m.checksums['snapshot.json'] && m.checksums['reconstruction.json']);
    runs.push(evaluate(label, path.join(dir, 'snapshot.json'), path.join(dir, 'reconstruction.json'), m.checksums));
  }
  if (extraSnapshot) runs.push(evaluate('Later transfer', extraSnapshot, extraLayers, {}));
  for (let i = 1; i < runs.length; i++) assert(runs[i].start >= runs[i - 1].end);
  fs.writeFileSync(output, JSON.stringify({runs}, null, 2) + '\n');
}

if (require.main === module) main(process.argv.slice(2));
module.exports = {rankPairs, scoreHour, readVerified};
