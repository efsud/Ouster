"""Rebuild aggregate Boston westbound arrival times in the original local clock.
Only the private, binned demand and phase reports leave this process.
"""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import subprocess

from sr436_gate_scan import ROOT, SOURCES, roads, build, sites, read_frame_window, VEHICLES
from sr436_phase_evidence import audit_site, check

BASE = ROOT / 'data/mgctm'
DEST = BASE / 'westbound-replay'
DEC = BASE / 'accuracy-20261213'
BOSTON = 'OBC-AG-SA-C257206'


def load(path):
    return json.loads(path.read_bytes())


def arrivals(snapshot, folder):
    """Use the same transforms, frame cutoff, direction filter and KPI events as the gate audit."""
    site = next(s for s in snapshot['sites'] if s['id'] == BOSTON)
    origin = snapshot['transform_manifest']['sites'][BOSTON]['origin']
    segments, _ = roads(site, origin, -1)
    axes = {'version': 'gate-audit', 'sites': {BOSTON: {
        'bearing_deg': site['projection_bearing_deg'], 'segments_xy': segments}}}
    entries = sorted([s for s in sites() if s['region'] == 'Florida'],
                     key=lambda s: s['reference_location']['lng'])

    def reader(conn, sid, start, end, *args):
        return read_frame_window(conn, sid, start, min(end, site['last_receipt']), *args)

    with closing(sqlite3.connect((folder/'raw.sqlite3').as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        view = build(db, entries, snapshot['end'], road_axes=axes, time_basis=snapshot['time_basis'],
                     processing_interval_s=snapshot['processing_interval_s'],
                     moderate_timing_sites=snapshot['moderate_timing_sites'],
                     retain_stationary_context=snapshot.get('stationary_context_enabled', False),
                     clock_reorder_s=snapshot.get('clock_reorder_limit_s', 0.),
                     merge_vehicle_classes=snapshot.get('merge_vehicle_classes', False),
                     only_sites={BOSTON}, observations_only=True, frame_reader=reader)
    check(view['transform_manifest'] == snapshot['transform_manifest'], 'Origin or bearing changed')
    raw = view['sites'][0]
    check(all(raw[f] == site[f] for f in ('id', 'frames', 'raw_frames', 'last_receipt')), 'Capture changed')
    tracks = [{k: t[k] for k in ('direction', 'class_type', 'points', 'source_key')}
              for t in raw['tracks'] if t['direction'] == 'westbound' and not t.get('stationary_context')
              and not t.get('method') and t['class_type'] in VEHICLES and len(t['points']) >= 2]
    # No per-object temporary file. Use a private pipe to the same crossing logic.
    js = """
const {evaluate}=require('./scripts/florida_hour_kpis.cjs');
const site=JSON.parse(require('node:fs').readFileSync(0,'utf8'));
const nodes=site.tracks.map((tr,id)=>({id,site:site.id,tr}));
const events=evaluate({sites:[site]},{nodes},{},false,null,3600,-70).get(site.id+'|westbound').events;
const counts=Array(3600).fill(0);
for(const {entry:t} of events)if(Number.isFinite(t)&&t>=0&&t<3600)counts[Math.floor(t)]++;
console.log(JSON.stringify(counts));
"""
    payload = dict(id=BOSTON, station_m=raw['station_m'], coverage=raw['coverage'], tracks=tracks)
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT, input=json.dumps(payload).encode()))


def december_signals(snapshot):
    rec = load(DEC/'final-test-input.json')
    meta = load(DEC/'test-clock.json')
    check(rec['start'] == snapshot['start'] == meta['start'], 'Different phase window')
    reports = []
    with closing(sqlite3.connect((DEC/'phase-20261210.sqlite3').as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        for site, audit in zip(rec['network']['sites'], meta['audit'], strict=True):
            sid = site['id']
            raw = next(s for s in snapshot['sites'] if s['id'] == sid)
            sessions = {str(t['source_key'][0]) for t in raw['tracks'] if t.get('source_key')}
            n, inside = db.execute(
                'SELECT count(*),sum(received>=? and received<?) FROM phase_samples '
                'WHERE site=? AND received BETWEEN ? AND ?',
                (rec['start'], rec['end'], sid, rec['start']-10, rec['end']+10)).fetchone()
            check(site['name'] == audit['name'] and inside == audit['polls'], 'Different phase evidence')
            evidence = audit_site(db, rec, dict(site, polls=n), sessions)
            reports.append({key: evidence[key] for key in ('name', 'replay', 'bins')})
    return dict(start=rec['start'], sites=reports)


def prepare(day):
    folder = SOURCES[day]
    snapshot = load(folder/'snapshot.json')
    check(snapshot['end']-snapshot['start'] == 3600 and snapshot['time_basis'] == 'receipt_debursted',
          'Unsupported recording window or clock')
    gate = load(BASE/'gates-20261214'/f'{day}-6.json')
    check(gate['id'] == BOSTON and gate['start'] == snapshot['start'], 'Gate archive differs')
    counts = arrivals(snapshot, folder)
    expected = [r['count'] for r in gate['directions']['westbound']['road']['rows']]
    check([sum(counts[j:j+300]) for j in range(0, 3600, 300)] == expected, 'Five-minute demand differs')
    result = dict(start=snapshot['start'], counts=counts)
    if day == 'dec':
        result['signals'] = december_signals(snapshot)
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', choices=SOURCES)
    day = parser.parse_args().day
    os.umask(0o077)
    DEST.mkdir(exist_ok=True)
    target = DEST/f'{day}-arrivals.json'
    if not target.exists():
        data = prepare(day)
        with target.with_suffix('.part').open('x') as f:
            json.dump(data, f, separators=(',', ':'), allow_nan=False)
        target.with_suffix('.part').rename(target)
    print(day, sum(load(target)['counts']), 'archived Boston entries')
