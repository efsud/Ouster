"""November Plaza WB. Test unscaled upstream and downstream counts separately.
Only aggregate event volumes in a permissive time window are compared.
No vehicle identities, clock changes, new signal states or CTM runs.
"""
from collections import deque
import fcntl
import json
from math import fsum, isfinite
import os
from pathlib import Path

if __package__:
    from . import sr436_plaza_arrival_limits as gates
else:
    import sr436_plaza_arrival_limits as gates

cells = gates.cells
check, close, digest, EPS = gates.check, gates.close, gates.digest, gates.EPS
SIGNAL = cells.ROOT/'data/mgctm/phase-study-20261214/nov-signals.json'
INPUTS = [Path(__file__), gates.OUT, cells.OBS, cells.tags.CONTROL, gates.CYCLES, SIGNAL]
OUT = cells.FOLDER/'nov-plaza-coverage.json'
WEB = cells.STATIC/'florida-simulation-plaza-coverage.local.json'
TOLERANCES = (0, 1, 2, 5, 10, 15, 30, 60)


def allocate(counts, lo, hi, rate, slack, width):
    """Construct a feasible volume covering the earliest expiring mass first.
    Unobserved flow may fill any remaining required minimum at each step.
    """
    pending = deque()
    n, j, used, taken = len(lo)-1, 0, 0., 0.
    for t in range(n):
        while j < len(counts) and width*j-slack <= t:
            if counts[j]:
                pending.append((width*(j+1)+slack, counts[j]))
            j += 1
        while pending and pending[0][0] <= t:
            pending.popleft()
        limit = min(used+rate, hi[t+1])
        before = used
        while pending and used < limit:
            deadline, amount = pending.popleft()
            flux = min(limit-used, amount)
            used += flux
            if flux < amount:
                pending.appendleft((deadline, amount-flux))
                break
        taken += used-before
        used = max(used, lo[t+1])
        check(before-EPS <= used <= limit+EPS)
    close(used, lo[-1])
    check(0 <= taken <= min(used, fsum(counts))+EPS)
    return taken


def deficits(counts, lo, hi, rate, slack, width):
    """Independent upper bound on overlap via disjoint observation groups.

    For observations i..j-1, usable simulated mass cannot exceed
    min(U[b]-L[a], rate*(b-a)). Optimize the sum of positive shortfalls
    over disjoint groups using two running maxima. Only observation groups
    need to be disjoint. Their allowed simulation times may overlap.
    """
    n, prefix, best = len(lo)-1, 0, 0.
    starts = [None]*len(counts)
    left = capped = (-float('inf'), 0)
    for i, count in enumerate(counts):
        a, b = max(0, i*width-slack), min(n, (i+1)*width+slack)
        left = max(left, (best-prefix+lo[a], i))
        capped = max(capped, (best-prefix+rate*a, i))
        prefix += count
        score, j = max((left[0]+prefix-hi[b], left[1]), (capped[0]+prefix-rate*b, capped[1]))
        if score > best+1e-10:
            best, starts[i] = score, j

    # Recompute the bound using only the selected intervals.
    windows = []
    j = len(counts)
    while j > 0:
        i = starts[j-1]
        if i is None:
            j -= 1
            continue
        a, b = max(0, i*width-slack), min(n, j*width+slack)
        upper = max(0., min(hi[b]-lo[a], rate*(b-a)))
        observed = sum(counts[i:j])
        check(observed > upper)
        windows.append(dict(start=i*width, end=j*width, allowedStart=a, allowedEnd=b,
                            observed=observed, upper=upper, missing=observed-upper))
        j = i
    close(best, fsum(w['missing'] for w in windows))
    return list(reversed(windows))


def compare(counts, bounds, rate, slack, width=5):
    """Return the exact deficit only when the construction attains the bound."""
    check(type(slack) is int and slack >= 0 and type(width) is int and width > 0)
    check(isfinite(rate) and rate > 0 and len(counts) > 0)
    check(all(type(x) is int and x >= 0 for x in counts))
    lo, hi = bounds
    check(len(lo) == len(hi) == width*len(counts)+1)
    close(lo[0], 0.)
    close(hi[0], 0.)
    close(lo[-1], hi[-1])
    check(all(l <= h+EPS for l, h in zip(lo, hi)))
    for path in (lo, hi):
        check(all(-EPS <= b-a <= rate+EPS for a, b in zip(path, path[1:])))
    matched = allocate(counts, lo, hi, rate, slack, width)
    groups = deficits(counts, lo, hi, rate, slack, width)
    missing = fsum(w['missing'] for w in groups)
    close(missing+matched, sum(counts))
    return missing, groups


def inputs():
    packet = gates.verify()
    obs, control, cycles, signals = (json.loads(p.read_bytes()) for p in INPUTS[2:])
    start = packet['start']
    check(all(r['start'] == start for r in (obs, control, cycles, signals)))
    check(len(obs['entries']) == len(obs['completions']) == len(cycles['five']) == 720)
    check(signals['sites'][4]['name'] == 'Plaza Entrance' and signals['sites'][5]['name'] == 'Palm Springs Dr')
    plaza, palm = [''.join(state[1]*n for n, state in site['replay']) for site in signals['sites'][4:6]]
    geometry = json.loads(cells.tags.WEST.read_bytes())['geometry']
    check(geometry[4]['approaches']['E']['phases'] == [2, 5, 2])
    for k in (4, 5):
        check(geometry[k]['approaches']['E']['phases'][0] == 2)
        check(geometry[k]['name'] == signals['sites'][k]['name'])
    five = cycles['five']
    trace = control['run']['trace']
    check(plaza == ''.join(s['phase'] for s in trace) == ''.join(s['phase'] for s in five))
    check(len(plaza) == len(palm) == 3600 and set(plaza+palm) <= set('GYR?'))
    x = gates.cumulative(s['entry'] for s in trace)
    y = gates.cumulative(s['service'] for s in trace)
    measured = json.loads(cells.OUTPUT.read_bytes())['packet']['tags']['rows']
    for j, s in enumerate(five):
        check(s['observed'] == obs['entries'][j] and s['completed'] == obs['completions'][j])
        close(s['segment'], five[0]['segment']+x[5*j]-y[5*j])
        if 'G' not in palm[5*j:5*j+5]:
            close(s['fromPalm'], 0.)
    for j, r in enumerate(measured):
        check(r['n'] == sum(obs['completions'][j*60:(j+1)*60]))
        check(r['reasons'] == packet['flags'][j]['reasons'])
    rate = packet['rate']
    check(packet['upstream']['steps'] == 7)
    supply = [s['fromPalm']+s['fromSide'] for s in five]
    lower, upper, _ = gates.supply_limits(supply, five[0]['upstream'], packet['upstream']['storage'], rate, 7)
    args = (3600, five[0]['segment'], x[-1], [s['service'] for s in trace], packet['space'], rate, 3)
    pins = {k: x[k] for k in range(0, 3601, 300)}
    # With only upstream conditions, intersect supply with the fastest
    # reachable curves from the two neighboring fixed five-minute totals.
    low, high = [], []
    for t in range(3601):
        i = t//300*300
        j = min(i+300, 3600)
        low.append(max(lower[t], x[i], x[j]-(j-t)*rate))
        high.append(min(upper[t], x[j], x[i]+(t-i)*rate))
    # A gate-only ceiling. Ignore movement mix, queues and available
    # traffic. Use a single shared capacity when 2 OR 5 reports green.
    # The actual phase history, including every unknown, stays intact.
    phase5 = ''.join(state[4]*n for n, state in signals['sites'][4]['replay'])
    check(len(phase5) == len(plaza) and set(phase5) <= set('GYR?'))
    capacity = [rate if 'G' in (v, u) else 0. for v, u in zip(plaza, phase5)]
    check(all(t['service'] <= limit+EPS for t, limit in zip(trace, capacity)))
    opportunities = gates.cumulative(capacity)
    bounds = dict(fixed=(x, x), palm=(low, high), plaza=gates.envelopes(*args, pins),
                  both=gates.envelopes(*args, pins, (lower, upper)),
                  freeBins=gates.envelopes(*args, None, (lower, upper)), service=(y, y),
                  greenCapacity=(opportunities, opportunities))
    for name, pair in bounds.items():
        check(pair is not None)
        path = opportunities if name == 'greenCapacity' else y if name == 'service' else x
        check(all(l-EPS <= v <= h+EPS for l, v, h in zip(pair[0], path, pair[1])))
    return packet, obs, bounds, five, plaza, palm


def release_window(w, five, plaza, palm):
    """How much could reach the downstream gate, given the actual
    simulated opening stock and releases? Allow all initial stock to go.
    """
    a, b = w['allowedStart'], w['allowedEnd']
    check(a % 5 == b % 5 == 0 and b-a >= 10)
    segment, upstream = five[a//5]['segment'], five[a//5]['upstream']
    can_arrive = five[a//5:(b-10)//5]
    through, side = (fsum(s[k] for s in can_arrive) for k in ('fromPalm', 'fromSide'))
    maximum = segment+upstream+through+side
    instant = segment+upstream+fsum(s['fromPalm']+s['fromSide'] for s in five[a//5:b//5])
    close(w['upper'], fsum(s['exit'] for s in five[a//5:b//5]))
    check(w['upper'] <= maximum+EPS and maximum <= instant+EPS)
    def colors(clock):
        return {c: clock.count(c) for c in 'GYR?'}
    return dict(**w, segment=segment, upstream=upstream, through=through, side=side, ceiling=maximum,
                immediate=instant, plaza=colors(plaza[a:b]), palm=colors(palm[a:b-10]))


def ranges(packet):
    flags = packet['flags']
    supported = [i for i, f in enumerate(flags) if not f['reasons']]
    clean = [i for i in supported if not any(flags[i].values())]
    return dict(hour=list(range(12)), early=list(range(6)), later=list(range(6, 12)),
                interior=list(range(1, 11)), scored=supported, unflagged=clean,
                **{str(i+1): [i] for i in range(12)})


def build():
    original = [digest(p) for p in INPUTS]
    packet, obs, bounds, five, plaza, palm = inputs()
    rate = packet['rate']
    stats, examples = {}, {}
    for key, bins in ranges(packet).items():
        choose = [j//60 in bins for j in range(720)]
        entries, completions = [[x if keep else 0 for x, keep in zip(obs[name], choose)]
                                for name in ('entries', 'completions')]
        missing = {}
        for mode, limits in bounds.items():
            counts = completions if mode in ('service', 'greenCapacity') else entries
            series = []
            for s in TOLERANCES:
                value, conflicts = compare(counts, limits, rate, s)
                series.append(value)
                if s == 5 and mode == 'service':
                    # Retain only conflicts within selected observation bands.
                    # Do not turn zeros of a masked group into count evidence.
                    groups = [release_window(w, five, plaza, palm) for w in conflicts
                              if all(choose[w['start']//5:w['end']//5])]
                    examples[key] = sorted(groups, key=lambda w: -w['missing'])
            check(all(x+EPS >= y for x, y in zip(series, series[1:])))
            missing[mode] = series
        for i in range(len(TOLERANCES)):
            check(missing['greenCapacity'][i] <= missing['service'][i]+EPS)
            check(max(missing['palm'][i], missing['plaza'][i], missing['freeBins'][i]) <= missing['both'][i]+EPS)
            check(missing['both'][i] <= missing['fixed'][i]+EPS)
        # Report a single illustration of the largest deficit from one
        # certifying set. Alternative equally strong witnesses may exist.
        stats[key] = dict(bins=[k+1 for k in bins], entries=sum(entries), completions=sum(completions),
                          missing=missing, example=next(iter(examples[key]), None))

    # Test observations whose full ±5 s support falls within the hour
    # and within an uninterrupted green on the assumed Plaza phase.
    green = {}
    for key in ('hour', 'scored', 'unflagged'):
        kept = stats[key]['bins']
        counts = []
        for j, mass in enumerate(obs['completions']):
            a, b = 5*j-5, 5*j+10
            use = (0 <= a < b <= 3600 and plaza[a:b] == 'G'*15 and
                   all(k+1 in kept for k in range(a//300, (b-1)//300+1)))
            counts.append(mass if use else 0)
        missing, _ = compare(counts, bounds['service'], rate, 5)
        green[key] = dict(completions=sum(counts), missing=missing)
    check(original == [digest(p) for p in INPUTS])
    packet = dict(version=1, start=packet['start'], flags=packet['flags'], tolerances=list(TOLERANCES),
                  stats=stats, green=green)
    return dict(source=original, examples=examples, packet=packet)


def verify():
    result = build()
    check(result == json.loads(OUT.read_bytes()), 'Saved Plaza coverage results changed')
    check(result['packet'] == json.loads(WEB.read_bytes()), 'Stale Plaza coverage data')
    return result


if __name__ == '__main__':
    os.umask(0o077)
    with (cells.FOLDER/'work.lock').open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        cells.gaps.save(OUT, result)
        cells.gaps.save(WEB, result['packet'])
        print('Checked', len(verify()['packet']['stats']), 'observation selections', digest(OUT))
