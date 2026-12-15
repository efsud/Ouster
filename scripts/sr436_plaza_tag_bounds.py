"""November Plaza WB, fixed physical flows. Bound what changing passive
travel-time accounting alone could explain. No simulation or re-fitting.
"""
from collections import deque
import fcntl
from hashlib import sha256
from heapq import heappush, heappop
import json
from math import fsum, isfinite
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT/'data/mgctm/ctm-followup-20261214'
CONTROL = FOLDER/'nov-plaza-discharge-base.json'
WEST = ROOT/'dashboard/static/florida-simulation-westbound.local.json'
RESULT = FOLDER/'nov-plaza-tag-bounds.json'
TOL = 1e-7
FREE = 60/17.8816


def check(ok, reason='Inconsistent fixed-flow accounting'):
    if not ok:
        raise ValueError(reason)


def close(a, b, tol=TOL):
    check(isfinite(a) and isfinite(b) and abs(a-b) <= tol)


def digest(p):
    return sha256(p.read_bytes()).hexdigest()


def validate(entries, exits, lag, width):
    n = len(entries)
    check(0 < lag < n and width > 0 and n % width == 0 and n == len(exits))
    stock, eligible, area = 0., 0., 0.
    for t, (a, b) in enumerate(zip(entries, exits)):
        check(isfinite(a) and isfinite(b) and min(a, b) >= 0)
        if t >= lag:
            eligible += entries[t-lag]
        eligible -= b
        check(eligible >= -1e-9, 'Completion precedes eligible entry')
        area += stock
        stock += a-b
    close(stock, fsum(entries)-fsum(exits))
    return stock, area


def ordered(entries, exits, lag, width):
    """FIFO among tagged mass only. No change in gate flow or stock."""
    pending = deque()
    _, area = validate(entries, exits, lag, width)
    seconds = [0.]*(len(entries)//width)
    for t, b in enumerate(exits):
        if t >= lag and entries[t-lag] > 0:
            pending.append([t-lag, entries[t-lag]])
        while b > 0 and pending:
            first = pending[0]
            amount = min(b, first[1])
            b -= amount
            first[1] -= amount
            seconds[t//width] += amount*(t-first[0])
            if not first[1]:
                pending.popleft()
        check(b < 1e-9)
    n = len(entries)
    end = fsum((n-1-s)*v for s, v in pending)+fsum((n-1-s)*entries[s] for s in range(n-lag, n))
    close(fsum(seconds)+end, area)
    return seconds


def minimum(entries, exits, lag, width, weights):
    """Minimize sum of bin weights times total elapsed seconds.
    Each real discharge time is fixed. Unfinished mass has weight zero.
    A newer entry can exchange eligible slots with an older entry as the
    older entry can reach any destination the newer one can reach.
    """
    n = len(entries)
    unused, area = validate(entries, exits, lag, width)
    check(len(weights)*width == n and all(map(isfinite, weights)))
    slots = []
    if unused > 0:
        heappush(slots, (0., n, unused))
    seconds = [0.]*len(weights)
    assigned = [0.]*n
    end = 0.
    for s in range(n-1, -1, -1):
        t = s+lag
        if t < n and exits[t] > 0:
            heappush(slots, (-weights[t//width], t, exits[t]))
        left = entries[s]
        while left > 0 and slots:
            cost, t, capacity = heappop(slots)
            amount = min(left, capacity)
            left -= amount
            check(t == n or t-s >= lag)
            if t == n:
                end += amount*(n-1-s)
            else:
                assigned[t] += amount
                seconds[t//width] += amount*(t-s)
            if capacity > amount:
                heappush(slots, (cost, t, capacity-amount))
        check(left < 1e-9)
    for v, target in zip(assigned, exits):
        close(v, target, 1e-9)
    close(fsum(x[2] for x in slots), 0., 1e-9)
    close(fsum(seconds)+end, area)
    return seconds


def inputs():
    block = json.loads(CONTROL.read_bytes())
    for name, expected in block['source'].items():
        check(digest(ROOT/name) == expected, 'Original November evidence changed')
    west = json.loads(WEST.read_bytes())
    approach = west['geometry'][4]['approaches']['E']
    check(approach['groups'] == {'shared': 5} and approach['phases'] == [2, 5, 2])
    close(60/approach['speed'], FREE)
    nov = west['periods']['nov']
    run = block['run']
    check(block['start'] == nov['start'] and run['audit']['periods'] == 0)
    refs = [x for x in nov['rows'] if x['direction'] == 'westbound' and x['i'] == 4]
    trace, bins = run['trace'], run['bins']['4E']
    check(len(refs) == len(bins) == 12 and len(trace) == 3600)
    for t, point in enumerate(trace):
        check(point['t'] == t and point['trips'] <= point['service']+1e-9)
        close(point['phase2']+point['phase5'], point['service'])
    for j, r in enumerate(refs):
        check(r['bin'] == j+1 and r['start'] == nov['start']+300*j)
        group = trace[300*j:300*(j+1)]
        for key, value in [('entry', 'count'), ('trips', 'trips'), ('delaySeconds', 'delaySeconds')]:
            total = fsum(x[key] for x in group)
            close(total, bins[j][value])
            close(total, r['timed'][value])
        check(r['timed']['trips'] > 0 and isfinite(r['ref']['delay']))
        close(r['timed']['delay'], r['timed']['delaySeconds']/r['timed']['trips'])
    return refs, [x['entry'] for x in trace], [x['trips'] for x in trace]


def study():
    refs, a, b = inputs()
    count = len(refs)
    # Three 20 m cells in series. One synchronous update can cross
    # at most one interface. No deterministic travel-time rounding.
    lag, width = 3, 300
    unused, area = validate(a, b, lag, width)
    fifo = ordered(a, b, lag, width)
    trips = [r['timed']['trips'] for r in refs]
    rows = []
    for j, r in enumerate(refs):
        def extreme(sign):
            weights = [sign if i == j else 0 for i in range(count)]
            return minimum(a, b, lag, width, weights)[j]/trips[j]-FREE
        low, high = extreme(1), extreme(-1)
        modeled, observed = r['timed']['delay'], r['ref']['delay']
        sequence = fifo[j]/trips[j]-FREE
        check(low-TOL <= modeled <= high+TOL and low-TOL <= sequence <= high+TOL)
        distance = max(low-observed, observed-high, 0.)
        rows.append(dict(bin=j+1, start=r['start'], reasons=r['reasons']['delay'], n=r['ref']['n'],
                         trips=trips[j], observed=observed, timed=modeled, fifo=sequence,
                         low=low, high=high, distance=distance))

    def summarize(first, last):
        use = [j for j in range(first, last) if not rows[j]['reasons']]
        # Only in this archive are all scored observations strictly outside
        # their marginal intervals. Then absolute error is affine everywhere.
        check(use and all(rows[j]['distance'] > TOL for j in use),
              'An observation is inside its interval. Joint MAE needs a different optimization.')
        signs = [(1 if r['low'] > r['observed'] else -1)/trips[j] if j in use else 0.
                 for j, r in enumerate(rows)]

        def joint(sign):
            totals = minimum(a, b, lag, width, [sign*x for x in signs])
            errors = []
            for j in use:
                v = totals[j]/trips[j]-FREE
                check(rows[j]['low']-TOL <= v <= rows[j]['high']+TOL)
                errors.append(abs(v-rows[j]['observed']))
            return fsum(errors)/len(use)

        def mae(k):
            return fsum(abs(rows[j][k]-rows[j]['observed']) for j in use)/len(use)

        floor = fsum(rows[j]['distance'] for j in use)/len(use)
        low, high = joint(1), joint(-1)
        check(low >= floor-TOL and all(low-TOL <= mae(k) <= high+TOL for k in ('timed', 'fifo')))
        return dict(n=len(use), timed=mae('timed'), fifo=mae('fifo'), marginal=floor,
                    jointMin=low, jointMax=high)

    timed = fsum(r['timed']['delaySeconds'] for r in refs)+FREE*fsum(b)
    check(-TOL <= area-timed <= unused*(len(a)-1)+TOL)
    return dict(version=1, source=[digest(Path(__file__)), digest(CONTROL), digest(WEST)],
                start=refs[0]['start'], lag=lag, free=FREE, entry=fsum(a), completed=fsum(b),
                unfinished=unused, elapsed=area, endAge=area-timed, rows=rows,
                early=summarize(0, 6), later=summarize(6, 12), full=summarize(0, 12))


def verify():
    result = json.loads(RESULT.read_bytes())
    check(result == study(), 'Stored time limits or inputs changed')
    return result


if __name__ == '__main__':
    os.umask(0o077)
    with (FOLDER/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if not RESULT.exists():
            report = study()
            tmp = RESULT.with_suffix('.part')
            with tmp.open('x') as stream:
                json.dump(report, stream, allow_nan=False)
            try:
                os.link(tmp, RESULT)
            finally:
                tmp.unlink()
        report = verify()
    for k in ('early', 'later', 'full'):
        print(k, report[k])
    print('Verified', digest(RESULT))
