"""Hattaway WB. Can incomplete travel times reconcile a specified sample
with the timed physical CTM? Use fixed, nested downstream observations only.
No frame access, solver calls, inferred identities or changes to score masks.
"""
import argparse
import fcntl
from hashlib import sha256
import json
from math import fsum, isfinite
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCAL = ROOT / 'data/mgctm/local-approaches'
FOLDER = ROOT / 'data/mgctm/ctm-followup-20261214'
WEB = ROOT / 'dashboard/static/florida-simulation-westbound.local.json'
PROTOCOL = ROOT / 'docs/florida-hattaway-bounds-protocol.md'
METHOD = [Path(__file__), PROTOCOL]
UPSTREAM = [ROOT/'scripts'/('sr436_'+s) for s in
            ('hattaway_mix.py', 'hattaway_cohorts.py', 'local_evidence.py')]
SPEED, TOL = 17.8816, 1e-8
MOVES = ('through', 'turn', 'unknown')
SAMPLES = ('last40', 'last20', 'downstream')


def require(ok, text):
    if not ok:
        raise ValueError(text)


def near(x, y):
    require(isfinite(x) and isfinite(y) and abs(x-y) <= 1e-7, 'Inconsistent aggregate')


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def read(path):
    return json.loads(path.read_bytes())


def elapsed(cell, length):
    n = cell['n']
    require(type(n) is int and n >= 0, 'Invalid track count')
    value = cell['seconds']+n*length/SPEED
    require(isfinite(value) and value >= -TOL and (n or abs(value) <= TOL), 'Invalid elapsed time')
    return value


def cut(cell, length):
    total = elapsed(cell, length)
    n, tail = cell['n'], cell['tail']
    cap = cell['capped']+n*length/SPEED
    excess = cell['excess']
    near(cap+excess, total)
    limit = 10+length/SPEED
    require(type(tail) is int and 0 <= tail <= n and tail*limit-TOL <= cap <= n*limit+TOL,
            'Impossible capped duration')
    require(excess >= 0 and bool(tail) == bool(excess), 'Impossible excess duration')
    return total, cap, excess, tail


def nested(x, y):
    """X is observed for 40 m, Y for 20 m. X's members are a subset of Y.
    Split at each elapsed-time cutoff without adding overlapping durations.
    """
    require(x['n'] <= y['n'], 'Non-nested additional groups')
    tx, cx, ex, hx = cut(x, 40)
    ty, cy, ey, hy = cut(y, 20)
    d = 20/SPEED
    lower = max(tx, ty, cy+ex+d*hx, cx+ey-d*hy)
    require(lower <= tx+ty+TOL, 'Incompatible overlapping times')
    if x['n'] == y['n']:
        near(lower, tx)
    return max(tx, ty), lower


def sample(model, n, measured, missing_m):
    """measured is a lower bound. The remaining seconds are an upper budget."""
    require(n > 0 and missing_m >= 0 and isfinite(model) and measured >= -TOL, 'Missing support')
    floor = measured/n-60/SPEED
    budget = (model-floor)*n
    at_reference = floor+missing_m/(SPEED*n)
    return dict(n=n, elapsedFloor=measured, floor=floor, margin=model-floor, below=model < floor-TOL,
                missingMetres=missing_m, budget=budget, referenceFloor=at_reference,
                referenceBelow=model < at_reference-TOL,
                minimumSpeed=missing_m/budget if missing_m and budget > TOL else None)


def prefix(model, full, group, length):
    """Required and measured times refer to the same missing length."""
    n, added = full['n'], group['added']['n']
    require(n == group['long']['n'] and n > 0, 'Complete sample changed')
    complete = elapsed(full, 60)
    seen = (complete-elapsed(group['long'], length))/n
    require(seen >= -TOL, 'Inverted complete segment')
    target = (n+added)*(model+60/SPEED)
    budget = target-complete-elapsed(group['added'], length)
    return dict(length=60-length, added=added, seen=seen, required=budget/added if added else None)


def bounds(model, full, long_segment, short_segment):
    """All downstream times use the same fixed completion interval."""
    x, y = long_segment, short_segment
    complete = elapsed(full, 60)
    a, b = x['all']['added'], y['all']['added']
    n, stop = full['n'], full['stop']
    require(n+a['n'] <= n+b['n'] <= stop, 'Downstream sample changed')
    for m in ('all', *MOVES):
        require(x[m]['long']['n'] == y[m]['long']['n'], 'Changed complete group')
        require(elapsed(x[m]['long'], 40)+TOL >= elapsed(y[m]['long'], 20), 'Inverted complete times')
    parts = [nested(x[m]['added'], y[m]['added']) for m in MOVES]
    by_move, by_cut = (fsum(pair[k] for pair in parts) for k in (0, 1))
    first, combined = elapsed(a, 40), max(elapsed(a, 40), elapsed(b, 20))
    require(by_cut+TOL >= by_move and by_move+TOL >= combined, 'Invalid bound order')
    missing = 20*a['n']+40*(b['n']-a['n'])
    return dict(prefix40=prefix(model, full, x['all'], 40),
                prefix20=prefix(model, full, y['all'], 20),
                overlapFloor=(complete+combined)/(n+b['n'])-60/SPEED,
                movementFloor=(complete+by_move)/(n+b['n'])-60/SPEED,
                last40=sample(model, n+a['n'], complete+first, 20*a['n']),
                last20=sample(model, n+b['n'], complete+by_cut, missing),
                downstream=sample(model, stop, complete+by_cut, missing+60*(stop-n-b['n'])))


def checked_group(g, j, gate, cohorts, mix):
    prior = cohorts['gates'][g]['bins'][j]
    current = mix['gates'][g]['bins'][j]
    require(prior['bin'] == j+1 and prior['downstream'] == gate['stop'], 'Misaligned crossings')
    for group in ('long', 'added'):
        all_rows = current['all'][group]
        for field in ('n', 'seconds', 'capped', 'excess', 'tail'):
            near(fsum(current[m][group][field] for m in MOVES), all_rows[field])
        for field in ('n', 'seconds'):
            near(prior[group][field], all_rows[field])
        require(all_rows['tail'] == prior[group]['over10'], 'Tail count changed')
        cut(all_rows, int(g)-10)
    for field in ('n', 'seconds'):
        near(fsum(current['all'][s][field] for s in ('long', 'added')), gate[field])
    return current


def paths(day):
    require(day in ('nov', 'dec'), 'Use November or December')
    return (LOCAL/f'{day}-1.json', FOLDER/f'{day}-hattaway-cohorts.json', FOLDER/f'{day}-hattaway-mix.json')


def report(day):
    ref, cohort_file, mix_file = paths(day)
    evidence, cohorts, mix = map(read, (ref, cohort_file, mix_file))
    require(cohorts['version'] == mix['version'] == 1 and cohorts['source'] == digest(ref)
            and mix['source'] == digest(cohort_file) and mix['method'] == list(map(digest, UPSTREAM)),
            'Changed Hattaway source')
    selection = LOCAL/'local-selection-v1.json'
    locked = [ROOT/'scripts'/name for name in ('sr436_local_study.cjs', 'sr436_local_solver.cjs',
                                              'sr436_local_evidence.py')]
    locked += [LOCAL/'nov-1.json', LOCAL/'nov-4.json', WEB]
    require(list(map(digest, locked)) == read(selection)['hashes'], 'Physical reference changed')
    baseline = read(WEB)
    period = baseline['periods'][day]
    require(baseline['geometry'][1]['name'] == 'Hattaway Dr' and
            baseline['geometry'][1]['approaches']['E']['speed'] == SPEED, 'Wrong approach')
    start = period['start']
    require(start == evidence['start'] == cohorts['start'] == mix['start'], 'Recording clocks differ')
    base = [r for r in period['rows'] if r['i'] == 1 and r['direction'] == 'westbound']
    require(len(base) == 12 and all(len(evidence['gates'][k]) == 12 for k in ('70', '50', '30')),
            'Not a full hour')
    rows = []
    for j, r in enumerate(base):
        full = evidence['gates']['70'][j]
        require(r['bin'] == j+1 and r['start'] == start+300*j, 'Reference interval shifted')
        require('weak two-gate visibility' in r['reasons']['delay'] and 2*full['n'] < full['stop'],
                'Reassess new support')
        for field in ('n', 'delay', 'stop', 'covered'):
            near(full[field], r['ref'][field])
        near(full['delay']*full['n'], full['seconds'])
        groups = []
        for g in ('50', '30'):
            shorter = evidence['gates'][g][j]
            require(shorter['stop'] == full['stop'], 'Inconsistent downstream events')
            groups.append(checked_group(g, j, shorter, cohorts, mix))
        model = r['timed']['delay']
        near(model*r['timed']['trips'], r['timed']['delaySeconds'])
        rows.append(dict(bin=j+1, start=r['start'], model=model, measured=full['delay'], complete=full['n'],
                         reasons=r['reasons']['delay'], **bounds(model, full, *groups)))
    source = list(map(digest, [ref, cohort_file, mix_file, selection, WEB]))
    return dict(version=1, day=day, start=start, speed=SPEED, method=list(map(digest, METHOD)),
                source=source, scored=False, rows=rows)


def path(day):
    return FOLDER/f'{day}-hattaway-bounds.json'


def verify(day):
    saved = read(path(day))
    require(saved == report(day), 'Existing result or inputs changed')
    return saved


def run(day):
    paths(day)
    if day == 'dec':
        verify('nov')
    result = report(day)
    p = path(day)
    if not p.exists():
        tmp = p.with_suffix('.part')
        with tmp.open('x') as f:
            json.dump(result, f, allow_nan=False)
        try:
            os.link(tmp, p)
        finally:
            tmp.unlink()
    return verify(day)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('day', choices=['nov', 'dec'])
    day = parser.parse_args().day
    os.umask(0o077)
    with (FOLDER/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        data = run(day)
    print('Verified', day, digest(path(day)))
    for s in SAMPLES:
        for flag in ('below', 'referenceBelow'):
            print(s, flag, [r['bin'] for r in data['rows'] if r[s][flag]])
