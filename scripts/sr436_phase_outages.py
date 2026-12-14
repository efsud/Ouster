"""Test how well earlier phase IDs can forecast a complete signal outage.

November development archive only. Never insert these hypotheses into a
recording, a phase replay or a CTM. No controller timing is exported.
"""
from collections import Counter
from functools import lru_cache
from hashlib import sha256
from itertools import combinations
from statistics import median
import fcntl
import json
import os
import re

from sr436_phase_evidence import (ARCHIVE, AUDIT, PHASES, TRAIN_END, check,
                                  cycles, relationship, write_result)

# phase_clock can use the next receipt at most ten seconds after the
# previous one. Nothing at t >= cutoff can label a second < cutoff - 10.
GUARD = 10
PAIR = (2, 6)
MIN_TILES = 3
MAX_ANCHOR_AGE = 360
MATCH_WINDOW = 60
METHODS = ('latest', 'representative')


def transitions(s, pair='RG'):
    return [t for t in range(1, len(s)) if s[t-1:t+1] == pair]


def greens(s):
    """Only green pulses with both edges visible, excluding partial pulses."""
    return [(m.start(), m.end()) for m in re.finditer(r'(?<=R)G+(?=Y)', s)]


def linked_pulses(x, y):
    """Unique overlapping pulses with both channels known over their union."""
    pairs = []
    xs, ys = greens(x), greens(y)
    for a, b in xs:
        neighbors = [(c, d) for c, d in ys if c < b and d > a]
        if len(neighbors) != 1:
            continue
        c, d = neighbors[0]
        if sum(u < d and v > c for u, v in xs) != 1:
            continue
        span = slice(min(a, c)-1, max(b, d)+1)
        if '?' in x[span] or '?' in y[span]:
            continue
        pairs.append((c-a, d-b, (d-c)-(b-a)))
    return pairs


def distribution(values):
    """Positive lag means the second phase starts or ends later."""
    return {'n': len(values), 'earlier': sum(x < 0 for x in values),
            'same': values.count(0), 'later': sum(x > 0 for x in values),
            'median': median(values) if values else None,
            'min': min(values, default=None), 'max': max(values, default=None)}


def relationships(clock):
    periods = cycles(clock)
    result = {}
    for p, q in combinations(PHASES, 2):
        x, y = clock[p], clock[q]
        item = relationship(clock, periods, p, q)
        lags = linked_pulses(x, y)
        # Within-window ordering is separate from pulse lead/lag, since
        # a green can start before the reference cycle opens.
        ordered = []
        for a, b in periods:
            left, right = x[a-1:b], y[a-1:b]
            if '?' in left or '?' in right:
                continue
            u, v = transitions(left), transitions(right)
            if len(u) == len(v) == 1:
                ordered.append(v[0]-u[0])
        item['withinCycleOrder'] = distribution(ordered)
        for i, key in enumerate(('startLag', 'endLag', 'greenDifference')):
            item[key] = distribution([row[i] for row in lags])
        result[f'{p}-{q}'] = item
    return {'cycles': len(periods), 'pairs': result}


def circular_events(s):
    """One legal green-yellow-red ring including the repeat seam."""
    if not s or '?' in s:
        return None
    edges = [(s[j-1]+s[j], j) for j in range(len(s)) if s[j] != s[j-1]]
    if len(edges) != 3 or set(dict(edges)) != {'RG', 'GY', 'YR'}:
        return None
    return dict(edges)


def wrap(x, length):
    return (x + length//2) % length - length//2


def train(prefix):
    """This function only receives the pre-guard prefix of the two channels."""
    candidates = []
    for a, b in cycles(prefix):
        ring = {p: prefix[p][a:b] for p in PAIR}
        e2, e6 = (circular_events(ring[p]) for p in PAIR)
        if not e2 or not e6:
            continue
        features = [b-a, ring[2].count('G'), ring[6].count('G'),
                    wrap(e6['RG']-e2['RG'], b-a), wrap(e6['GY']-e2['GY'], b-a)]
        candidates.append((features, a, ring))
    last = max(transitions(prefix[2]), default=None)
    age = len(prefix[2]) + GUARD - last if last is not None else None
    info = {'n': len(candidates), 'anchorAge': age}
    if len(candidates) < MIN_TILES:
        return info | {'reason': 'fewer than three complete paired cycles'}, {}
    if age is None or age > MAX_ANCHOR_AGE:
        return info | {'reason': 'no recent observed phase 2 start'}, {}
    center = [median(v) for v in zip(*(c[0] for c in candidates))]

    def rank(c):
        return (sum(abs(v-m) for v, m in zip(c[0], center)), -c[1])

    return info, {'latest': candidates[-1], 'representative': min(candidates, key=rank)}


def forecast(clock, cutoff, horizon):
    prefix = {p: clock[p][:cutoff-GUARD] for p in PAIR}
    check(all(len(s) == cutoff-GUARD for s in prefix.values()), 'Invalid prefix')
    info, selections = train(prefix)
    predictions = {}
    for method in METHODS:
        if method not in selections:
            predictions[method] = {p: '?'*horizon for p in PAIR}
            continue
        features, origin, ring = selections[method]
        length = features[0]
        info[method] = {'sourceStart': origin, 'cycle': length}
        predictions[method] = {
            p: ''.join(ring[p][(info['anchorAge']+j) % length] for j in range(horizon))
            for p in PAIR}
    return info, predictions


def match_starts(actual, predicted):
    """Maximize ordered one-to-one matches, then minimize absolute timing error."""
    @lru_cache(None)
    def solve(i, j):
        if i == len(actual) or j == len(predicted):
            return 0, 0, ()
        choices = [solve(i+1, j), solve(i, j+1)]
        diff = abs(actual[i] - predicted[j])
        if diff <= MATCH_WINDOW:
            count, error, rest = solve(i+1, j+1)
            choices.append((count+1, error+diff, ((actual[i], predicted[j]),) + rest))
        return min(choices, key=lambda item: (-item[0], item[1], item[2]))
    return solve(0, 0)[2]


def score(truth, estimate):
    check(len(truth) == len(estimate), 'Unequal windows')
    known = [(a,b) for a,b in zip(truth, estimate) if a != '?']
    common = [(a,b) for a,b in known if b != '?']
    actual = transitions(truth)
    # Missing reference at either edge makes a proposed onset unscorable.
    starts = transitions(estimate)
    predicted = [t for t in starts if '?' not in truth[t-1:t+1]]
    pairs = match_starts(actual, predicted)
    durations = {a:b-a for a,b in greens(truth)}
    guesses = {a:b-a for a,b in greens(estimate)}
    delta = [guesses[b]-durations[a] for a,b in pairs if a in durations and b in guesses]
    return dict(known=len(known), scored=len(common),
                agree=sum(a == b for a,b in common),
                green=sum(a == 'G' for a,b in common),
                predictedGreen=sum(b == 'G' for a,b in common),
                falseGreen=sum(b == 'G' and a != 'G' for a,b in common),
                missedGreen=sum(a == 'G' and b != 'G' for a,b in common),
                abstainGreen=sum(a == 'G' and b == '?' for a,b in known),
                actualStarts=len(actual), predictedStarts=len(predicted),
                unscorableStarts=len(starts)-len(predicted), matchedStarts=len(pairs),
                startAbs=sum(abs(a-b) for a,b in pairs),
                withinFive=sum(abs(a-b) <= 5 for a,b in pairs),
                durations=len(delta), durationAbs=sum(abs(x) for x in delta))


def experiment(clock, cutoff, horizon):
    info, guesses = forecast(clock, cutoff, horizon)
    scores = {}
    for method, predictions in guesses.items():
        scores[method] = {str(p): score(clock[p][cutoff:cutoff+horizon], predictions[p])
                          for p in PAIR}
    return {'cutoff': cutoff, 'length': horizon, 'training': info, 'scores': scores}


def site_result(site):
    clock = {p: ''.join(state[p-1]*length for length,state in site['replay']) for p in PHASES}
    check(all(len(s) == 3600 for s in clock.values()), 'Unexpected clock length')
    early = relationships({p:s[:TRAIN_END-GUARD] for p,s in clock.items()})
    long = experiment(clock, TRAIN_END, 3600-TRAIN_END)
    rolling = [experiment(clock, t, 300) for t in range(TRAIN_END, 3600, 300)]
    late = relationships({p:s[TRAIN_END:] for p,s in clock.items()})
    return {'name': site['name'], 'early': early, 'late': late, 'long': long, 'rolling': rolling}


def totals(sites, mode, method, phase=None):
    numbers = Counter()
    for site in sites:
        for row in ([site['long']] if mode == 'long' else site['rolling']):
            for p, values in row['scores'][method].items():
                if phase is None or int(p) == phase:
                    numbers.update(values)
    return dict(numbers)


def build():
    raw = (ARCHIVE/'nov24-ctm.json').read_bytes()
    ref = json.loads((AUDIT/'nov-signals.json').read_bytes())
    check(sha256(raw).hexdigest() == ref['recordHash'], 'Changed November input')
    source = json.loads(raw)
    check(source['start'] == ref['start'], 'Wrong recording')
    sites = [site_result(s) for s in source['network']['sites']]
    check(len(sites) == 7 and [s['name'] for s in sites] == [s['name'] for s in ref['sites']],
          'Site inventory mismatch')
    summary = {mode:{method:totals(sites, mode, method) for method in METHODS}
               for mode in ('long', 'rolling')}
    return dict(version=1, start=source['start'], recordHash=ref['recordHash'], guard=GUARD,
                trainEnd=TRAIN_END, matchWindow=MATCH_WINDOW, sites=sites, summary=summary)


def main():
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        dest = AUDIT/'nov-outages.json'
        if dest.exists():
            check(json.loads(dest.read_bytes()) == result, 'Prior study differs, keep both versions separate')
        else:
            write_result(result, dest)
        print(json.dumps(result['summary'], indent=2))


if __name__ == '__main__':
    main()
