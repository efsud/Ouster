'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {makeBlocks, collectBlockTrips, blockPeriod} = require('../../scripts/florida_spatial_kpis.cjs');

function network(eastLimit = 40) {
  const sites = [{id: 'east', station_m: 200}, {id: 'west', station_m: 0}];
  const attrs = Object.fromEntries(sites.flatMap(s =>
    ['eastbound', 'westbound'].map(d => [s.id + '|' + d, {
      covered: '1'.repeat(3600), mph: s.id === 'east' ? eastLimit : 40
    }])
  ));
  return makeBlocks({sites}, attrs);
}

function part(points, obs = true, direction = 'eastbound', fields = {}) {
  return {obs, p: {direction, points, ...fields}};
}

const departure = [[285, -10, 10], [287, 10, 10]];
const bridge = [[287, 10, 10], [297, 110, 10]];
const arrival = [[297, 110, 10], [299, 120, 2.5], [301, 140, 10]];
const complete = [part(departure), part(bridge, false), part(arrival)];
const period = (route, lo = 0, hi = 3600) => blockPeriod([route], lo, hi);

test('fractional crossings, truncated stopped seconds, and completion-bin assignment', () => {
  const blocks = network();
  collectBlockTrips(complete, blocks);
  const east = blocks[0].routes.eastbound, trip = east.trips[0];
  assert.equal(blocks[0].from, 'west');
  assert.equal(trip.finish, 300);
  assert.equal(trip.stopped, 2);
  assert.ok(Math.abs(trip.delay - (14 - 130 / (40 * .44704))) < 1e-10);
  assert.equal(trip.estimated, true);
  assert.equal(period(east, 0, 300).v.volume, null);
  assert.equal(period(east, 300, 600).v.volume, 12);
  assert.equal(period(east).estimated, 1);
});

test('retains observed traversals, filters discontinuities and never joins independent chains', () => {
  const blocks = network(), east = blocks[0].routes.eastbound;
  collectBlockTrips([part([[-1, -10, 20], [1, 10, 20]])], blocks);
  collectBlockTrips([part(arrival)], blocks);
  collectBlockTrips([part(departure), part(bridge), part(arrival)], blocks); // Observed data gap
  collectBlockTrips([part(departure), part([[287, 12, 10], [297, 110, 10]], false), part(arrival)], blocks);
  collectBlockTrips([part(departure), part([[288, 10, 10], [297, 110, 10]], false), part(arrival)], blocks);
  assert.equal(east.trips.length, 0);
  collectBlockTrips([part([[0, -10, 30], [2, 50, 30], [4, 110, 30], [5, 140, 30]])], blocks);
  assert.equal(period(east).samples, 1);
  assert.equal(period(east).estimated, 0);
});

test('unknown speeds and inconsistent mapped speed limits suppress only the dependent mean', () => {
  const blocks = network(45);
  collectBlockTrips([part(departure), part(bridge, false, 'eastbound', {speed_available: false}), part(arrival)], blocks);
  const r = period(blocks[0].routes.eastbound);
  assert.deepEqual(r.v, {volume: 1, control: null, stopped: null});
  assert.equal(r.stoppedN, 0);
});

test('pools both directions by trips; requires simultaneous reception for each direction', () => {
  const blocks = network(), {eastbound: east, westbound: west} = blocks[0].routes;
  collectBlockTrips(complete, blocks);
  const westPath = [[0, 210, 30], [2, 150, 30], [4, 90, 30], [5, 60, 30]];
  for (const shift of [0, 12]) {
    collectBlockTrips([part(westPath.map(([t, x, v]) => [t + shift, x, v]), true, 'westbound')], blocks);
  }
  const r = blockPeriod([east, west], 0, 3600);
  assert.equal(r.samples, 3);
  assert.equal(r.estimated, 1);
  assert.ok(Math.abs(r.v.stopped - 2 / 3) < 1e-9);
  east.covered = ['1'.repeat(300), '1'.repeat(240) + '0'.repeat(60)];
  assert.equal(period(east, 0, 300).v.volume, null); // Complete traversal belongs to the next bin
  west.covered = [...east.covered];
  assert.equal(period(west, 0, 300).samples, 2);
  west.covered[1] = '1'.repeat(239) + '0'.repeat(61);
  assert.equal(period(west, 0, 300).v.volume, null);
  west.covered = ['1'.repeat(240) + '0'.repeat(60), '0'.repeat(60) + '1'.repeat(240)];
  assert.equal(period(west, 0, 300).samples, 0);
});

test('live directional maps use context before the rolling interval without counting its volume', () => {
  const {calculate} = require('../../scripts/florida_hour_kpis.cjs');
  const points = [[295,-80,5],[297,-70,5],[299,-55,8],[301,-35,10],[303,-15,10],[305,5,10]];
  const track = {points, direction:'eastbound', class_type:'2', movement:{turn:'straight'}, source_key:['s','a','2']};
  const site = {id:'A',name:'A',station_m:0,tracks:[track]};
  const snap = {start:1200,end:1800,generated_at:1800,sites:[site]};
  const layer = {start:1200,end:1800,state:'ready',snapshot_generated_at:1800,generated_at:1810,
                 within_intersection:[],between_intersections:[]};
  const eligible = {lanes:2,mph:40,covered:'1'.repeat(600),states:'G'.repeat(600)};
  const ctx = {liveMap:true,token:[1800,1810],attrs:{'A|eastbound':eligible}};
  const result = calculate(snap,layer,ctx);
  assert.equal(result.start,1500);
  assert.equal(result.end,1800);
  for (const mode of ['inclusive','observed']) {
    const a = result.spatial[mode].sites.A;
    assert.deepEqual(Object.keys(a), ['eastbound','westbound']);
    assert.equal(a.eastbound.live.v.volume,0);
    assert.equal(a.eastbound.live.controlN,1);
    assert.equal(a.eastbound.live.v.aog,100);
    assert.equal(a.westbound.live.v.volume,null);
  }
  assert.equal(calculate(snap,layer,{...ctx,liveMap:false}),null);
  assert.equal(calculate(snap,layer,{...ctx,token:[1801,1810]}),null);
});
