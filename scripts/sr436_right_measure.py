"""Build the sealed November right-turn evidence once. Run as a module."""
from contextlib import closing
from hashlib import sha256
import fcntl
import json
import sqlite3
import sys

from scripts.sr436_movement_reports import (
    NOV, RUN, ROOT, check, digest, raw_sources, sample, signals, new_rows, publish,
)
from scripts.sr436_right_evidence import PHASES, turn_samples, phase_support

TARGET = RUN/'right-evidence.json'
PLAN = RUN/'right-measure-freeze.json'
REPLAY = ROOT/'data/mgctm/phase-study-20261214/nov-signals.json'
FILES = (
    'scripts/sr436_right_evidence.py', 'scripts/sr436_right_measure.py',
    'scripts/sr436_movement_reports.py', 'scripts/sr436_movement_timing.py',
    'scripts/build_florida_simulation.py', 'deepctm/florida_rolling.py',
    'deepctm/transform_manifest.py', 'dashboard/movements.py', 'dashboard/movement_phases.py',
    'docs/florida-right-phase-protocol.md', 'dashboard/tests/test_right_phase.py',
)


def sources():
    return {str(p.relative_to(ROOT)): digest(p)
            for p in [*(ROOT/f for f in FILES), REPLAY, RUN/'shared-freeze.json', NOV/'manifest.json']}


def verified(path):
    packet = json.loads(path.read_bytes())
    encoded = json.dumps(packet['result'], sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
    check(packet['hash'] == sha256(encoded).hexdigest(), 'Invalid evidence checksum')
    return packet['result']


def measure():
    _, checks, record, snap, entries = raw_sources()
    start = snap['start']
    retained = json.loads(REPLAY.read_bytes())
    check(retained['start'] == start and len(retained['sites']) == 7, 'Different reference')
    check(digest(REPLAY) == json.loads((RUN/'shared-freeze.json').read_bytes())['source'][
        str(REPLAY.relative_to(ROOT))], 'Clock changed')
    sites = []
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        check(db.execute('PRAGMA query_only').fetchone() == (1,), 'Read-only mode unavailable')
        specs = record['network']['sites']
        clocks = [signals(db, start, site, spec) for site, spec in zip(snap['sites'], specs, strict=True)]
        stamps = sorted({t for _, rows in clocks for t, _, _ in rows})
        check(sum(len(rows) for _, rows in clocks) == 5261 and len(stamps) == 3337, 'Poll coverage changed')
        for i, config in enumerate(entries):
            site, spec = snap['sites'][i], specs[i]
            check(config['id'] == site['id'] == spec['id'], 'Site order changed')
            grid, rows = clocks[i]
            cols = new_rows(i, record, grid)
            old = retained['sites'][i]
            check(old['name'] == spec['name'], 'Phase source order changed')
            timed = {p: ''.join(colors[p-1]*n for n, colors in old['replay']) for p in PHASES}
            for p in PHASES:
                check(len(timed[p]) == 3600 and set(timed[p]) <= set('GYR?'), 'Invalid retained channel')
                check(all(a == '?' or a == b for a, b in zip(grid[p], timed[p], strict=True)),
                      'Retained clock changed an observation')
            phases = phase_support(start, rows, stamps, cols, timed)
            tracks, inventory = sample(db, snap, site, config)
            turns = turn_samples(tracks, cols, start, rows, grid)
            sites.append(dict(name=spec['name'], raw=inventory['raw'], turns=turns, phases=phases))
            del tracks
            print('Checked', i+1, 'of 7 sites', flush=True)
    check(sum(s['raw'] for s in sites) == 242815, 'Raw frame inventory changed')
    check(sum(r['classified'] for s in sites for r in s['turns'].values()) == 1658, 'Right-turn inventory changed')
    return dict(version=1, start=start, plan=digest(PLAN), inputs=checks, sites=sites)


def main(action):
    with (RUN/'work.lock').open() as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        snapshot = sources()
        if action == 'freeze':
            if not PLAN.exists():
                check(not TARGET.exists(), 'Existing output without frozen rules')
                publish(PLAN, snapshot)
            check(verified(PLAN) == snapshot, 'Measurement dependencies changed')
            print('Measurement locked', digest(PLAN))
            return
        check(action == 'measure' and verified(PLAN) == snapshot, 'Measurement was not frozen')
        if not TARGET.exists():
            result = measure()
            check(sources() == snapshot and result['plan'] == digest(PLAN), 'Source changed')
            publish(TARGET, result)
        out = verified(TARGET)
        check(out['plan'] == digest(PLAN), 'Evidence from a different protocol')
        for s in out['sites']:
            print(s['name'], 'early / later eligible',
                  {a: (v['early']['n'], v['later']['n']) for a, v in s['turns'].items()},
                  'repeated colors', {c: sum(b[c] for v in s['phases'].values() for b in v['bins'])
                                      for c in ('green', 'yellow', 'red')})
        print('Right-turn evidence verified', digest(TARGET))


if __name__ == '__main__':
    main(sys.argv[1])
