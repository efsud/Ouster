"""Compare observed Hattaway westbound trips on identical pavement.

Offline only. Keep the fragment chosen for the archived downstream event.
No ID, crossing time, trajectory or reconstructed upstream wait is exported.
"""
import argparse
from contextlib import closing
import fcntl
from hashlib import sha256
import json
import math
import os
import sqlite3
from statistics import median
import subprocess

from sr436_local_evidence import (DATA, DEST, GATES, JS, ROOT, SOURCES, VEHICLES,
                                  build, read, read_frame_window, require, roads, sites)

OUTPUT = DATA / 'ctm-followup-20261214'
SPEED = 17.8816
MIN_GROUP = 15


def observations(day):
    """Use the frozen transform, mapped carriageway and original selector."""
    archive = SOURCES[day]
    snapshot = read(archive / 'snapshot.json')
    reference = read(DATA / 'gates-20261214' / f'{day}-1.json')
    prior = read(DEST / f'{day}-1.json')
    sid = reference['id']
    require(sid == 'OBC-AG-SA-C257223' and
            prior['start'] == snapshot['start'] == reference['start'], 'Unexpected site or time')
    original = next(s for s in snapshot['sites'] if s['id'] == sid)
    inventory = sorted((s for s in sites() if s['region'] == 'Florida'),
                       key=lambda s: s['reference_location']['lng'])
    origin = snapshot['transform_manifest']['sites'][sid]['origin']
    segments, _ = roads(original, origin, -1)
    axes = {'version': 'gate-audit', 'sites': {sid: {
        'bearing_deg': original['projection_bearing_deg'], 'segments_xy': segments}}}

    def frames(conn, sensor, start, end, *args):
        return read_frame_window(conn, sensor, start, min(end, original['last_receipt']), *args)

    uri = (archive / 'raw.sqlite3').as_uri() + '?mode=ro'
    with closing(sqlite3.connect(uri, uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        result = build(db, inventory, snapshot['end'], only_sites={sid}, road_axes=axes,
                       processing_interval_s=snapshot['processing_interval_s'],
                       observations_only=True, frame_reader=frames, time_basis=snapshot['time_basis'],
                       moderate_timing_sites=snapshot['moderate_timing_sites'],
                       retain_stationary_context=snapshot.get('stationary_context_enabled', False),
                       merge_vehicle_classes=snapshot.get('merge_vehicle_classes', False),
                       clock_reorder_s=snapshot.get('clock_reorder_limit_s', 0.))
    s = result['sites'][0]
    require(result['transform_manifest'] == snapshot['transform_manifest'] and
            s['raw_frames'] == reference['raw'] and s['frames'] == reference['processed'],
            'Unexpected frames or transform')
    tracks = [t for t in s['tracks'] if t['direction'] == 'westbound' and not t.get('method')
              and not t.get('stationary_context') and t['class_type'] in VEHICLES]
    payload = {k: s[k] for k in ('id', 'station_m', 'coverage')}
    payload['tracks'] = [{k: tr[k] for k in ('direction', 'class_type', 'points', 'source_key')}
                         for tr in tracks]
    selected = json.loads(subprocess.check_output(
        ['node', '-e', JS], input=json.dumps(payload).encode(), cwd=ROOT))
    for gate in GATES:
        require(selected[str(gate)]['rows'] == prior['gates'][str(gate)],
                'Different sample from the published comparison')
    return prior, tracks, selected


def fixed_crossings(selected, tracks):
    """A particular fragment and exact 10 m crossing must survive every gate."""
    paths = {}
    for gate in GATES:
        rows = selected[str(gate)]['events']
        paths[gate] = {idx: (entry, end) for idx, entry, end, _ in rows}
        keys = {tuple(tracks[idx]['source_key'][:2]) for idx in paths[gate]}
        require(len(paths[gate]) == len(rows) == len(keys), 'Duplicate downstream detection')
        require(paths[gate].keys() == paths[70].keys(), 'Downstream fragment switched')
    for idx, (_, end) in paths[70].items():
        require(0 <= end < 3600 and all(paths[g][idx][1] == end for g in GATES),
                'Downstream crossing moved')
        times = {g: paths[g][idx][0] for g in GATES if paths[g][idx][0] is not None
                 and paths[g][idx][0] <= end}
        require(tuple(times) == GATES[len(GATES)-len(times):], 'Non-nested crossings')
        require(list(times.values()) == sorted(times.values()), 'Inverted upstream times')
        yield idx, end, times


def describe(values):
    seconds = [v[0] for v in values]
    return dict(n=len(values), seconds=math.fsum(seconds),
                mean=math.fsum(seconds)/len(seconds) if seconds else None,
                median=median(seconds) if seconds else None,
                over10=sum(t > 10 for t in seconds),
                through=sum(v[1] == 'EW' for v in values))


def contrast(bins):
    """Hold common time weights fixed, dropping groups with too few traversals."""
    eligible = [b for b in bins if min(b['long']['n'], b['added']['n']) >= MIN_GROUP]

    def balanced(blocks):
        weights = [min(b['long']['n'], b['added']['n']) for b in blocks]
        if not sum(weights):
            return None
        return math.fsum(w*(b['added']['mean'] - b['long']['mean'])
                         for w, b in zip(weights, blocks))/sum(weights)

    omitted = [balanced(eligible[:j] + eligible[j+1:]) for j in range(len(eligible))] if len(eligible) > 1 else []
    return dict(bins=[b['bin'] for b in eligible],
                weight=sum(min(b['long']['n'], b['added']['n']) for b in eligible),
                addedMinusLong=balanced(eligible),
                omitOneRange=[min(omitted), max(omitted)] if omitted else None)


def summarize(tracks, selected):
    groups = {g: [dict(long=[], added=[]) for _ in range(12)] for g in (30, 50)}
    for idx, end, times in fixed_crossings(selected, tracks):
        arm = 'long' if 70 in times else 'added'
        move = tracks[idx].get('movement', {}).get('movement')
        for g in groups:
            if g in times:
                delay = end - times[g] - (g-10)/SPEED
                groups[g][int(end//300)][arm].append((delay, move))
    out = {}
    for g, items in groups.items():
        bins = []
        for j, item in enumerate(items):
            ref = selected[str(g)]['rows'][j]
            views = {k: describe(v) for k, v in item.items()}
            require(views['long']['n'] == selected['70']['rows'][j]['n'] and
                    sum(v['n'] for v in views.values()) == ref['n'] and
                    math.isclose(sum(v['seconds'] for v in views.values()), ref['seconds'],
                                 rel_tol=1e-10, abs_tol=1e-7), 'Delay or sample mismatch')
            bins.append(dict(bin=j+1, downstream=ref['stop'], **views))
        overall = {k: describe([v for item in items for v in item[k]]) for k in ('long', 'added')}
        out[str(g)] = dict(length=g-10, bins=bins, overall=overall, contrast=contrast(bins))
    return out


def publish():
    """Expose both aggregate hours locally without editing the original export."""
    groups = {}
    for day in SOURCES:
        saved = read(OUTPUT / f'{day}-hattaway-cohorts.json')
        ref = DEST / f'{day}-1.json'
        require(saved['source'] == sha256(ref.read_bytes()).hexdigest() and
                saved['version'] == 1 and saved['minimum'] == MIN_GROUP, 'Stale cohort file')
        groups[day] = {k: saved[k] for k in ('start', 'version', 'minimum', 'gates')}
    target = ROOT / 'dashboard/static/florida-simulation-hattaway-cohorts.local.json'
    tmp = target.with_suffix('.part')
    with tmp.open('x') as writer:
        json.dump(groups, writer, allow_nan=False)
    tmp.replace(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', choices=[*SOURCES, 'publish'])
    day = parser.parse_args().day
    os.umask(0o077)
    OUTPUT.mkdir(exist_ok=True)
    with (OUTPUT / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if day == 'publish':
            publish()
            return
        path = OUTPUT / f'{day}-hattaway-cohorts.json'
        source = sha256((DEST / f'{day}-1.json').read_bytes()).hexdigest()
        if not path.exists():
            prior, tracks, selected = observations(day)
            result = dict(version=1, start=prior['start'], source=source, minimum=MIN_GROUP,
                          gates=summarize(tracks, selected))
            tmp = path.with_suffix('.part')
            with tmp.open('x') as writer:
                json.dump(result, writer, allow_nan=False)
            tmp.rename(path)
        result = read(path)
        require(result['source'] == source and result['version'] == 1 and
                result['minimum'] == MIN_GROUP, 'Stale result')
        for g, info in result['gates'].items():
            print(day, g, info['overall'], info['contrast'])


if __name__ == '__main__':
    main()
