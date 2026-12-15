"""How much Plaza WB traversal time fell after the missing reports?

Use the locked November timed CTM, observed five-second counts and archived
phase-at-entry totals. No replays, gap filling or individual track exports.
"""
from hashlib import sha256
from itertools import groupby
from math import ceil, floor, fsum, isfinite
from pathlib import Path
import fcntl
import json
import os

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT / 'data/mgctm/ctm-followup-20261214'
WEB = ROOT / 'dashboard/static'
SELECTION = FOLDER / 'nov-plaza-discharge-selection.json'
CONTROL = FOLDER / 'nov-plaza-discharge-base.json'
FIVE = FOLDER / 'nov-plaza-cycles.json'
OBS = FOLDER / 'nov-plaza-traversals.json'
SIGNALS = ROOT / 'data/mgctm/phase-study-20261214/nov-signals.json'
ARCHIVE = WEB / 'florida-simulation-westbound.local.json'
LOCAL = WEB / 'florida-simulation-local-approaches.local.json'
OUTPUT = FOLDER / 'nov-plaza-recovery.json'
FREE = 60 / 17.8816
EPS = 1e-8


def read(path):
    return json.loads(path.read_bytes())


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def equal(a, b):
    check(isfinite(a) and isfinite(b) and abs(a-b) <= EPS, 'Different archived aggregates')


def spells(clock):
    """All half-open gaps. Keep gaps touching either observation boundary."""
    start = 0
    for state, group in groupby(clock):
        end = start + sum(1 for _ in group)
        if state == '?':
            yield start, end
        start = end


def bucket_bounds(counts, a, b):
    """Whole buckets are certain. A partial bucket can contribute any count."""
    if a < 0 or b > 5*len(counts):
        return None
    check(a < b, 'Empty bucket interval')
    return [sum(counts[ceil(a/5):floor(b/5)]), sum(counts[floor(a/5):ceil(b/5)])]


def within_gap(obs, counts, a, b, lookup):
    """Bound trips with both gates inside the spell under a shifted lookup.

    Only for an isolated interior gap in the completion interval. If the
    recorded delay is at most ten seconds, the last possible exit is less
    than b + 10 + free travel time. Allow every touched exit bucket to work
    against the inference. Never assume equal marginal counts mean a match.
    """
    lo, hi = a-lookup, b-lookup
    totals = obs[{-1: 'earlier', 0: 'byState', 1: 'later'}[lookup]]['unknown']
    upper = bucket_bounds(counts, lo, hi)[1]
    # Include the final partially overlapping bucket, even when its
    # completions might actually have occurred after the cutoff.
    after = bucket_bounds(counts, hi, min(5*len(counts), hi+10+FREE))
    possible_late = after[1] if after else 0
    n = totals['n']
    lower = max(0, n-totals['crossesBin']-totals['over10']-possible_late)
    check(lower <= min(n, upper), 'Incompatible arrival and completion bounds')
    return dict(lookup=lookup, entries=n, possibleLate=possible_late, both=[lower, min(n, upper)],
                slow=totals['slow'], meanDelay=totals['seconds']/n if n else None)


def extreme(points, amount, largest=False):
    """Minimum or maximum mean time assigning fractional flow to time slots."""
    check(amount > 0, 'Empty completion group')
    left = amount
    terms = []
    for time, available in sorted(points, reverse=largest):
        check(time >= 0 and available >= 0, 'Invalid slot')
        take = min(left, available)
        terms.append(time*take)
        left -= take
        if left <= 0:
            break
    check(left <= 1e-10, 'Insufficient flow for completion group')
    return fsum(terms)/amount


def cohort(trace, a, b, end, carry, completed):
    """Outer bounds on the same-bin subset of arrivals in a single gap.

    Carry may include old arrivals with unknown states. Allow those arrivals
    up to a whole elapsed clock from the start of the recording. Use the
    minimum feasible new mass in both sorting problems for wider bounds.
    """
    m = completed['trips']
    inflow = fsum(x['entry'] for x in trace[a:b])
    check(-EPS <= carry and m <= inflow+carry+EPS, 'Unknown-state flow imbalance')
    if m <= max(carry, 0)+EPS or inflow <= EPS or b >= end:
        return None
    check(all(x['trips'] == 0 for x in trace[a:b]), 'A cohort could have left before recovery')
    # Bound floating-point discrepancies outward. M may exceed the actual
    # new cohort by no more than the preceding unknown-entry stock.
    prior = max(carry, 0)+EPS
    mass = m-prior
    elapsed = completed['delaySeconds']+m*FREE
    mean = [max(0, (elapsed-prior*end)/m), elapsed/mass]
    slots = [(b-t, trace[t]['entry']) for t in range(a, b)]
    before = [extreme(slots, mass), extreme(slots, mass, True)]
    post = [mean[0]-before[1], mean[1]-before[0]]
    # Even if every earlier tagged departure belonged to this group,
    # no more mass could have finished by that step. Include both phases.
    earliest = extreme([(t-b, trace[t]['trips']) for t in range(b, end)], mass)
    check(earliest <= post[1]+EPS, 'A completion precedes available service')
    post[0] = max(earliest, post[0])
    phase2 = next((t for t in range(b, end) if trace[t]['phase2'] > 0), end)
    early = fsum(x['trips'] for x in trace[b:phase2])
    return dict(completed=m, carry=max(0, carry), currentMin=mass, currentMax=min(inflow, m),
                elapsed=mean, untilReturn=before, afterReturn=post, firstAvailableMean=earliest,
                prePhase2Trips=early, minimumShareAtOrAfterPhase2=max(0, 1-early/mass) if phase2 < end else None,
                delay=completed['delaySeconds']/m)


def ledger(trace):
    """Track occupancy and elapsed time, with age increments before movement."""
    stock = age = integral = released = 0.
    for t, x in enumerate(trace):
        check(x['t'] == t and x['phase'] in ('?', 'G', 'R', 'Y'), 'Unexpected clock')
        for key in ('entry', 'trips', 'service', 'phase2', 'phase5'):
            check(isfinite(x[key]) and x[key] >= 0, 'Invalid flow')
        equal(x['service'], x['phase2']+x['phase5'])
        check(x['trips'] <= min(stock, x['service'])+EPS, 'Impossible tagged completion')
        out = x['delaySeconds']+FREE*x['trips']
        check(-EPS <= out <= t*x['trips']+EPS, 'Invalid travel time')
        integral += stock
        released += out
        age += stock-out
        stock += x['entry']-x['trips']
        check(stock >= -EPS and -EPS <= age <= t*stock+EPS, 'Impossible remaining time')
    equal(integral, released+age)
    return dict(remaining=stock, elapsedRemaining=age, integral=integral, completedTime=released)


def verify(trace, signals, five, obs, ref, prior):
    checks = ledger(trace)
    check(len(signals) == len(trace) == 3600 and len(five) == 720, 'Different hour')
    check(len(ref) == len(prior) == len(obs['rows']) == 12, 'Missing five-minute interval')
    for x, states in zip(trace, signals, strict=True):
        check(x['phase'] == states[1], 'Changed Plaza phase 2')
        for phase in (2, 5):
            check(states[phase-1] == 'G' or x['phase'+str(phase)] == 0, 'Service without green')
    stock, opening = 0., five[0]['segment']
    for i, s in enumerate(five):
        equal(stock+opening, s['segment'])
        check(min(stock, opening) >= -EPS, 'Negative tagged or opening stock')
        stock += s['entry']-s['trips']
        opening -= s['exit']-s['trips']
        block = trace[5*i:5*i+5]
        check(s['t'] == 5*i and s['phase'] == ''.join(x['phase'] for x in block), 'Clock mismatch')
        check(s['observed'] == obs['entries'][i] and s['completed'] == obs['completions'][i],
              'Different passage counts')
        for k in ('entry', 'trips', 'delaySeconds', 'service'):
            equal(fsum(x[k] for x in block), s['exit' if k == 'service' else k])
    equal(stock, checks['remaining'])
    check(opening >= -EPS, 'Opening stock overdrawn')
    for j, (record, panel, observed) in enumerate(zip(ref, prior, obs['rows'], strict=True)):
        window = trace[j*300:(j+1)*300]
        check(panel['bin'] == record['bin'] == j+1 and panel['scored'] == (
            not record['reasons']['delay'] and record['timed']['delay'] is not None), 'Support changed')
        check(record['known'] == sum(x['phase'] != '?' for x in window), 'Different known duration')
        check(record['ref']['n'] == observed['all']['n'] ==
              sum(obs['completions'][j*60:(j+1)*60]), 'Inconsistent measurement')
        equal(record['ref']['delay'], observed['all']['seconds']/record['ref']['n'])
        for key in ('trips', 'count', 'delaySeconds'):
            value = fsum(x['entry' if key == 'count' else key] for x in window)
            equal(value, panel['timed'][key])
            equal(value, record['timed'][key])
            if key != 'count':
                equal(value, fsum(m[key] for m in panel['timed']['split'].values()))
    return checks


def analyze(trace, obs, ref, prior):
    clock = ''.join(x['phase'] for x in trace)
    gaps = list(spells(clock))
    exit_counts = obs['completions']
    rows = []
    for a, b in gaps:
        j = a//300
        base, end = j*300, (j+1)*300
        check(b <= end, 'Gap straddles two five-minute blocks')
        # These six spells all have zero actual simulated service, including
        # the separately signaled turn. Do not assume that for another hour.
        check(all(x['service'] == 0 for x in trace[a:b]), 'Turn service during gap')
        window = obs['rows'][j]
        unknown = prior[j]['timed']['split']['unknown']
        previous = fsum(x['entry'] for x in trace[:base] if x['phase'] == '?')
        carry = previous-fsum(p['timed']['split']['unknown']['trips'] for p in prior[:j])
        isolated = (0 < base and end < len(clock) and a >= base+2 and b <= end-2
                    and clock[base-1:end+1].count('?') == b-a)
        entry = fsum(x['entry'] for x in trace[a:b])
        outcomes = [bucket_bounds(exit_counts, a+s, b+s) for s in (-1, 0, 1)]

        def first(k):
            return next((t for t in range(b, len(trace)) if trace[t][k] > 0), None)

        row = dict(a=a, b=b, bin=j+1, scored=prior[j]['scored'], known=ref[j]['known'],
                   before=clock[a-1] if a else None, after=clock[b] if b < len(trace) else None,
                   firstService=first('service'), firstPhase2=first('phase2'), firstPhase5=first('phase5'),
                   entries=entry, observedEntries=bucket_bounds(obs['entries'], a, b),
                   exitBounds=outcomes, measuredDuring=None, linkage=None, cohort=None)
        if row['firstPhase2'] is not None:
            row['reportedToPhase2'] = {s: clock[b:row['firstPhase2']].count(s) for s in 'GRY?'}
        if isolated:
            row['linkage'] = [within_gap(window, exit_counts, a, b, s) for s in (-1, 0, 1)]
            row['through'] = window['stateMoves'].get('unknown_EW', {}).get('n', 0)
            row['cohort'] = cohort(trace, a, b, end, carry, unknown)
            row['unknownDelaySeconds'] = unknown['delaySeconds']
            row['allTrips'] = prior[j]['timed']['trips']
        rows.append(row)

    # For each interval we also know the exact total number of complete
    # traversals with a missing phase at exit. It can tighten the range
    # when the interval contains two separate spells (the opening here).
    for j, interval in enumerate(obs['rows'], 1):
        subset = [r for r in rows if r['bin'] == j]
        total = interval['exitStates']['unknown']['n']
        lo = sum(r['exitBounds'][1][0] for r in subset)
        hi = sum(r['exitBounds'][1][1] for r in subset)
        check(lo <= total <= hi, 'Exit total incompatible with counts')
        for r in subset:
            low, high = r['exitBounds'][1]
            bounds = [max(low, total-hi+high), min(high, total-lo+low)]
            r['measuredDuring'] = bounds
            if r['linkage']:
                same = r['linkage'][1]['both']
                same[1] = min(same[1], bounds[1])
                check(same[0] <= same[1], 'Incompatible same-spell bounds')
    return rows


def build():
    selection = read(SELECTION)
    paths = [OBS, FIVE, CONTROL, ARCHIVE, SIGNALS]
    for path in paths:
        check(selection['source'][str(path.relative_to(ROOT))] == digest(path), 'Locked inputs differ')
    control, signals, obs, study = (read(p) for p in (CONTROL, SIGNALS, OBS, FIVE))
    original, local = (read(p)['periods']['nov'] for p in (ARCHIVE, LOCAL))
    start = control['start']
    check(all(p['start'] == start for p in (selection, signals, obs, study, original, local)), 'Different clocks')
    check(control['run']['audit']['periods'] == 0, 'Only the timed CTM is supported')
    trace = control['run']['trace']
    clock = [state for n, state in signals['sites'][4]['replay'] for _ in range(n)]
    ref = [r for r in original['rows'] if r['i'] == 4 and r['direction'] == 'westbound']
    prior = local['p']['byBin']
    checks = verify(trace, clock, study['five'], obs, ref, prior)
    rows = analyze(trace, obs, ref, prior)
    total = fsum(r['timed']['split']['unknown']['delaySeconds'] for r in prior if r['scored'])
    return dict(version=1, start=start, free=FREE, ledger=checks, gaps=rows,
                unknownDelayScored=total)


def main():
    os.umask(0o077)
    with (FOLDER / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        paths = (SELECTION, CONTROL, SIGNALS, OBS, FIVE, ARCHIVE, LOCAL, Path(__file__))
        signature = {str(p.relative_to(ROOT)): digest(p) for p in paths}
        result = dict(build(), source=signature)
        check(all(signature[str(p.relative_to(ROOT))] == digest(p) for p in paths), 'Source changed')
        if OUTPUT.exists():
            check(read(OUTPUT) == result, 'Saved diagnostic differs')
        else:
            temp = OUTPUT.with_suffix('.part')
            with temp.open('x') as f:
                json.dump(result, f, allow_nan=False, separators=(',', ':'))
            temp.rename(OUTPUT)
        print('Verified November spells', len(result['gaps']))


if __name__ == '__main__':
    main()
