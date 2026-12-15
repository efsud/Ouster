"""SR-436 stop-cell observations and explicit repeated channel reports.

The archived clock is read only. No gap is interpreted from traffic motion.
"""
from bisect import bisect_right
from collections import Counter
from math import ceil, floor, isfinite

from dashboard.movements import VECTORS
from scripts.sr436_movement_timing import COLORS, bounds, exclusion, supported_color

NEXT = {'R': 'G', 'G': 'Y', 'Y': 'R'}
PHASES = range(1, 9)


def stop_span(points, arm):
    """Use the first contiguous run in the stop cell. Never bridge a missing point."""
    X, Y = VECTORS[arm]
    edge = 30 if arm in 'WE' else 25
    a = b = None
    for i, p in enumerate(points):
        upstream = X*p.x + Y*p.y
        if upstream < 10:
            break
        if upstream > edge:
            if a is not None:
                break
            continue
        if a is None:
            a = i
        if b is not None and upstream >= X*points[b].x + Y*points[b].y:
            return 'nonForward'
        b = i
    if a is None or b-a < 2:
        return 'shortRun'
    distance = X*(points[a].x-points[b].x) + Y*(points[a].y-points[b].y)
    if distance < 5:
        return 'shortProgress'
    return a, b, distance


def speeds(points, span):
    a, b, d = span
    out = []
    for name in ('sdk', 'processed', 'raw'):
        dt = getattr(points[b], name)-getattr(points[a], name)
        if not (dt > 0 and isfinite(dt)):
            return 'duration'
        out.append(d/dt)
    if min(out) <= 2.5:
        return 'slow'
    if any(abs(x/out[0]-1) > .2+1e-10 for x in out[1:]):
        return 'speedConflict'
    return out


def percentile(values, level=.85):
    data = sorted(values)
    if not data:
        return None
    k = level*(len(data)-1)
    return data[floor(k)] + (k-floor(k))*(data[ceil(k)]-data[floor(k)])


def summary(samples, rejected, original, early):
    bins = Counter(j for j, v in samples)
    vectors = [v for j, v in samples]
    p85 = [percentile([row[k] for row in vectors]) for k in range(3)]
    enough = len(samples) >= 5 and len(bins) >= 2
    return dict(n=len(samples), bins=[bins[j] for j in range(12)], excluded=dict(rejected),
                sdk=p85[0], processed=p85[1], raw=p85[2], enough=enough,
                cap=min(original, p85[0]) if early and enough else None)


def measure(points, arm, phase, start, half, polls, times, original):
    lower, upper = half*1800, (half+1)*1800
    if any(not lower+3 < t-start < upper-3 for p in points for t in (p.processed, p.raw)):
        return 'boundary'
    span = stop_span(points, arm)
    if isinstance(span, str):
        return span
    limits = bounds(points, span[:2], start)
    if not limits or limits[0] < lower or limits[1] >= upper:
        return 'boundary'
    state = supported_color(start, limits, points[0].session, times, polls, phase, original)
    if state != 'G':
        return 'phase_'+state
    v = speeds(points, span)
    if isinstance(v, str):
        return v
    return floor((points[span[1]].processed-start)/300), v


def turn_samples(complete, columns, start, polls, grid):
    multiplicity = [Counter(), Counter()]
    for tr in complete:
        for h in (0, 1):
            if tr['start'] < start+1800*(h+1) and tr['end'] >= start+h*1800:
                multiplicity[h][tr['key'][:2]] += 1
    sections = [[r for r in polls if h*1800 <= r[0]-start < (h+1)*1800] for h in (0, 1)]
    times = [[r[0] for r in rows] for rows in sections]
    results = {}
    for code, col in columns.items():
        if col['turn'] != 'right':
            continue
        arm, p = col['arm'], col['phase']
        original = 17.8816 if arm in 'WE' else 11.176
        eligible = [[], []]
        reasons = [Counter(), Counter()]
        for tr in complete:
            if tr['movement'].get('movement') != code:
                continue
            h = int(tr['start'] >= start+1800)
            points = tr['paired']
            reason = exclusion(points, code, multiplicity[h][tr['key'][:2]])
            if not reason:
                reason = measure(points, arm, p, start, h, sections[h], times[h], grid[p])
            if isinstance(reason, str):
                reasons[h][reason] += 1
            else:
                eligible[h].append(reason)
        n = sum(map(len, eligible)) + sum(sum(r.values()) for r in reasons)
        if n != col['classified']:
            raise ValueError('Turn inventory changed')
        results[arm] = dict(phase=p, classified=n, speed=original,
                            early=summary(eligible[0], reasons[0], original, True),
                            later=summary(eligible[1], reasons[1], original, False))
    return results


def read_value(poll, phase):
    stamp, session, packet = poll
    data = packet.get('phases', {}).get(str(phase), {})
    v = data.get('received_at')
    c = COLORS.get(data.get('status'))
    if (not session or packet.get('initialized') is not True or not c or
            type(v) not in (int, float) or not isfinite(v)):
        return None
    return c, v


def repeated(bracket, phase, start, next_loop, retained):
    """Return only unknown ticks after a repeated channel's actual receipt."""
    left, middle, right = bracket
    a, b, c = (r[0] for r in bracket)
    if len({r[1] for r in bracket}) != 1 or not (a < b < c and c-a <= 10):
        return 'bracket'
    if not (start <= a and c < start+3600 and (a-start)//1800 == (c-start)//1800):
        return 'boundary'
    old, update, repeat = [read_value(r, phase) for r in bracket]
    if not old or not update or update != repeat:
        return 'noRepeat'
    color, stamp = update
    if not (0 <= a-old[1] <= 180 and b < stamp <= c and stamp < next_loop and
            NEXT[old[0]] == color):
        return 'order'
    offered = {}
    for t in range(ceil(a-start), ceil(c-start)):
        expected = old[0] if start+t < stamp else color
        if start+t-old[1] > 180 and start+t < stamp:
            return 'stale'
        if retained[t] not in ('?', expected):
            return 'conflict'
        if retained[t] == '?' and start+t >= stamp:
            offered[t] = color
    return offered or 'noNewTicks'


def green_allowed(t, phase, active, grid, seen, before):
    if phase not in active or phase not in (2, 4, 6, 8):
        return False
    opposing = (4, 8) if phase in (2, 6) else (2, 6)
    if any(grid[p][t] != 'R' for p in opposing):
        return False
    state = ''.join('G' if p == phase else grid[p][t] for p in active)
    return '?' not in state and seen.get(state, 1800) < min(before, 1800)


def phase_support(start, polls, stamps, columns, retained):
    active = sorted({col['phase'] for col in columns.values() if col['classified'] > 0})
    seen = {}
    for t in range(1800):
        state = ''.join(retained[p][t] for p in active)
        if '?' not in state:
            seen.setdefault(state, t)
    out = {}
    for p in PHASES:
        added, excluded, withheld = {}, Counter(), Counter()
        for j, poll in enumerate(polls):
            raw = read_value(poll, p)
            if not raw or raw[1] <= poll[0]:
                continue
            ix = bisect_right(stamps, poll[0])
            if not j or j+1 == len(polls) or ix == len(stamps):
                excluded['boundary'] += 1
                continue
            result = repeated(polls[j-1:j+2], p, start, stamps[ix], retained[p])
            if isinstance(result, str):
                excluded[result] += 1
                continue
            for t, color in result.items():
                if color == 'G' and not green_allowed(t, p, active, retained, seen, polls[j-1][0]-start):
                    withheld[t//300] += 1
                    continue
                if t in added or retained[p][t] != '?':
                    raise ValueError('Repeated or known tick')
                added[t] = color
        bins = []
        for j in range(12):
            counts = Counter(added.get(t) for t in range(j*300, j*300+300))
            unknown = retained[p][j*300:j*300+300].count('?')
            bins.append(dict(unknown=unknown, green=counts['G'], red=counts['R'], yellow=counts['Y'],
                             withheld=withheld[j], remaining=unknown-sum(counts[k] for k in 'GYR')))
        out[p] = dict(bins=bins, excluded=dict(excluded), ticks=sorted(added.items()))
    return out
