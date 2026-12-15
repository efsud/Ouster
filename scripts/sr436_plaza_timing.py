"""Check the November Plaza aggregates independently, then package only plot data."""
import fcntl
import hashlib
import json
import math
import os
import re
from statistics import fmean

from sr436_plaza_traversals import OUTPUT, ROOT, SIGNALS, TARGET, read, require

SOURCE = OUTPUT / 'nov-plaza-cycles.json'
WEB = ROOT / 'dashboard/static'
PUBLIC = WEB / 'florida-simulation-plaza-timing.local.json'


def near(a, b):
    require(math.isclose(a, b, abs_tol=1e-6, rel_tol=1e-10), 'Different Plaza timing totals')


def check_windows(rows, clock, entries, complete, margin):
    """Verify maximal runs and support from the recorded 1 s phase sequence."""
    windows = []
    for match in re.finditer(r'(?<=G)[RY]+(?=G)', clock):
        a, b = match.span()
        indices = [t for t in range(0, len(clock), 5)
                   if a+margin <= t and t+5 <= b-margin]
        if indices:
            windows.append((a, b, indices))
    for (a, b, indices), row in zip(windows, rows, strict=True):
        require((row['onset'], row['release'], row['first'], row['end']) ==
                (a, b, min(indices), max(indices)+5), 'Window endpoints changed')
        require(row['full'] == (a//300 == b//300 and 1+b//300 in complete), 'Changed subset')
        n = sum(entries[t//5] for t in indices)
        require(row['observed'] == n and row['both'] == (n > 0 and row['modeled'] >= 1),
                'Different cycle support')
        if n:
            near(row['observedLead'], sum((b-t-2.5)*entries[t//5] for t in indices)/n)
        if row['both']:
            near(row['difference'], row['observedLead'] - row['modelLead'])


def verify():
    data = read(SOURCE)
    for file, sha in data['hashes'].items():
        path = (ROOT / file).resolve()
        require(path.is_relative_to(ROOT) and path.suffix in {'.json', '.js', '.cjs'} and
                hashlib.sha256(path.read_bytes()).hexdigest() == sha, 'Obsolete timing study')
    obs = read(TARGET)
    evidence = read(WEB / 'florida-simulation-westbound.local.json')['periods']['nov']
    signals = read(SIGNALS)
    require(data['start'] == obs['start'] == evidence['start'] == signals['start'], 'Wrong recording')
    clock = ''.join(s[1]*n for n, s in signals['sites'][4]['replay'])
    refs = [r for r in evidence['rows'] if r['i'] == 4 and r['direction'] == 'westbound']
    full = [r['bin'] for r in refs if not r['reasons']['delay']
            and r['timed']['delay'] is not None and r['known'] == 300]
    require(full == data['complete'] and len(refs) == 12, 'Different support')
    warm = data['sensitivity']
    require([r['audit']['preRoll'] for r in warm] == [0, 300, 600, 1200], 'Different warm-up cases')
    for case in warm:
        audit = case['audit']
        near(audit['initial'] + audit['entered'], audit['exited'] + audit['final'])
        near(audit['entered'], evidence['audit']['timed']['entered'])
        near(audit['maxError'], 0)
        check_windows(case['cycles']['runs'], clock, obs['entries'], full, 0)
        errors = []
        for r, row in zip(refs, case['detail'], strict=True):
            near(row['measured'], r['ref']['delay'])
            near(row['baseline'], r['timed']['delay'])
            require(row['scored'] == (not r['reasons']['delay'] and r['timed']['delay'] is not None),
                    'Scored intervals changed')
            if row['scored']:
                errors.append(abs(row['measured'] - row['modeled']))
        near(fmean(errors), case['scores']['plaza']['after'])
    check_windows(data['marginCheck']['runs'], clock, obs['entries'], full, 1)
    samples = data['five']
    require(len(samples) == 720 and ''.join(v['phase'] for v in samples) == clock, 'Signal mismatch')
    for i, v in enumerate(samples):
        require((v['t'], v['observed'], v['completed']) ==
                (i*5, obs['entries'][i], obs['completions'][i]), 'Gate times changed')
        if i+1 < len(samples):
            near(v['segment'] + v['entry'] - v['exit'], samples[i+1]['segment'])
            near(v['upstream'] + v['fromPalm'] + v['fromSide'] - v['entry'], samples[i+1]['upstream'])
    for j, r in enumerate(refs):
        block = samples[j*60:(j+1)*60]
        for k, name in [('entry', 'count'), ('trips', 'trips'), ('delaySeconds', 'delaySeconds')]:
            near(sum(v[k] for v in block), r['timed'][name])
    runs = warm[2]['cycles']['runs']
    for r in runs:
        selected = [v for v in samples if r['first'] <= v['t'] < r['end']]
        near(sum(v['entry'] for v in selected), r['modeled'])
        if r['both']:
            midpoint = sum(v['entry']*(r['release']-v['t']-2.5) for v in selected)/r['modeled']
            require(abs(midpoint - r['modelLead']) <= 2.500001, 'Incorrect modeled time to green')
    visible = ('t', 'phase', 'observed', 'completed', 'entry', 'trips')
    fields = ('onset', 'release', 'first', 'end', 'full', 'both', 'observed', 'modeled',
              'observedLead', 'modelLead')
    return dict(version=1, start=data['start'],
                samples=[{k: v[k] for k in visible} for v in samples],
                runs=[{k: r[k] for k in fields} for r in runs])


def main():
    os.umask(0o077)
    with (OUTPUT / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = verify()
        temp = PUBLIC.with_suffix('.part')
        with temp.open('x') as f:
            json.dump(result, f, allow_nan=False, separators=(',', ':'))
        temp.replace(PUBLIC)
        print('Verified', len(result['samples']), 'aggregate windows,', len(result['runs']), 'phase runs')


if __name__ == '__main__':
    main()
