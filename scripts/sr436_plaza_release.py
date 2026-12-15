"""Bound the timing of observed and simulated 60 m completions at Plaza WB.

The first 30 seconds of green can include vehicles that did not stop.
A recorded five-second bucket is indivisible evidence, never an invitation
to assign an arrival time or a movement to a missing track.
"""
from hashlib import sha256
from math import ceil, fsum, isfinite
from pathlib import Path
import fcntl
import json
import os
import re
from statistics import fmean

from sr436_plaza_timing import SOURCE, WEB, verify
from sr436_plaza_traversals import OUTPUT, TARGET, read, require

REPORT = OUTPUT / 'nov-plaza-release.json'
REFERENCE = WEB / 'florida-simulation-westbound.local.json'
BASE = 30
EARLY = 10
EPS = 1e-8


def starts(clock):
    """Do not turn the end of an unknown indication into a green onset."""
    require(set(clock) <= set('GRY?'), 'Invalid phase')
    for run in re.finditer('G+', clock):
        g, end = run.span()
        reason = None
        if not g or clock[g-1] not in 'RY':
            reason = 'Unseen onset'
        elif end-g < BASE:
            reason = 'Short or interrupted green'
        yield dict(release=g, length=end-g, reason=reason)


def fraction(a, b):
    return a/(a+b) if a+b > 0 else None


def window(samples, field, g, service=None):
    """Envelope for a green beginning g seconds into a five-second series.

    A fully contained bucket contributes all its mass. A boundary bucket
    can fall on either side. At 10 s place the entire straddler on one
    side at a time. The bounds are conservative, not probability intervals.
    """
    require(isinstance(g, int) and 0 <= g <= len(samples)*5-BASE, 'Window outside recording')
    early = late = split = left = right = 0.
    first = 5*ceil(g/5)-g
    core = []
    for i in range(g//5, ceil((g+BASE)/5)):
        x = samples[i][field]
        require(isfinite(x) and x >= 0, 'Negative or missing flow')
        t = i*5-g
        if t < 0:
            left = x
        elif t+5 > BASE:
            right = x
        else:
            core.append((t, x))
            if t+5 <= EARLY:
                early += x
            elif t >= EARLY:
                late += x
            else:
                split += x
    # The independent trace saved physical service over exactly [g,g+5).
    # Subtract ALL potentially untagged exits in the touching buckets. If
    # the first full bucket cannot hold the rest, it had to leave earlier.
    lo, hi = 0., left
    if service is not None:
        require(field == 'trips' and isfinite(service) and service >= 0, 'Invalid service')
        touching = samples[g//5:ceil((g+5)/5)]
        require(all(v['exit'] >= v['trips']-EPS for v in touching), 'More completions than exits')
        untagged = fsum(max(0., x['exit']-x['trips']) for x in touching)
        require(service <= fsum(x['exit'] for x in touching)+EPS, 'Impossible first service')
        lo = max(0., service-untagged-core[0][1])
        hi = min(left, service)
        require(lo <= hi+EPS, 'Impossible tagged discharge')
        lo = min(lo, hi)
    core_n = fsum(x for t, x in core)
    nmin, nmax = core_n+lo, core_n+hi+right
    lower_early, upper_early = early+lo, early+hi+split
    lower_late, upper_late = late, late+split+right
    out = dict(mass=[nmin, nmax], early=[lower_early, upper_early],
               late=[lower_late, upper_late], share=None, mean=None)
    if nmin < 1-EPS:
        return out
    # Earliest mean uses all possible first mass at zero, no last mass.
    # Latest mean uses the minimum first mass at its right edge and every
    # possible last completion at the 30-second limit.
    earliest = fsum(t*x for t, x in core)/(core_n+hi)
    latest = (lo*first+fsum((t+5)*x for t, x in core)+BASE*right)/(core_n+lo+right)
    out['mean'] = [earliest, latest]
    out['share'] = [fraction(lower_early, upper_late), fraction(upper_early, lower_late)]
    require(0 <= earliest <= latest+EPS and latest <= BASE+EPS, 'Mean time outside green')
    require(0 <= out['share'][0] <= out['share'][1] <= 1, 'Invalid discharge share')
    return out


def difference(a, b):
    return [a[0]-b[1], a[1]-b[0]]


def contrast(obs, model):
    if obs['share'] is None or model['share'] is None:
        return None
    # Positive on either measure means earlier modeled completion.
    return dict(share=difference(model['share'], obs['share']),
                mean=difference(obs['mean'], model['mean']))


def selection(obs, model, other, incomplete):
    """Per-window worst cases, without claiming these tracks passed 70 m."""
    if contrast(obs, model) is None:
        return None
    require(other >= 0 and incomplete >= 0, 'Bad reference totals')
    m = model['share'][0]
    a, b = obs['early'][1], obs['late'][0]
    # Maximize the observed early share. First remove all possible later
    # non-through completions. Separately allow all extra detections early.
    through = fraction(a, max(0., b-other)) if obs['mass'][0]-other >= 1-EPS else None
    additions = fraction(a+incomplete, b)
    needed = 0 if m <= obs['share'][1]+EPS else (
        None if m >= 1-EPS else max(0, ceil(m*b/(1-m)-a-EPS)))
    return dict(other=other, incomplete=incomplete, throughUpper=through,
                allUpper=additions, minimumEarlyAdditions=needed,
                throughSeparated=through is not None and m > through+EPS,
                allSeparated=m > additions+EPS)


def summarize(rows):
    paired = [r for r in rows if r['difference']]
    out = dict(windows=len(rows), paired=len(paired),
               missing=[r['release'] for r in rows if not r['difference']])
    if not paired:
        return out
    for k in ('mean', 'share'):
        bounds = [r['difference'][k] for r in paired]
        out[k] = dict(earlier=sum(a > EPS for a, b in bounds),
                      later=sum(b < -EPS for a, b in bounds),
                      average=[fmean(xs) for xs in zip(*bounds, strict=True)])
    for k in ('clockSeparated', 'throughSeparated', 'allSeparated'):
        out[k] = sum(r[k] for r in paired)
    return out


def analyze(raw, obs, reference):
    samples = raw['five']
    require(raw['start'] == obs['start'] == reference['start'], 'Different recording')
    baseline = next(s for s in raw['sensitivity'] if s['audit']['preRoll'] == 600)
    prior = {r['release']: r for r in baseline['cycles']['runs']}
    refs = [r for r in reference['rows'] if r['i'] == 4 and r['direction'] == 'westbound']
    clock = ''.join(x['phase'] for x in samples)
    rows, excluded = [], []
    for event in starts(clock):
        g = event['release']
        if event['reason']:
            excluded.append(event)
            continue
        j = g//300
        v = prior.get(g)
        full = bool(v and v['full'] and (g+BASE-1)//300 == j)
        # Use the same reported clock. Shift only the observed gate lookup
        # to test relative clock sensitivity. No traffic signal is edited.
        measured = window(samples, 'completed', g)
        modeled = window(samples, 'trips', g, v['exitFirstFive'] if v else None)
        simple = window(samples, 'trips', g)
        diffs = [contrast(window(samples, 'completed', g+d), modeled)
                 if 0 <= g+d <= len(clock)-BASE else None for d in (-1, 0, 1)]
        indices = list(range(j, (g+BASE-1)//300+1))
        other = sum(refs[i]['ref']['n']-obs['rows'][i]['byMovement']['EW']['n'] for i in indices)
        incomplete = sum(refs[i]['ref']['stop']-refs[i]['ref']['n'] for i in indices)
        stress = selection(measured, modeled, other, incomplete)
        rows.append(dict(**event, bin=j+1, full=full, bracketed=bool(v),
                         priorArrivalDifference=v['difference'] if v else None,
                         queue=v['queueAtGreen'] if v else None, stock=v['stockAtGreen'] if v else None,
                         observed=measured, modeled=modeled, difference=diffs[1], clock=diffs,
                         noServiceConstraint=contrast(measured, simple), selection=stress,
                         clockSeparated=all(d and d['share'][0] > EPS for d in diffs),
                         throughSeparated=bool(stress and stress['throughSeparated']),
                         allSeparated=bool(stress and stress['allSeparated'])))
    groups = {'all': rows, 'bracketed': [r for r in rows if r['bracketed']],
              'complete': [r for r in rows if r['full']],
              'queue': [r for r in rows if r['full'] and r['queue'] > 0],
              'noQueue': [r for r in rows if r['full'] and r['queue'] == 0]}
    return dict(version=1, start=raw['start'], rows=rows, excluded=excluded,
                groups={k: summarize(v) for k, v in groups.items()})


def build():
    verify()
    return analyze(read(SOURCE), read(TARGET), read(REFERENCE)['periods']['nov'])


def main():
    os.umask(0o077)
    with (OUTPUT / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        files = [SOURCE, TARGET, REFERENCE, Path(__file__)]
        result['source'] = {f.name: sha256(f.read_bytes()).hexdigest() for f in files}
        if REPORT.exists():
            require(read(REPORT) == result, 'Saved release diagnostic no longer matches inputs')
        else:
            with REPORT.with_suffix('.part').open('x') as f:
                json.dump(result, f, separators=(',', ':'), allow_nan=False)
            REPORT.with_suffix('.part').rename(REPORT)
        for k, summary in result['groups'].items():
            print(k, summary)


if __name__ == '__main__':
    main()
