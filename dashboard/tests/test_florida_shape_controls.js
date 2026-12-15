'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const {rankPairs, scoreHour} = require('../../scripts/audit_florida_shape_controls.cjs');

const epoch = 1794571200;
const shape = {length_m: 4.5, width_m: 2, samples: 5};
function proposal(seconds, arrivalShape = shape) {
  const departure = epoch + seconds;
  return {departure, arrival: departure + 4, receiptDeparture: departure, receiptArrival: departure + 4,
    departureIndex: seconds, upClass: 2, downClass: 2, exposure: 'clear', departureShape: shape, arrivalShape};
}

test('fixed shape rules discriminate only when the sampled dimensions support it', () => {
  const original = proposal(1900);
  const wrong = proposal(120, {...shape, length_m: 5.25});
  const row = scoreHour([wrong, original], epoch);
  assert.equal(row.complete, 1);
  assert.deepEqual([row.broadOriginal, row.broadDecoy, row.strictOriginal, row.strictDecoy], [1, 1, 1, 0]);
  assert.equal(scoreHour([proposal(120), original], epoch).strictBoth, 1);
});

test('rank sampling uses each endpoint at most once and is independent of ingestion order', () => {
  const a = [80, 100, 300, 450, 560].map(t => proposal(t)), b = [1920, 2000].map(t => proposal(t));
  assert.deepEqual(rankPairs(a, b), [[a[1], b[0]], [a[3], b[1]]]);
  assert.deepEqual(rankPairs(a.reverse(), b.reverse()), [[a[3], b[1]], [a[1], b[0]]]);
  assert.deepEqual(rankPairs([], b), []);
});

test('windows exclude straddling events and donors must match class and mapped-access stratum', () => {
  const rows = [proposal(1198), proposal(1700), proposal(2998), proposal(1900),
    {...proposal(300), exposure: 'near_mouth'}, {...proposal(400), downClass: 3}];
  const x = scoreHour(rows, epoch);
  assert.deepEqual([x.donors, x.targets, x.paired], [2, 1, 0]);
});

test('unconfirmed receipt chronology or incomplete shape is excluded from both denominators', () => {
  for (const receiptArrival of [null, epoch + 1850]) {
    const row = scoreHour([{...proposal(100), receiptArrival}, proposal(1900)], epoch);
    assert.deepEqual([row.paired, row.clockExcluded, row.complete], [1, 1, 0]);
  }
  for (const bad of [undefined, {...shape, samples: 2}, {...shape, width_m: 0}]) {
    const row = scoreHour([{...proposal(100), arrivalShape: bad}, proposal(1900)], epoch);
    assert.deepEqual([row.paired, row.clockExcluded, row.complete], [1, 0, 0]);
  }
});
