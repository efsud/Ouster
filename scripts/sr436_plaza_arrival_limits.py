"""Plaza WB, November only. Can the recorded pattern of admissions and the
archived service coexist? Check necessary mass and time conditions without
changing a signal, replaying demand or assigning a path to any vehicle.
"""
import fcntl
from itertools import accumulate
import json
from math import fsum, isfinite
import os
from pathlib import Path

if __package__:
    from . import sr436_plaza_flow_balance as flow
else:
    import sr436_plaza_flow_balance as flow

cells = flow.cells
check, close, digest, EPS = flow.check, flow.close, flow.digest, flow.EPS
OUT = cells.FOLDER/'nov-plaza-arrival-limits.json'
WEB = cells.STATIC/'florida-simulation-plaza-arrival-limits.local.json'
CYCLES = cells.FOLDER/'nov-plaza-cycles.json'
INPUTS = [Path(__file__), flow.OUT, cells.OUTPUT, cells.OBS, cells.tags.CONTROL, cells.CLOCK, cells.RAMP, CYCLES]
REFERENCE = cells.ROOT/'data/mgctm/local-approaches/nov-4.json'


def area_bounds(row, offset, starts_at_recording):
    """Each completion belongs to one interval. Subtract a possible overhang
    only once across all three cells. Keep the cell-by-cell bound as well.
    """
    separate = fsum(cells.contribution(row, offset, starts_at_recording)['minimum'])
    def retained(g):
        overhang = 0. if starts_at_recording else cells.outside(g, offset)
        return max(0., g['seconds']+g['n']*3*cells.FREE-overhang)
    together = max(fsum(retained(g) for g in row[k].values()) for k in cells.PARTITIONS)
    exact = fsum(cells.elapsed(row['all']))
    floor = max(together, separate)
    check(floor <= exact+EPS)
    if starts_at_recording or not row['all']['crossesBin']:
        close(floor, exact)
    return dict(separate=separate, joint=together, floor=floor)


def cumulative(values):
    return list(accumulate(values, initial=0.))


def envelopes(n, start, total, exits, space, rate, lag, pins=None, supply=None):
    """Tight cumulative admissions limits at every second of a relaxation.

    Include up to lag following departures to enforce the crossing time
    even across bin boundaries. All initial stock may leave immediately.
    """
    check(type(n) is int and n > 0 and type(lag) is int and lag > 0)
    check(n <= len(exits) <= n+lag and all(isfinite(x) for x in (space, rate, start, total)))
    check(rate > 0 and space > 0 and -EPS <= start <= space+EPS and total >= 0)
    check(all(isfinite(x) and -EPS <= x <= rate+EPS for x in exits))
    y = cumulative(exits)
    lo = [max(0., y[min(t+lag, len(exits))]-start) for t in range(n+1)]
    hi = [min(total, y[t]+space-start) for t in range(n+1)]
    hi[0], lo[-1] = min(0., hi[0]), max(total, lo[-1])
    if supply is not None:
        lower, upper = supply
        check(len(lower) == len(upper) == n+1)
        for k in range(n+1):
            check(isfinite(lower[k]) and isfinite(upper[k]))
            lo[k], hi[k] = max(lo[k], lower[k]), min(hi[k], upper[k])
    for k, v in (pins or {}).items():
        check(type(k) is int and 0 <= k <= n and isfinite(v))
        lo[k], hi[k] = max(lo[k], v), min(hi[k], v)
    # Intersect each local interval with the range reachable from its
    # neighbors. Both resulting paths attain their corresponding bounds.
    for t in range(1, n+1):
        lo[t] = max(lo[t], lo[t-1])
        hi[t] = min(hi[t], hi[t-1]+rate)
    for t in reversed(range(n)):
        lo[t] = max(lo[t], lo[t+1]-rate)
        hi[t] = min(hi[t], hi[t+1])
    if any(l > u+EPS for l, u in zip(lo, hi)):
        return None
    for path in (lo, hi):
        close(path[0], 0.)
        close(path[-1], total)
        check(all(-EPS <= b-a <= rate+EPS for a, b in zip(path, path[1:])))
        for t, x in enumerate(path):
            check(y[min(t+lag, len(exits))]-EPS <= start+x <= y[t]+space+EPS)
    return lo, hi


def stock_time(start, x, y):
    """X and Y are cumulative. Index t refers to the start of second t."""
    check(len(y) >= len(x) > 1)
    return fsum(start+v-y[t] for t, v in enumerate(x[:-1]))


def closest(bounds, target, width):
    """Closest five-second totals in half-L1 distance. At each endpoint
    project the intended increment onto the tight feasible interval.
    """
    lo, hi = bounds
    check(type(width) is int and width > 0 and len(lo) == len(hi) == width*len(target)+1)
    check(all(isfinite(v) and v >= 0 for v in target))
    close(fsum(target), hi[-1])
    pins = {0: 0.}
    changes = []
    for j, inc in enumerate(target, 1):
        k = j*width
        wanted = pins[k-width]+inc
        pins[k] = min(hi[k], max(lo[k], wanted))
        changes.append(pins[k]-wanted)
    close(fsum(changes), 0.)
    return pins, fsum(abs(d) for d in changes)/2


def admission_check(entries, exits, start, observed, space, rate, lag=3, width=5):
    """Five-second observations normalized to the total simulated admissions
    of this interval. No use as model inputs. All service counts here.
    """
    n, total, measured = len(entries), fsum(entries), sum(observed)
    check(n == width*len(observed) and total > 0 and measured > 0)
    check(all(type(x) is int and x >= 0 for x in observed))
    check(all(isfinite(x) and -EPS <= x <= rate+EPS for x in entries))
    x, y = cumulative(entries), cumulative(exits)
    args = n, start, total, exits, space, rate, lag
    bounds = envelopes(*args)
    check(bounds is not None, 'Archived gate flows incompatible with boundary conditions')
    lo, hi = bounds
    check(all(l-EPS <= a <= u+EPS for l, a, u in zip(lo, x, hi)))
    time = stock_time(start, x, y)
    close(time, start*n+fsum((n-1-t)*(a-b) for t, (a, b) in enumerate(zip(entries, exits))))
    target = [v*total/measured for v in observed]
    pins = {i*width: v for i, v in enumerate(cumulative(target))}
    exact = envelopes(*args, pins)
    nearest, shifted = closest(bounds, target, width)
    witness = envelopes(*args, nearest)
    check(witness is not None, 'Incompatible projected totals')
    check((exact is None) == (shifted > EPS))
    difference = fsum(abs(x[i+width]-x[i]-q) for i, q in zip(range(0, n, width), target))/2
    check(shifted <= difference+EPS and difference <= total+EPS)
    first = fsum(i*width*v for i, v in enumerate(observed))/measured
    departure = fsum(exits[:n])
    model = fsum(t*v for t, v in enumerate(entries))/total
    # Model minus observed. Positive means the recorded profile is earlier.
    def violation(needed):
        t, gap = max(((k, needed(k, v)) for k, v in pins.items()), key=lambda r: r[1])
        return dict(mass=max(0., gap), second=t if gap > EPS else None)
    shortage = violation(lambda k, v: y[k]-start-v)
    pipeline = violation(lambda k, v: y[min(k+lag, len(exits))]-start-v)
    excess = violation(lambda k, v: start+v-y[k]-space)
    overloaded = fsum(max(0., q-rate*width) for q in target)
    check(max(shortage['mass'], pipeline['mass'], excess['mass'], overloaded) <= shifted+EPS)
    def range_for(pair):
        return [stock_time(start, path, y) for path in pair] if pair is not None else None
    return dict(begin=start, end=start+total-departure, entered=total, left=departure,
                measured=measured, time=time, modelMean=model, measuredFirst=first,
                continuousLead=[model-first-width, model-first], slotLead=[model-first-width+1, model-first],
                anyArea=range_for(bounds), exactArea=range_for(exact), witnessArea=range_for(witness),
                minimumMoved=shifted, difference=difference, shortage=shortage, pipeline=pipeline,
                excess=excess, overloaded=overloaded)


def supply_limits(supply, initial, space, rate, lag, width=5):
    """Optimistic cumulative upper supply at Plaza from Palm, and a
    necessary lower bound from link storage. Permit any placement of
    incoming mass within each measured simulation block, up to capacity.
    """
    check(type(lag) is int and lag >= 1 and type(width) is int and width > 0 and len(supply) > 0)
    check(0 <= initial <= space and isfinite(space) and isfinite(rate) and rate > 0)
    low, high = [initial-space], [initial]
    offset = initial
    for amount in supply:
        check(0 <= amount <= width*rate+EPS)
        for i in range(1, width+1):
            low.append(offset+max(0., amount-(width-i)*rate)-space)
            high.append(offset+min(amount, i*rate))
        offset += amount
    return low, [high[max(0, k-lag)] for k in range(len(high))], high


def upstream_checks(control, obs, bins, model):
    """Only the timed case archives five-second upstream fluxes."""
    import subprocess
    js = """
const w=require('./dashboard/static/florida-simulation-westbound.local.json');
const m=require('./dashboard/static/florida-simulation-engine.js').network({sites:w.geometry},w.physics);
const links=m.cells.filter(c=>c.approach==='4E'&&!c.inside);
const adj=[...new Set(m.edges.filter(e=>links.some(c=>c.id===e.to)).map(e=>e.from+','+e.to))];
process.stdout.write(JSON.stringify({links,adj}));
"""
    net = json.loads(subprocess.check_output(['node', '-e', js], cwd=cells.ROOT))
    links = net['links']
    check([x['id'] for x in links] == list(range(125, 132)))
    check(set(net['adj']) == {f'{k},{k+1}' for k in range(125, 131)} | {'167,125', '177,125', '181,125'})
    length, storage = (fsum(r[key] for r in links) for key in ('dx', 'storage'))
    size, rate = model
    for link in links:
        close(link['capacity'], rate)
        check(0 < link['speed'] <= link['dx'])
    cycles = json.loads(CYCLES.read_bytes())
    check(cycles['start'] == obs['start'] and len(cycles['five']) == 720)
    for name, sha in cycles['hashes'].items():
        check(digest(cells.ROOT/name) == sha)
    five = cycles['five']
    trace = control['run']['trace']
    begin = five[0]['upstream']
    supply = [s['fromSide']+s['fromPalm'] for s in five]
    opening = begin
    for j, r in enumerate(five):
        t = j*5
        check(r['t'] == t and r['observed'] == obs['entries'][j])
        check(min(r['fromSide'], r['fromPalm']) >= 0 and -EPS <= opening <= storage+EPS)
        close(r['upstream'], opening)
        close(r['entry'], fsum(s['entry'] for s in trace[t:t+5]))
        close(r['exit'], fsum(s['service'] for s in trace[t:t+5]))
        opening += supply[j]-r['entry']
    check(-EPS <= opening <= storage+EPS)
    low, high, instant = supply_limits(supply, begin, storage, rate, len(links))
    results = []
    passed = 0.
    for j, b in enumerate(bins):
        t = j*300
        sl = slice(t, t+301)
        extra = ([x-passed for x in low[sl]], [x-passed for x in high[sl]])
        x = cumulative([s['entry'] for s in trace[t:t+300]])
        check(all(l-EPS <= v <= u+EPS for l, u, v in zip(*extra, x)))
        exits = [s['service'] for s in trace[t:t+303]]
        args = (300, b['begin'], b['entered'], exits, size, rate, 3)
        limits = envelopes(*args, supply=extra)
        check(limits is not None)
        measured = obs['entries'][60*j:60*(j+1)]
        target = [v*b['entered']/b['measured'] for v in measured]
        pins, moved = closest(limits, target, 5)
        witness = envelopes(*args, pins, supply=extra)
        check(witness is not None)
        def shortfall(upper):
            gap, index = max((passed+v-upper[t+i*5], i*5) for i, v in enumerate(cumulative(target)))
            return dict(mass=max(0., gap), second=index if gap > EPS else None)
        now, fast = shortfall(instant), shortfall(high)
        check(now['mass'] <= fast['mass']+EPS)
        check(max(fast['mass'], b['minimumMoved']) <= moved+EPS and moved <= b['difference']+EPS)
        y = cumulative(exits)
        areas = [stock_time(b['begin'], path, y) for path in limits]
        check(b['anyArea'][0]-EPS <= areas[0] <= b['time']+EPS)
        check(b['time']-EPS <= areas[1] <= b['anyArea'][1]+EPS)
        flux = five[60*j:60*(j+1)]
        # Even if the whole opening link inventory is at the 70 m gate
        # and Palm can release an entire block at its first instant, an
        # entrant from that block still needs seven upstream updates.
        released = cumulative(supply[60*j:60*(j+1)])
        optimistic = [min(b['entered'], flux[0]['upstream']+released[max(0, (k-len(links)+4)//5)])
                      for k in range(301)]
        # This looser upper bound even credits the opening link at k=0.
        ceiling = stock_time(b['begin'], optimistic, y)
        check(areas[1] <= ceiling+EPS)
        results.append(dict(instant=now, fast=fast, minimumMoved=moved, anyArea=areas, looseCeiling=ceiling,
                            fromPalm=fsum(s['fromPalm'] for s in flux), fromSide=fsum(s['fromSide'] for s in flux),
                            begin=flux[0]['upstream'], end=flux[0]['upstream']+fsum(supply[60*j:60*(j+1)])-b['entered']))
        passed += b['entered']
    close(opening, results[-1]['end'])
    return dict(bins=results, length=length, storage=storage, steps=len(links))


def window(w, rows, cases, link):
    start, stop = w['first']-1, w['last']
    status = {k: w[k] for k in ('first', 'last', 'n', 'scored', 'flagged')}
    parts = [area_bounds(rows[i], (i-start)*300, start == 0) for i in range(start, stop)]
    times = {k: fsum(p[k] for p in parts) for k in parts[0]}
    close(times['separate'], fsum(w['minimum']))
    result = {}
    for case in cases:
        bins = case['bins'][start:stop]
        name = case['name']
        area = fsum(b['time'] for b in bins)
        close(area, fsum(w['simulated'][name]))
        elapsed = 300*len(bins)
        entered, left = (fsum(b[f] for b in bins) for f in ('entered', 'left'))
        close(bins[0]['begin']+entered-left, bins[-1]['end'])
        check(entered > 0 and left > 0)
        deficit = max(0., times['floor']-area)
        limits = {k: [fsum(b[k][i] for b in bins) for i in range(2)]
                  for k in ('anyArea', 'witnessArea')}
        check(limits['anyArea'][0]-EPS <= area <= limits['anyArea'][1]+EPS)
        lead = [fsum(b['entered']*b['continuousLead'][i] for b in bins)/entered for i in range(2)]
        result[name] = dict(area=area, deficit=deficit, entered=entered, left=left,
                            earlierBy=deficit/entered, laterBy=deficit/left, addStock=deficit/elapsed,
                            incompatible=sum(b['exactArea'] is None for b in bins),
                            minimumMoved=fsum(b['minimumMoved'] for b in bins),
                            difference=fsum(b['difference'] for b in bins), continuousLead=lead, **limits)
    blocks = link[start:stop]
    high = fsum(s['anyArea'][1] for s in blocks)
    supply = dict(maxArea=high, deficit=max(0., times['floor']-high),
                  looseCeiling=fsum(s['looseCeiling'] for s in blocks),
                  minimumMoved=fsum(s['minimumMoved'] for s in blocks),
                  maxAdvance=(high-result['timed']['area'])/result['timed']['entered'])
    return dict(**status, **times, cases=result, upstream=supply)


def build():
    before = [digest(p) for p in INPUTS]
    account = flow.verify()
    packet = json.loads(cells.OUTPUT.read_bytes())['packet']
    obs, control, clock, ramp = (json.loads(p.read_bytes()) for p in INPUTS[3:7])
    reference = json.loads(REFERENCE.read_bytes())
    check(reference['start'] == packet['start'] == obs['start'] == account['start'])
    check(digest(REFERENCE) == obs['source'][0])
    entries = obs['entries']
    check(len(entries) == 720)
    for j, row in enumerate(reference['gates']['70']):
        check(row['count'] == sum(entries[60*j:60*j+60]))
    _, _, size, rate = flow.physics(cells.cell_geometry())
    runs = [control['run']]+[trial['run'] for trial in clock['trials']+ramp['late']]
    check(len(account['cases']) == len(runs) == 5 and len(reference['gates']['70']) == 12)
    cases = []
    for case, run in zip(account['cases'], runs):
        trace = run['trace']
        bins = []
        for j, group in enumerate(case['bins']):
            i = j*300
            rec = admission_check([t['entry'] for t in trace[i:i+300]],
                                  [t['service'] for t in trace[i:i+303]],
                                  fsum(s['begin'] for s in group), entries[60*j:60*j+60], 3*size, rate)
            close(rec['end'], fsum(s['end'] for s in group))
            close(rec['time'], fsum(s['time'] for s in group))
            bins.append(rec)
        cases.append(dict(name=case['name'], bins=bins))
    check(cases[0]['name'] == 'timed')
    upstream = upstream_checks(control, obs, cases[0]['bins'], (3*size, rate))
    windows = [window(w, obs['rows'], cases, upstream['bins']) for w in packet['windows']]
    check(len(windows) == 78 and before == [digest(p) for p in INPUTS])
    return dict(source=before, packet=dict(version=1, start=packet['start'], flags=packet['flags'],
                                           space=3*size, rate=rate, cases=cases, windows=windows, upstream=upstream))


def verify():
    result = build()
    check(result == json.loads(OUT.read_bytes()), 'Stored boundary study changed')
    check(result['packet'] == json.loads(WEB.read_bytes()), 'Local timing data changed')
    return result['packet']


if __name__ == '__main__':
    os.umask(0o077)
    with (cells.FOLDER/'work.lock').open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        cells.gaps.save(OUT, result)
        cells.gaps.save(WEB, result['packet'])
        hour = next(w for w in verify()['windows'] if w['first'] == 1 and w['last'] == 12)
        for name, c in hour['cases'].items():
            print(name, c['incompatible'], round(c['minimumMoved'], 3), round(c['entered'], 3))
        print('Checked', digest(OUT))
