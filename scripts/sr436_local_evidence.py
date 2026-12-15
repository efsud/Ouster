"""Observed westbound distances and speeds for Hattaway and Plaza, read-only."""
import argparse
from contextlib import closing
import json
import math
import os
import sqlite3
from statistics import median, quantiles
import subprocess

from sr436_gate_scan import ROOT, SOURCES, VEHICLES, sites, roads, build, read_frame_window

DATA = ROOT/'data/mgctm'
DEST = DATA/'local-approaches'
GATES = (70, 50, 30)

# Ask the production event selector which single observed fragment supplied
# each downstream crossing. Fragment indices are local to the pipe.
JS = """
const {evaluate}=require('./scripts/florida_hour_kpis.cjs');
const {measure}=require('./scripts/palm_gate_measurements.cjs');
const s=JSON.parse(require('node:fs').readFileSync(0,'utf8')), dir='westbound';
const nodes=s.tracks.map((tr,id)=>({id,site:s.id,tr}));
const result={}, index=new Map(s.tracks.map((tr,i)=>[tr,i]));
for(const g of [70,50,30]){
  const chosen=new Map();
  const trace={wants:()=>true,selected(k,id,e,local,a,b){
    chosen.set(id,[index.get(local[0].p),e.ent,e.arrival,b?.index]);
  }};
  evaluate({sites:[s]},{nodes},{},false,null,3600,-g,null,trace);
  result[g]={rows:measure(s,dir,g,17.8816),events:[...chosen.values()].filter(
    ([i,t,u])=>Number.isFinite(u)&&u>=0&&u<3600)};
}
// Lock downstream detections to the exact 70 m reference fragments.
// Re-running the completeness tie-break at shorter gates can switch fragments.
const ids=result[70].events.map(([i])=>i);
const fixed=ids.map((i,id)=>({id,site:s.id,tr:s.tracks[i]}));
for(const g of [50,30]){
  const chosen=new Map();
  const trace={wants:()=>true,selected(k,id,e,local,a,b){
    chosen.set(id,[index.get(local[0].p),e.ent,e.arrival,b?.index]);
  }};
  evaluate({sites:[s]},{nodes:fixed},{},false,null,3600,-g,null,trace);
  const selected=new Map(result[g].events.map(x=>[x[0],x[2]]));
  const row=result[g];
  row.events=[...chosen.values()].filter(v=>Number.isFinite(v[2])&&v[2]>=0&&v[2]<3600);
  row.switched=row.events.filter(([i,t,u])=>selected.get(i)!==u).length;
  for(const r of row.rows){r.n=0;r.stop=0;r.seconds=0;r.delay=null;}
  for(const [i,t,u] of row.events){
    const r=row.rows[Math.floor(u/300)];
    r.stop++;
    if(Number.isFinite(t)&&t<=u){r.n++;r.seconds+=u-t-(g-10)/17.8816;}
  }
  for(const r of row.rows)if(r.n)r.delay=r.seconds/r.n;
}
process.stdout.write(JSON.stringify(result));
"""


def read(path):
    return json.loads(path.read_bytes())


def require(condition, message):
    if not condition:
        raise ValueError(message)


def extract(day, index, snapshot, db):
    ref = read(DATA/'gates-20261214'/f'{day}-{index}.json')
    inventory = sorted((s for s in sites() if s['region'] == 'Florida'),
                       key=lambda s: s['reference_location']['lng'])
    meta = inventory[index]
    sid = meta['id']
    original = next(s for s in snapshot['sites'] if s['id'] == sid)
    require(ref['id'] == sid and ref['start'] == snapshot['start'], 'Different gate archive')
    origin = snapshot['transform_manifest']['sites'][sid]['origin']
    bearing = original['projection_bearing_deg']
    segments, _ = roads(original, origin, -1)
    axes = {'version': 'gate-audit', 'sites': {sid: {'bearing_deg': bearing, 'segments_xy': segments}}}
    times = {}

    def observe(site, key, points):
        if key[2] in VEHICLES and points[0][1] > points[-1][1]:
            times[tuple(key), points[0][0], points[-1][0]] = [p[5] for p in points]

    def frames(conn, sensor, start, end, *args):
        return read_frame_window(conn, sensor, start, min(end, original['last_receipt']), *args)

    raw = build(db, inventory, snapshot['end'], track_observer=observe, only_sites={sid},
                road_axes=axes, processing_interval_s=snapshot['processing_interval_s'],
                observations_only=True, frame_reader=frames, time_basis=snapshot['time_basis'],
                moderate_timing_sites=snapshot['moderate_timing_sites'],
                retain_stationary_context=snapshot.get('stationary_context_enabled', False),
                merge_vehicle_classes=snapshot.get('merge_vehicle_classes', False),
                clock_reorder_s=snapshot.get('clock_reorder_limit_s', 0.))
    s = raw['sites'][0]
    require(raw['transform_manifest'] == snapshot['transform_manifest'] and
            s['raw_frames'] == ref['raw'] and s['frames'] == ref['processed'], 'Different frames or transform')
    tracks = [t for t in s['tracks'] if t['direction'] == 'westbound' and not t.get('method')
              and not t.get('stationary_context') and t['class_type'] in VEHICLES]
    payload = {k: s[k] for k in ('id', 'station_m', 'coverage')}
    payload['tracks'] = [{k: t[k] for k in ('direction', 'class_type', 'points', 'source_key')} for t in tracks]
    measures = json.loads(subprocess.check_output(['node', '-e', JS], input=json.dumps(payload).encode(), cwd=ROOT))
    require(measures['70']['rows'] == ref['directions']['westbound']['road']['rows'], '70 m reference changed')
    matched = {}
    paths = {}
    for g in GATES:
        results = measures[str(g)]
        events = results.pop('events')
        paths[g] = {tuple(tracks[i]['source_key'][:2]): (i, t, u, j) for i, t, u, j in events}
        matched[g] = {k for k, (_, t, u, _) in paths[g].items() if t is not None and t <= u}
        require(len(paths[g]) == len(events) == sum(r['stop'] for r in results['rows']), 'Duplicate downstream key')
        require(len(matched[g]) == sum(r['n'] for r in results['rows']), 'Traversal mismatch')
        require({k: r[2] for k, r in paths[g].items()} == {k: r[2] for k, r in paths[70].items()},
                'Downstream selection changed')
    require(matched[70] <= matched[50] <= matched[30], 'Lost original traversal at a shorter gate')
    evidence = dict(start=snapshot['start'], raw=ref['raw'], site=s['name'], gaps=len(s['receipt_gaps']),
                    gates={g: measures[str(g)]['rows'] for g in GATES},
                    switched={g: measures[str(g)]['switched'] for g in (50, 30)})
    if index == 1:
        # Search all raw lateral positions and eligible vehicle classes for
        # the same local keys, stopping at the observed downstream sample.
        ends = {}
        for key, (i, _, _, j) in paths[70].items():
            if key not in matched[70]:
                tr = tracks[i]
                ends[key] = times[tuple(tr['source_key']), tr['receipt_start'], tr['receipt_end']][j]
        highest = {}
        angle = math.radians(meta['preview_rotation_deg']-bearing)
        c, sn = math.cos(angle), math.sin(angle)*(-1 if meta.get('preview_mirror_y') else 1)
        n = 0
        for session, stamp, data in db.execute(
                'SELECT session,received,payload FROM frames WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                (sid, snapshot['start'], original['last_receipt'])):
            n += 1
            for o in json.loads(data)['frame'].get('objects', []):
                k = (session, str(o.get('id')))
                if k not in ends or stamp > ends[k] or str(o.get('classType')) not in VEHICLES:
                    continue
                x = c*float(o.get('centerX', 0))-sn*float(o.get('centerY', 0))
                if math.isfinite(x):
                    highest[k] = max(highest.get(k, -math.inf), x)
        require(n == ref['raw'] and len(highest) == len(ends), 'Missing raw data for downstream key')
        evidence.update(missing=len(ends), neverBeyond70=sum(x <= 70 for x in highest.values()),
                        medianMax=median(highest.values()),
                        maxBands=[sum(lo < x <= hi for x in highest.values()) for lo, hi in
                                  ((-math.inf, 30), (30, 50), (50, 70), (70, math.inf))])
    else:
        # Keep the signal clock fixed. Describe delay by the phase on entry.
        signals = (read(DATA/'phase-study-20261214/nov-signals.json') if day == 'nov' else
                   read(DATA/'westbound-replay/dec-arrivals.json')['signals'])
        phase = ''.join(color[1]*n for n, color in signals['sites'][4]['replay'])
        require(len(phase) == 3600 and signals['start'] == snapshot['start'], 'Signal clock mismatch')
        speed = []
        by_bin = [dict(green=0, redYellow=0, unknown=0, free=0, freeSeconds=0., slow=0) for _ in range(12)]
        for k in sorted(matched[70]):
            i, t, u, _ = paths[70][k]
            require(u > t >= 0, 'Unexpected time ordering')
            tr = tracks[i]
            row = by_bin[int(u//300)]
            state = phase[int(t)]
            row[{'G': 'green', '?': 'unknown'}.get(state, 'redYellow')] += 1
            if any(t <= p[0] <= u and p[2] <= 2.5 for p in tr['points']):
                row['slow'] += 1
            elif tr.get('movement', {}).get('movement') == 'EW' and set(phase[int(t):int(u)+1]) == {'G'}:
                row['free'] += 1
                row['freeSeconds'] += u-t
                speed.append(60/(u-t))
        cuts = quantiles(speed, n=100, method='inclusive')
        evidence.update(arrivals=by_bin, greenThrough=len(speed),
                        speed={str(p): cuts[p-1] for p in (25, 50, 75, 85)})
    return evidence


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', choices=SOURCES)
    day = parser.parse_args().day
    os.umask(0o077)
    DEST.mkdir(exist_ok=True)
    capture = SOURCES[day]
    snapshot = read(capture/'snapshot.json')
    with closing(sqlite3.connect((capture/'raw.sqlite3').as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        for i in (1, 4):
            target = DEST/f'{day}-{i}.json'
            if not target.exists():
                result = extract(day, i, snapshot, db)
                with target.with_suffix('.part').open('x') as f:
                    json.dump(result, f, allow_nan=False)
                target.with_suffix('.part').rename(target)
            saved = read(target)
            print(day, i, {k: v for k, v in saved.items() if k not in ('gates', 'arrivals')}, flush=True)
