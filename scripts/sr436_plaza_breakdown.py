"""Separate arrival mix and conditional waiting in the November Plaza CTM.

Diagnostic only. A calculation using measured shares is never a prediction.
"""
import fcntl
import json
import math
import os
from statistics import fmean

from sr436_plaza_traversals import (OUTPUT, REFERENCE, ROOT, STATES, TARGET,
                                     check, hashes, read, require)

WEB = ROOT/'dashboard/static'
PUBLISHED = WEB/'florida-simulation-plaza-waits.local.json'


def near(actual, expected):
    require(math.isclose(actual, expected, rel_tol=1e-9, abs_tol=1e-7), 'Plaza accounting mismatch')


def parts(cell, forecast, n, mass):
    """Split model minus observed. Keep one-sided state support explicit."""
    observed = cell['n']
    modeled = forecast['trips']
    require(n > 0 and mass > 0 and observed >= 0 and modeled >= 0, 'Invalid volume')
    if not observed:
        near(cell['seconds'], 0)
    if not modeled:
        near(forecast['delaySeconds'], 0)
    p, q = observed/n, modeled/mass
    a = cell['seconds']/observed if observed else None
    b = forecast['delaySeconds']/modeled if modeled else None
    signed = forecast['delaySeconds']/mass - cell['seconds']/n
    both = bool(observed and modeled)
    mix = (q-p)*b if both else 0.
    wait = p*(b-a) if both else 0.
    unmatched = 0. if both else signed
    near(mix+wait+unmatched, signed)
    return dict(observed=observed, modeled=modeled, observedSeconds=cell['seconds'],
                modelSeconds=forecast['delaySeconds'], mix=mix, wait=wait, unmatched=unmatched,
                signed=signed, standardized=(p*b if modeled else None if observed else 0.))


def interval(observation, pair, local):
    model = pair['timed']
    n, mass = observation['all']['n'], model['trips']
    near(n, local['ref']['n'])
    near(sum(r['trips'] for r in model['split'].values()), mass)
    near(sum(r['delaySeconds'] for r in model['split'].values()), model['delaySeconds'])
    near(observation['all']['seconds']/n, local['ref']['delay'])
    near(model['delaySeconds']/mass, local['phase']['delay'])
    require(pair['scored'] == (not local['reasons']['delay']) and pair['bin'] == local['bin'],
            'Scoring support changed')
    by_state = {s: parts(observation['byState'][s], model['split'][s], n, mass) for s in STATES}
    for s in STATES:
        near(by_state[s]['observed'], pair['refs'][s])
    totals = {k: math.fsum(x[k] for x in by_state.values()) for k in ('mix', 'wait', 'unmatched', 'signed')}
    near(totals['signed'], model['delay']-local['ref']['delay'])
    standardized = None
    if all(x['standardized'] is not None for x in by_state.values()):
        standardized = math.fsum(x['standardized'] for x in by_state.values())
        near(standardized-local['ref']['delay'], totals['wait'])
    return dict(bin=pair['bin'], scored=pair['scored'], known=local['known'], states=by_state,
                all=observation['all'], red=observation['byState']['redYellow'],
                observed=local['ref']['delay'], modeled=model['delay'], standardized=standardized, **totals)


def combine(rows):
    """Keep pooled state means distinct from errors averaged over intervals."""
    require(rows, 'No supported intervals')
    sums = {}
    for state in STATES:
        group = [r['states'][state] for r in rows]
        sums[state] = {k: math.fsum(s[k] for s in group)
                       for k in ('observed', 'modeled', 'observedSeconds', 'modelSeconds')}
    score = {k: fmean(r[k] for r in rows) for k in ('observed', 'modeled', 'mix', 'wait', 'unmatched', 'signed')}
    score['mae'] = fmean(abs(r['signed']) for r in rows)
    score['mixMae'] = (fmean(abs(r['standardized']-r['observed']) for r in rows)
                       if all(r['standardized'] is not None for r in rows) else None)
    near(score['mix']+score['wait']+score['unmatched'], score['signed'])
    return dict(states=sums, bins=[r['bin'] for r in rows], **score)


def compare():
    raw = read(TARGET)
    require(raw['version'] == 1 and raw['source'] == hashes(), 'Stale Plaza measurements')
    check(raw, read(REFERENCE))
    local = read(WEB/'florida-simulation-local-approaches.local.json')['periods']['nov']
    require(local['start'] == raw['start'], 'Different recording')
    refs = [v for v in local['rows'] if v['i'] == 4 and v['direction'] == 'westbound']
    rows = [interval(*args) for args in zip(raw['rows'], local['p']['byBin'], refs, strict=True)]
    supported = [r for r in rows if r['scored']]
    overall = combine(supported)
    complete = combine([r for r in supported if r['known'] == 300])
    near(overall['mae'], local['scores']['plaza']['before'])
    return dict(version=1, start=raw['start'], rows=rows, overall=overall, complete=complete)


def main():
    os.umask(0o077)
    with (OUTPUT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        report = compare()
        tmp = PUBLISHED.with_suffix('.part')
        with tmp.open('x') as f:
            json.dump(report, f, allow_nan=False)
        tmp.replace(PUBLISHED)
        for k in ('overall', 'complete'):
            print(k, report[k])
        for r in report['rows']:
            print(r['bin'], r['scored'], *(round(r[k], 4) for k in ('mix', 'wait', 'unmatched', 'signed')))


if __name__ == '__main__':
    main()
