"""November Plaza observations by completion interval and phase on entry.

Keep a single measured fragment at all four planes. Return aggregate timing
diagnostics only. The directional assignment of phase 2 remains an assumption.
"""
from contextlib import closing
import fcntl
import hashlib
import json
import math
import os
import sqlite3
import subprocess

from sr436_hattaway_cohorts import OUTPUT, SPEED, fixed_crossings
from sr436_local_evidence import (DATA, DEST, GATES, JS, ROOT, SOURCES, VEHICLES,
                                  build, read, read_frame_window, require, roads, sites)

SITE = 'OBC-AG-SA-C257227'
REFERENCE = DEST/'nov-4.json'
SIGNALS = DATA/'phase-study-20261214/nov-signals.json'
TARGET = OUTPUT/'nov-plaza-traversals.json'
STATES = ('green', 'redYellow', 'unknown')
DISTANCES = (70, 50, 30, 10)
# This second selector measures all upstream entries, including those without
# a downstream observation. No measured internal arrival is used as CTM demand.
ALL_ENTRIES = """
const {evaluate}=require('./scripts/florida_hour_kpis.cjs');
const s=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const nodes=s.tracks.map((tr,id)=>({id,site:s.id,tr}));
const output=Array(720).fill(0);
evaluate({sites:[s]},{nodes},{},false,null,3600,-70,(_,id,t)=>{
  if(t>=0&&t<3600)output[Math.floor(t/5)]++;
});
process.stdout.write(JSON.stringify(output));
"""


def load_observations():
    archive = SOURCES['nov']
    snapshot = read(archive/'snapshot.json')
    prior = read(REFERENCE)
    gate = read(DATA/'gates-20261214/nov-4.json')
    require(gate['id'] == SITE and gate['start'] == prior['start'] == snapshot['start'],
            'Unexpected site or recording')
    sensor = next(s for s in snapshot['sites'] if s['id'] == SITE)
    origin = snapshot['transform_manifest']['sites'][SITE]['origin']
    segments, _ = roads(sensor, origin, -1)
    axes = {'version': 'gate-audit', 'sites': {SITE: {
        'bearing_deg': sensor['projection_bearing_deg'], 'segments_xy': segments}}}
    inventory = sorted((s for s in sites() if s['region'] == 'Florida'),
                       key=lambda s: s['reference_location']['lng'])

    def frames(conn, sid, start, end, *args):
        return read_frame_window(conn, sid, start, min(end, sensor['last_receipt']), *args)

    with closing(sqlite3.connect((archive/'raw.sqlite3').as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        view = build(db, inventory, snapshot['end'], only_sites={SITE}, observations_only=True,
                     road_axes=axes, frame_reader=frames, time_basis=snapshot['time_basis'],
                     processing_interval_s=snapshot['processing_interval_s'],
                     moderate_timing_sites=snapshot['moderate_timing_sites'],
                     retain_stationary_context=snapshot.get('stationary_context_enabled', False),
                     merge_vehicle_classes=snapshot.get('merge_vehicle_classes', False),
                     clock_reorder_s=snapshot.get('clock_reorder_limit_s', 0.))
    s = view['sites'][0]
    require(view['transform_manifest'] == snapshot['transform_manifest']
            and s['raw_frames'] == gate['raw'] and s['frames'] == gate['processed']
            and s['last_receipt'] == sensor['last_receipt'], 'Capture or geometry changed')
    tracks = [t for t in s['tracks'] if t['direction'] == 'westbound' and not t.get('method')
              and not t.get('stationary_context') and t['class_type'] in VEHICLES]
    payload = {k: s[k] for k in ('id', 'station_m', 'coverage')}
    payload['tracks'] = [{k: t[k] for k in ('direction', 'class_type', 'points', 'source_key')}
                         for t in tracks]
    raw = json.dumps(payload).encode()
    selected, counts = (json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT, input=raw))
                        for js in (JS, ALL_ENTRIES))
    for g in GATES:
        require(selected[str(g)]['rows'] == prior['gates'][str(g)], 'Archived sample changed')
    return tracks, selected, counts


def label(clock, second):
    if not 0 <= second < len(clock) or clock[second] == '?':
        return 'unknown'
    return 'green' if clock[second] == 'G' else 'redYellow'


def green_period(clock, second):
    """Require a known preceding non-green to identify a green onset."""
    if label(clock, second) != 'green':
        return None
    first = second
    while first > 0 and clock[first-1] == 'G':
        first -= 1
    if label(clock, first-1) == 'unknown':
        return 'unknownOnset'
    return 'firstFive' if second-first < 5 else 'later'


def empty():
    return dict(n=0, seconds=0., cellSeconds=[0., 0., 0.], slow=0, over10=0,
                excess=0., slowOver10=0, knownGreenThroughout=0, crossesBin=0)


def add(row, cells, slow, green, crosses):
    delay = sum(cells)
    row['n'] += 1
    row['seconds'] += delay
    row['slow'] += int(slow)
    row['over10'] += int(delay > 10)
    row['excess'] += max(0, delay-10)
    row['slowOver10'] += int(delay > 10 and slow)
    row['knownGreenThroughout'] += int(green)
    row['crossesBin'] += int(crosses)
    for j, x in enumerate(cells):
        row['cellSeconds'][j] += x


def observed_bins(tracks, selected, clock):
    def table(keys):
        return {k: empty() for k in keys}
    rows = [dict(all=empty(), byState=table(STATES),
                 greenAge=table(('firstFive', 'later', 'unknownOnset')),
                 byMovement=table(('EW', 'ES', 'EN', 'NW', 'SW', 'unknown')),
                 transitions=table(('staysGreen', 'leavesGreen', 'gapDuringGreenEntry', 'noGreenEntry')),
                 earlier=table(STATES), later=table(STATES),
                 free=0, freeSeconds=0., stateMoves={}, exitStates=table(STATES))
            for _ in range(12)]
    five = [0]*720
    for idx, end, t in fixed_crossings(selected, tracks):
        if 70 not in t:
            continue
        start = t[70]
        t[10] = end
        require(0 <= start < end < 3600, 'Unexpected travel time')
        v = tracks[idx]
        points = v['points']
        movement = v.get('movement', {}).get('movement') or 'unknown'
        cells = [t[b]-t[a]-20/SPEED for a, b in zip(DISTANCES, DISTANCES[1:])]
        require(math.isclose(sum(cells), end-start-60/SPEED, abs_tol=1e-9), 'Cell times differ')
        slow = any(start <= p[0] <= end and p[2] <= 2.5 for p in points)
        i, j = int(start), int(end)
        state = label(clock, i)
        age = green_period(clock, i)
        seq = set(clock[i:j+1])
        green = seq == {'G'}
        change = ('noGreenEntry' if not age else 'staysGreen' if green else
                  'gapDuringGreenEntry' if '?' in seq else 'leavesGreen')
        row = rows[j//300]
        five[j//5] += 1
        if green and not slow and movement == 'EW':
            row['free'] += 1
            row['freeSeconds'] += end-start
        groups = [row['all'], row['byState'][state], row['byMovement'][movement],
                  row['transitions'][change], row['exitStates'][label(clock, j)],
                  row['earlier'][label(clock, i-1)], row['later'][label(clock, i+1)],
                  row['stateMoves'].setdefault(state+'_'+movement, empty())]
        if age:
            groups.append(row['greenAge'][age])
        for r in groups:
            add(r, cells, slow, green, i//300 != j//300)
    return rows, five


def check(result, ref):
    require(result['start'] == ref['start'] and len(result['rows']) == 12, 'Wrong recording')
    require(len(result['entries']) == len(result['completions']) == 720, 'Five-second coverage')
    for j, row in enumerate(result['rows']):
        base = row['all']
        prior = ref['gates']['70'][j]
        check_slice = slice(60*j, 60*(j+1))
        require(base['n'] == prior['n'] == sum(result['completions'][check_slice])
                and prior['count'] == sum(result['entries'][check_slice])
                and math.isclose(base['seconds'], prior['seconds'], abs_tol=1e-7), 'Traversal mismatch')
        a = ref['arrivals'][j]
        require(all(row['byState'][s]['n'] == a[s] for s in STATES)
                and row['free'] == a['free'] and base['slow'] == a['slow']
                and math.isclose(row['freeSeconds'], a['freeSeconds'], abs_tol=1e-7),
                'Signal state, free travel or speed count mismatch')
        for key in ('byState', 'byMovement', 'transitions', 'earlier', 'later',
                    'stateMoves', 'exitStates', 'greenAge'):
            cells = row[key].values()
            target = base if key != 'greenAge' else row['byState']['green']
            for field in ('n', 'seconds', 'slow', 'over10', 'excess', 'slowOver10',
                          'knownGreenThroughout', 'crossesBin'):
                require(math.isclose(sum(c[field] for c in cells), target[field], abs_tol=1e-7),
                        f'Inconsistent {key} {field}')
            for c in cells:
                require(math.isclose(sum(c['cellSeconds']), c['seconds'], abs_tol=1e-7),
                        'Cell decomposition lost delay')
    require(sum(x['free'] for x in result['rows']) == ref['greenThrough'], 'Free sample changed')


def hashes():
    return [hashlib.sha256(f.read_bytes()).hexdigest() for f in (REFERENCE, SIGNALS,
            ROOT/'scripts/sr436_local_evidence.py', ROOT/'scripts/sr436_hattaway_cohorts.py')]


def main():
    os.umask(0o077)
    OUTPUT.mkdir(exist_ok=True)
    with (OUTPUT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        prior = read(REFERENCE)
        if not TARGET.exists():
            signals = read(SIGNALS)
            clock = ''.join(color[1]*seconds for seconds, color in signals['sites'][4]['replay'])
            require(len(clock) == 3600 and set(clock) <= set('GRY?') and
                    prior['start'] == signals['start'], 'Unexpected signal clock')
            inputs = hashes()
            tracks, selected, counts = load_observations()
            rows, five = observed_bins(tracks, selected, clock)
            result = dict(version=1, start=prior['start'], source=inputs, rows=rows,
                          entries=counts, completions=five)
            check(result, prior)
            require(inputs == hashes(), 'Inputs changed mid-run')
            tmp = TARGET.with_suffix('.part')
            with tmp.open('x') as f:
                json.dump(result, f, allow_nan=False, separators=(',', ':'))
            tmp.rename(TARGET)
        result = read(TARGET)
        require(result['version'] == 1 and result['source'] == hashes(), 'Stale diagnostic')
        check(result, prior)
        print('Verified Plaza WB November reference, 12 bins, entries and completed observations',
              sum(result['entries']), sum(result['completions']))


if __name__ == '__main__':
    main()
