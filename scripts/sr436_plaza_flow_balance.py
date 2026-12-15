"""Localize the non-free part of Plaza WB occupancy from archived aggregates.
Invert only the three shared cells. Never run or modify a corridor experiment.
"""
import fcntl
import json
from math import fsum, isfinite
from pathlib import Path
import os

if __package__:
    from . import sr436_plaza_cells as cells
else:
    import sr436_plaza_cells as cells

check, close, digest = cells.check, cells.close, cells.digest
OUT = cells.FOLDER/'nov-plaza-flow-balance.json'
SOURCE = [Path(__file__), cells.OUTPUT, cells.tags.CONTROL, cells.CLOCK, cells.RAMP]
PHASES = ('G', 'Y', 'R', '?')
EPS = 1e-7


def physics(mesh):
    ratios = [(c['speed']/c['dx'], c['wave']/c['dx'], c['storage'], c['capacity']) for c in mesh]
    check(len(ratios) == 3 and len(set(ratios)) == 1)
    a, b, space, cap = ratios[0]
    check(0 < a <= 1 and 0 < b <= 1 and cap > 0)
    close(cap/a+cap/b, space)
    return ratios[0]


def reconstruct(entries, exits, last, areas, model):
    """Find the unique opening split using the first-cell time integral.
    last[t] is the stock at the start of second t in the third cell.
    """
    a, b, space, cap = model
    n = len(entries)
    check(n == len(exits) == len(last) and n > 0 and len(areas) == 3)
    for values in (entries, exits, last, areas):
        check(all(isfinite(x) and x >= -EPS for x in values))
    close(fsum(last), areas[2])
    # Sum N[t] = N[0] + sum_{s<t}(entry[s]-exit[s]) over all n instants.
    total = (fsum(areas)-fsum((n-1-t)*(x-y) for t, (x, y) in enumerate(zip(entries, exits))))/n
    first_two = []
    for x, y, d in zip(entries, exits, last):
        first_two.append(total-d)
        total += x-y
    check(all(-EPS <= x <= 2*space+EPS for x in first_two))

    def split(u):
        # The numerical extension outside physical stocks stays monotone.
        # Only the final recovered path is used and checked as physical.
        area = 0.
        for x, s in zip(entries, first_two):
            area += u
            u += x-min(a*u, cap, b*(space-s+u))
        return area

    lo = max(0., first_two[0]-space)
    hi = min(space, max(lo, first_two[0]))
    check(lo <= space+EPS and split(lo)-EPS <= areas[0] <= split(hi)+EPS, 'Opening stock cannot reproduce time')
    for _ in range(55):
        mid = (lo+hi)/2
        if split(mid) < areas[0]:
            lo = mid
        else:
            hi = mid
    start = [(lo+hi)/2, first_two[0]-(lo+hi)/2, last[0]]
    stock = start[:]
    states, flows = [], []
    for t, (x, y) in enumerate(zip(entries, exits)):
        close(stock[2], last[t])
        close(stock[0]+stock[1], first_two[t])
        check(all(-EPS <= v <= space+EPS for v in stock), 'Infeasible stock')
        send = [min(cap, a*v) for v in stock]
        receive = [min(cap, max(0., b*(space-v))) for v in stock]
        f = [x, min(send[0], receive[1]), min(send[1], receive[2]), y]
        check(x <= receive[0]+EPS and y <= send[2]+EPS and min(f) >= -EPS, 'Infeasible boundary transfer')
        states.append(stock)
        flows.append(f)
        stock = [stock[i]+f[i]-f[i+1] for i in range(3)]
    check(all(-EPS <= v <= space+EPS for v in stock))
    for i in range(3):
        close(fsum(s[i] for s in states), areas[i])
        close(stock[i]-start[i], fsum(f[i]-f[i+1] for f in flows))
    return states, flows, stock


def summarize(states, flows, final, phases, model):
    """Partition occupancy in the same order as the sending calculation.
    An accounting identity, not a delay or stop count for completed paths.
    """
    a, _, _, cap = model
    check(len(states) == len(flows) == len(phases) and set(phases) <= set(PHASES))
    result = []
    for i in range(3):
        entry = fsum(f[i] for f in flows)
        out = fsum(f[i+1] for f in flows)
        time = fsum(s[i] for s in states)
        rate = [min(a*s[i], cap) for s in states]
        capped = fsum(max(0., s[i]-cap/a) for s in states)
        remainder = [(r-f[i+1])/a for r, f in zip(rate, flows)]
        check(min(remainder) >= -EPS)
        by_phase = {p: fsum(v for v, flag in zip(remainder, phases) if flag == p) for p in PHASES}
        residual = fsum(remainder)
        close(fsum(by_phase.values()), residual)
        close(time, out/a+capped+residual)
        close(final[i]-states[0][i], entry-out)
        result.append(dict(begin=states[0][i], end=final[i], maximum=max(s[i] for s in states),
                           entered=entry, left=out, time=time, reference=out/a, aboveCapacity=capped,
                           unsent=residual, nonFree=capped+residual, unsentByPhase=by_phase))
    return result


def account(run, name, totals, model):
    trace = run['trace']
    check(len(trace) == 3600 and len(totals) == 12)
    check([r['t'] for r in trace] == list(range(3600)))
    entries, exits, last, phases = ([r[k] for r in trace] for k in ('entry', 'service', 'stock', 'phase'))
    for r in trace:
        close(r['service'], r['phase2']+r['phase5'])
        if r['phase'] != 'G':
            close(r['phase2'], 0.)
    bins = []
    all_states, all_flows = [], []
    final = None
    for j, targets in enumerate(totals):
        sl = slice(j*300, (j+1)*300)
        states, flows, end = reconstruct(entries[sl], exits[sl], last[sl], targets, model)
        if final is not None:
            for v, w in zip(final, states[0]):
                close(v, w)
        final = end
        stats = summarize(states, flows, final, phases[sl], model)
        close(stats[0]['entered'], run['bins']['4E'][j]['count'])
        close(stats[2]['left'], run['bins']['4E'][j]['service'])
        bins.append(stats)
        all_states.extend(states)
        all_flows.extend(flows)
    hour = summarize(all_states, all_flows, final, phases, model)
    # Separate inversion over the entire hour must reproduce every inventory.
    full_states, _, full_end = reconstruct(entries, exits, last, list(map(fsum, zip(*totals))), model)
    mismatch = max(abs(x-y) for left, right in zip(full_states+[full_end], all_states+[final])
                   for x, y in zip(left, right))
    check(mismatch < EPS)
    for i in range(3):
        for field in ('entered', 'left', 'time', 'reference', 'aboveCapacity', 'unsent', 'nonFree'):
            close(hour[i][field], fsum(b[i][field] for b in bins))
    return dict(name=name, hour=hour, bins=bins, wholeHourDiscrepancy=mismatch)


def build():
    initial = [digest(p) for p in SOURCE]
    packet = cells.verify()
    model = physics(cells.cell_geometry())
    control, clock, ramp = (json.loads(f.read_bytes()) for f in SOURCE[2:])
    runs = [control['run']]+[trial['run'] for trial in clock['trials']+ramp['late']]
    intervals = [w for w in packet['windows'] if w['first'] == w['last']]
    check([w['first'] for w in intervals] == list(range(1, 13)))
    result = [account(run, name, [w['simulated'][name] for w in intervals], model)
              for run, name in zip(runs, ['timed']+cells.SENSITIVITY)]
    check(len(result) == 5 and initial == [digest(p) for p in SOURCE])
    return dict(version=1, start=packet['start'], source=initial, cases=result)


def verify():
    data = build()
    check(data == json.loads(OUT.read_bytes()), 'Cell flow checks changed')
    return data


if __name__ == '__main__':
    os.umask(0o077)
    with (cells.FOLDER/'work.lock').open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        cells.gaps.save(OUT, build())
        for c in verify()['cases']:
            print(c['name'], [round(row['nonFree'], 3) for row in c['hour']])
        print('Verified', digest(OUT))
