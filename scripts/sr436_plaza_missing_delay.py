"""Conditional delay thresholds, using only archived November 24 gate summaries.
Never modify the CTM, gates, measured trajectories or published eligibility.
"""
from datetime import datetime
import fcntl
from hashlib import sha256
import json
from math import isfinite
import os
from pathlib import Path
from zoneinfo import ZoneInfo

if __package__:
    from . import sr436_gate_storage as storage
else:
    import sr436_gate_storage as storage

ROOT = Path(__file__).resolve().parents[1]
FOLDER = ROOT/'data/mgctm/ctm-followup-20261214'
STATIC = ROOT/'dashboard/static'
ARCHIVE = STATIC/'florida-simulation-westbound.local.json'
CLOCK = STATIC/'florida-simulation-plaza-clock.local.json'
LOCAL = FOLDER/'nov-plaza-missing-delay.json'
WEB = STATIC/'florida-simulation-missing-delay.local.json'
FILES = [Path(__file__), Path(storage.__file__), ARCHIVE, CLOCK,
         *(storage.BASE/name for name in ['gate-balance.csv', 'gate-balance-bins.csv', 'clock-intervals.csv'])]
TOL = 1e-8
ZONE = ZoneInfo('America/New_York')
WEAK = 'weak two-gate visibility'


def check(ok, reason='November source summaries disagree'):
    if not ok:
        raise ValueError(reason)


def close(x, y):
    check(isfinite(x) and isfinite(y) and abs(x-y) < 1e-7)


def threshold(n, observed, exits, additional, base, trial):
    """Solve for the unknown mean. An entry ceiling allows fractional vehicle equivalents."""
    check(0 < n <= exits and all(map(isfinite, (observed, additional, base, trial))))
    check(additional <= exits-n+TOL)
    if additional < -TOL:
        return dict(status='below complete sample')
    k = max(0, additional)
    out = dict(status='no additional support', k=k, outside=max(0, exits-n-k))
    if k <= TOL:
        return out
    if abs(base-trial) <= TOL:
        return dict(out, status='no change')
    # The unknown mean needed to reach an arbitrary overall mean a is
    # a + n(a - observed)/k. A tie occurs at the two predictions' midpoint.
    baseline = base+n*(base-observed)/k
    scenario = trial+n*(trial-observed)/k
    tie = (baseline+scenario)/2
    close((n*observed+k*tie)/(n+k), (base+trial)/2)
    return dict(out, status='conditional', baseline=baseline, trial=scenario,
                tie=tie, closer='above' if trial > base else 'below')


def samples(g, model, alternative):
    if WEAK not in g['reasons']:
        return {}
    n, x = g['complete'], g['exits']
    limits = {'all': x, 'sampled': g['entries']+g['storage'], 'pairs': g['pairEntries']+g['storage']}
    return {k: threshold(n, g['mean'], x, min(x, bound)-n, model, alternative)
            for k, bound in limits.items()}


def evidence(base, site, a, c, cap, counts):
    obs = base['ref']
    stamp = datetime.fromtimestamp(base['start'], ZONE).strftime('%Y-%m-%d, %H:%M:%S')
    check(stamp == a['start_ny'] == c['local_start'])
    check(base['bin'] == counts['bin'] and a['direction'] == base['direction'] and a['site'] == site)
    check(int(a['dashboard_entries']) == obs['count'] and int(a['complete_exit']) == obs['n'])
    check(counts['x'] == obs['stop'] and int(a['downstream_only']) == obs['stop']-obs['n'])
    check(int(a['phase_s']) == base['known'] and int(a['frame_s']) == obs['covered'])
    close(float(c['corrected_delay']), obs['delay'])
    reasons = base['reasons']['delay']
    check((WEAK in reasons) == (not counts['visible']))
    # The old gate study used a different simulation. Its service exclusion
    # must never replace the current timed replay's reasons.
    old = a['delay_exclusion'].split(' / ') if a['delay_exclusion'] else []
    check([v for v in old if v != 'insufficient simulated service'] == reasons)
    return dict(i=base['i'], direction=base['direction'], start=base['start'], bin=base['bin'],
                reasons=reasons, entries=counts['e'], strip=a['strip'], pairEntries=counts['pe'],
                storage=cap/10, exits=counts['x'], complete=obs['n'], mean=obs['delay'],
                gap=storage.flag(c['delivery_gap']), step=storage.flag(c['sensor_break']),
                adjusted=storage.flag(c['delivery_correction_window']),
                receiptComplete=int(c['raw_receipt_complete']), receiptExits=int(c['raw_receipt_stops']),
                receiptMean=float(c['raw_receipt_delay']), receiptSeconds=int(c['raw_receipt_frame_seconds']))


def fingerprint():
    return [sha256(path.read_bytes()).hexdigest() for path in FILES]


def build():
    files = fingerprint()
    west, clock = (json.loads(p.read_bytes()) for p in (ARCHIVE, CLOCK))
    nov = west['periods']['nov']
    names = [s['name'] for s in west['geometry']]
    check(clock['sites'] == names and len(set(names)) == 7)
    check(clock['retained'] == 'timed' and clock['start'] == nov['start'] and clock['conditional'])
    check([t['mode'] for t in clock['trials']] == ['yellow', 'continuous'])
    check(len(nov['rows']) == 168 and all(len(t['rows']) == 168 for t in clock['trials']))
    bins = storage.read_table(storage.BASE/'gate-balance-bins.csv', 168)
    clocks = storage.read_table(storage.BASE/'clock-intervals.csv', 168)
    source = {(s, d, r['bin']): (cap, r) for s, d, cap, rows in storage.inputs() for r in rows}
    rows, seen = [], set()
    for j, base in enumerate(nov['rows']):
        site = names[base['i']]
        key = site, base['direction'], base['bin']
        check(key in source and key not in seen)
        check(base['start'] == nov['start']+(base['bin']-1)*300)
        seen.add(key)
        g = evidence(base, site, bins[key], clocks[key], *source[key])
        for t in clock['trials']:
            r = t['rows'][j]
            check(all(r[k] == base[k] for k in ('i', 'direction', 'start', 'bin', 'ref', 'reasons', 'known')))
            before, after = r['phase']['delay'], r['timed']['delay']
            close(before, base['timed']['delay'])
            if t['mode'] == 'yellow':
                close(before, after)
            g[t['mode']] = dict(before=before, after=after, cases=samples(g, before, after))
        rows.append(g)
    check(seen == set(source) and fingerprint() == files)
    packet = dict(version=1, start=nov['start'], rows=rows)
    return dict(source=files, packet=packet)


def save(path, result):
    if not path.exists():
        tmp = path.with_suffix('.part')
        with tmp.open('x') as stream:
            json.dump(result, stream, allow_nan=False)
        try:
            os.link(tmp, path)
        finally:
            tmp.unlink()
    check(json.loads(path.read_bytes()) == result, 'Saved missing-delay summary or sources changed')


def verify():
    result = build()
    check(json.loads(LOCAL.read_bytes()) == result, 'Stale local summary')
    check(json.loads(WEB.read_bytes()) == result['packet'], 'Stale map inputs')
    return result['packet']


if __name__ == '__main__':
    os.umask(0o077)
    with (FOLDER/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        save(LOCAL, result)
        save(WEB, result['packet'])
        print('November approach intervals verified', len(verify()['rows']))
        print('Local digest', sha256(LOCAL.read_bytes()).hexdigest())
