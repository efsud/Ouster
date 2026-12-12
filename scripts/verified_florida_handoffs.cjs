'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const {review} = require('../dashboard/static/florida-access.js');
const {build} = require('../dashboard/static/uncertain-connections.js');
const inventory = require('../dashboard/static/sr436-access.json');
const {readVerified} = require('./audit_florida_shape_controls.cjs');

// Replay the pinned production pairs before evaluating a diagnostic on them.
function readHandoffs(dir, ref, {corridorRecovery = true, onOverlapPool = null} = {}) {
  const snapshot = readVerified(path.join(dir, 'snapshot.json'), ref.snapshot_sha256).data;
  const layers = readVerified(path.join(dir, 'reconstruction.json'), ref.reconstruction_sha256).data;
  assert(snapshot.transform_manifest && layers.state === 'ready');
  assert.equal(layers.snapshot_generated_at, snapshot.generated_at);
  for (const k of ['start', 'end']) {
    assert.equal(snapshot[k], ref[k]);
    assert.equal(layers[k], ref[k]);
  }
  const hours = (snapshot.end - snapshot.start) / 3600;
  assert(Number.isInteger(hours) && hours > 0);
  const sites = new Map(snapshot.sites.map(site => [site.id, site]));
  assert.deepEqual(new Set(sites.keys()), new Set(inventory.sites));

  const access = review(snapshot, layers, inventory);
  const assigned = build(snapshot, layers, {access, corridorRecovery, onOverlapPool});
  if (ref.paths !== undefined) assert.equal(assigned.paths.length, ref.paths);
  const links = new Map();
  for (const link of assigned.links) {
    const [from, to] = link.sites;
    assert.equal(inventory.sites.indexOf(to) - inventory.sites.indexOf(from), link.direction === 'eastbound' ? 1 : -1);
    links.set(link.sites.join('|'),link.direction);
  }
  assert.equal(links.size, 12);
  assert.equal(assigned.links.length, 12);
  const used = {departure:new Set(), arrival:new Set()};
  for (const p of assigned.paths) {
    assert.equal(links.get(p.sites.join('|')),p.direction);
    assert(p.points[0][0] >= 0 && p.points[0][0] < p.points.at(-1)[0] && p.points.at(-1)[0] <= hours * 3600);
    for (const [side, site, observed, anchor] of [
      ['departure', p.sites[0], -1, 0], ['arrival', p.sites[1], 0, -1],
    ]) {
      const indices = p.endpoint_provenance[side].source_fragment_indices;
      assert.equal(indices.length, 1);
      const track = sites.get(site).tracks[indices[0]], key = site + '|' + indices[0];
      assert(!track.method && !used[side].has(key) && !access.blocked[side].has(key));
      assert.equal(track.direction, p.direction);
      assert.deepEqual(track.points.at(observed).slice(0, 2), p.points.at(anchor).slice(0, 2));
      used[side].add(key);
    }
  }
  return {snapshot, layers, access, assigned, sites, hours};
}

module.exports = {readHandoffs};
