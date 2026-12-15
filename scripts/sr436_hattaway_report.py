"""Publish a compact local comparison of movement and long waits at Hattaway."""
import fcntl
import json
import os
from pathlib import Path

from sr436_hattaway_mix import GROUPS, MIN_GROUP, OUTPUT, ROOT, check, digest, read, require


def package():
    result = {}
    for day in ('nov', 'dec'):
        origin = OUTPUT / f'{day}-hattaway-cohorts.json'
        study = read(OUTPUT / f'{day}-hattaway-mix.json')
        prior = read(origin)
        require(study['source'] == digest(origin) and study['start'] == prior['start'],
                'Different Hattaway cohort archive')
        require(study['method'] == [digest(Path(__file__).with_name(name)) for name in
                                    ('sr436_hattaway_mix.py', 'sr436_hattaway_cohorts.py',
                                     'sr436_local_evidence.py')], 'Diagnostic method changed')
        gates = {}
        for g, data in study['gates'].items():
            require(data == check(data['bins'], prior['gates'][g]), 'Invalid aggregate')
            out = []
            for row in data['bins']:
                pair = {}
                for k in GROUPS:
                    full, through = row['all'][k], row['through'][k]
                    # Never publish an isolated turn or unidentified vehicle's delay.
                    pair[k] = dict(n=full['n'], seconds=full['seconds'], over10=full['tail'],
                                   slow=full['slowTail'], excess=full['excess'],
                                   through=through['n'],
                                   throughSeconds=through['seconds'] if through['n'] >= MIN_GROUP else None)
                out.append(pair)
            gates[g] = out
        result[day] = dict(start=study['start'], gates=gates)
    return dict(version=1, periods=result)


if __name__ == '__main__':
    os.umask(0o077)
    with (OUTPUT / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        content = package()
        target = ROOT / 'dashboard/static/florida-simulation-hattaway-mix.local.json'
        tmp = target.with_suffix('.part')
        with tmp.open('x') as f:
            json.dump(content, f, allow_nan=False)
        tmp.replace(target)
