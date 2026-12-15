"""Diagnose Hattaway WB selection on fixed lengths. Private aggregates only."""
import argparse
import fcntl
import hashlib
import json
import math
import os
from pathlib import Path

from sr436_hattaway_cohorts import (MIN_GROUP, OUTPUT, ROOT, SPEED, fixed_crossings,
                                    observations, read, require, summarize)

GROUPS = ('long', 'added')
MOVES = ('through', 'turn', 'unknown')
SCREENS = ('all', 'through', 'turn', 'unknown', 'oneSecond', 'byEntry')
TAIL = 10.0


def movement(code):
    if code == 'EW':
        return 'through'
    if code in ('EN', 'ES', 'NW', 'SW'):
        return 'turn'
    require(not code, 'Unexpected movement for westbound fragment')
    return 'unknown'


def samples(track, start, end):
    """Only intervals overlapping the measured stretch affect the timing check."""
    points = track['points']
    steps = [b[0]-a[0] for a, b in zip(points, points[1:]) if b[0] > start and a[0] < end]
    require(steps and min(steps) > 0 and max(steps) <= 3, 'Broken timing support')
    slow = any(start <= p[0] <= end and 0 <= p[2] <= 2.5 for p in points)
    return max(steps) <= 1.0 + 1e-9, slow


def empty():
    return dict(n=0, seconds=0., capped=0., excess=0., tail=0, slowTail=0, crossBin=0)


def record(a, wait, slow, crossed):
    a['n'] += 1
    a['seconds'] += wait
    a['capped'] += min(wait, TAIL)
    a['excess'] += max(0., wait-TAIL)
    a['tail'] += int(wait > TAIL)
    a['slowTail'] += int(wait > TAIL and slow)
    a['crossBin'] += int(crossed)


def aggregate(tracks, selected):
    result = {}
    for gate in (30, 50):
        result[str(gate)] = [{screen: {k: empty() for k in GROUPS} for screen in SCREENS}
                             for _ in range(12)]
    for i, end, times in fixed_crossings(selected, tracks):
        kind = 'long' if 70 in times else 'added'
        turn = movement(tracks[i].get('movement', {}).get('movement'))
        for gate in (30, 50):
            if gate not in times:
                continue
            start = times[gate]
            require(0 <= start < end < 3600, 'Traversal outside the recording')
            j, k = int(end//300), int(start//300)
            dense, slow = samples(tracks[i], start, end)
            wait = end-start-(gate-10)/SPEED
            rows = result[str(gate)]
            for screen in ['all', turn] + (['oneSecond'] if dense else []):
                record(rows[j][screen][kind], wait, slow, k != j)
            record(rows[k]['byEntry'][kind], wait, slow, k != j)
    return result


def weighted(values):
    """Average a common set of per-interval quantities with the given weights."""
    if not values:
        return None
    total = sum(w for w, _ in values)
    return {key: math.fsum(w*v[key] for w, v in values)/total for key in values[0][1]}


def balance(rows, screen, weights_from='same'):
    def valid(pair):
        return min(pair[k]['n'] for k in GROUPS) >= MIN_GROUP
    values, bins = [], []
    support = {k: 0 for k in GROUPS}
    for j, r in enumerate(rows):
        pair = r[screen]
        if not valid(pair):
            continue
        counts = pair if weights_from == 'same' else r['all']
        w = min(counts[k]['n'] for k in GROUPS)
        require(w > 0, 'Unsupported weights')
        for k in GROUPS:
            support[k] += pair[k]['n']
        a, b = pair['added'], pair['long']
        delta = {key: a[key]/a['n'] - b[key]/b['n'] for key in ('seconds', 'capped', 'excess')}
        require(math.isclose(delta['seconds'], delta['capped']+delta['excess'], abs_tol=1e-8),
                'Lost excess time')
        if screen == 'through' and weights_from == 'all':
            # In each group, mu_all = mu_through + sum p_m (mu_m - mu_through).
            # Use totals so absent movements add zero without assigning them a mean.
            def component(group, move):
                cell = r[move][group]
                return (cell['seconds'] - cell['n'] * pair[group]['seconds']/pair[group]['n'])/r['all'][group]['n']
            for move in ('turn', 'unknown'):
                delta[move] = component('added', move)-component('long', move)
            delta['all'] = sum((1 if k == 'added' else -1) * r['all'][k]['seconds']/r['all'][k]['n']
                               for k in GROUPS)
            require(math.isclose(delta['seconds']+delta['turn']+delta['unknown'], delta['all'], abs_tol=1e-8),
                    'Movement contributions do not reconcile')
        bins.append(j+1)
        values.append((w, delta))
    omissions = [weighted(values[:j]+values[j+1:])['seconds'] for j in range(len(values))] if len(values)>1 else []
    return dict(bins=bins, n=support, weight=sum(w for w, _ in values), delta=weighted(values),
                omitOneRange=[min(omissions), max(omissions)] if omissions else None)


def check(rows, saved):
    require(len(rows) == len(saved['bins']) == 12, 'Missing bins')
    totals = {}
    for screen in SCREENS:
        totals[screen] = {k: {field: sum(r[screen][k][field] for r in rows) for field in empty()} for k in GROUPS}
    for k in GROUPS:
        for field in empty():
            require(math.isclose(totals['byEntry'][k][field], totals['all'][k][field], abs_tol=1e-8),
                    'Changing bin basis lost support')
        for r, original in zip(rows, saved['bins']):
            for field in empty():
                require(math.isclose(sum(r[m][k][field] for m in MOVES), r['all'][k][field], abs_tol=1e-8),
                        'Movement totals do not reconcile')
            require(r['all'][k]['n'] == original[k]['n'] and r['through'][k]['n'] == original[k]['through']
                    and r['all'][k]['tail'] == original[k]['over10']
                    and math.isclose(r['all'][k]['seconds'], original[k]['seconds'], abs_tol=1e-8),
                    'The fixed fragment sample differs')
    results = {m: balance(rows, m) for m in SCREENS}
    results['sameWeights'] = balance(rows, 'through', 'all')
    require(results['all']['bins'] == saved['contrast']['bins'] and
            math.isclose(results['all']['delta']['seconds'], saved['contrast']['addedMinusLong'], abs_tol=1e-8),
            'Different reference contrast')
    return dict(totals=totals, results=results, bins=rows)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(day):
    path = OUTPUT / f'{day}-hattaway-mix.json'
    source = OUTPUT / f'{day}-hattaway-cohorts.json'
    method = [digest(f) for f in (Path(__file__), ROOT/'scripts/sr436_hattaway_cohorts.py',
                                  ROOT/'scripts/sr436_local_evidence.py')]
    if day == 'dec':
        require(read(OUTPUT/'nov-hattaway-mix.json')['method'] == method, 'Freeze the November method first')
    prior = read(source)
    if not path.exists():
        reference, tracks, selected = observations(day)
        require(reference['start'] == prior['start'] and summarize(tracks, selected) == prior['gates'],
                'Different prior cohort file')
        bins = aggregate(tracks, selected)
        report = dict(version=1, method=method, source=digest(source), start=prior['start'],
                      gates={g: check(rows, prior['gates'][g]) for g, rows in bins.items()})
        tmp = path.with_suffix('.part')
        with tmp.open('x') as f:
            json.dump(report, f, allow_nan=False)
        tmp.rename(path)
    result = read(path)
    require(result['method'] == method and result['source'] == digest(source), 'Stale diagnostic')
    for g, table in result['gates'].items():
        require(table == check(table['bins'], prior['gates'][g]), 'Damaged aggregate')
        print(day, g, 'm', flush=True)
        for kind, stats in table['results'].items():
            delta = stats['delta'] or {}
            print(kind, len(stats['bins']), stats['n'], {k: round(v, 4) for k,v in delta.items()})
        print('all', table['totals']['all'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', choices=['nov', 'dec'])
    os.umask(0o077)
    with (OUTPUT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run(parser.parse_args().day)
