"""Prepare the dated SR-436 replay inputs without changing any recordings."""
import argparse
import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path
from contextlib import closing

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_florida_simulation import phase_clock, runs, template
from build_plaza_gap_study import read_inputs, site_evidence, BOSTON, PLAZA
from palm_gate_geometry import PALM, local_geometry, raw_pair

DATA = ROOT / 'data/mgctm'
STUDY = DATA / 'accuracy-20261213'
PREV = DATA / 'validation-20261124-20261208T200100'
TEST = ROOT / 'data/reconstruction/flank-reference/20261210T203920Z'
TRAIN = ROOT / 'data/frozen/florida/20261124T194525Z'


def read(path):
    return json.loads(path.read_bytes())


def save(name, data):
    with (STUDY / name).open('x') as f:
        json.dump(data, f, separators=(',', ':'), allow_nan=False)


def archive():
    # A single SQLite read transaction includes committed WAL rows.
    man = read(TEST/'manifest.json')
    start, end = man['start'], man['end']
    path = STUDY / 'phase-20261210.sqlite3'
    if path.exists():
        raise FileExistsError(path)
    source = ROOT / 'data/florida-rolling/buffer.sqlite3'
    with closing(sqlite3.connect(source.as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        rows = db.execute('SELECT site,session,received,payload FROM phase_samples WHERE received BETWEEN ? AND ? ORDER BY site,received',
                          (start-600, end+10)).fetchall()
    assert len({r[0] for r in rows if start <= r[2] < end}) == 7
    with closing(sqlite3.connect(path.with_suffix('.new'))) as out:
        out.execute('CREATE TABLE phase_samples(site TEXT,session TEXT,received REAL,payload TEXT,PRIMARY KEY(site,session,received))')
        out.executemany('INSERT INTO phase_samples VALUES(?,?,?,?)', rows)
        out.commit()
        assert out.execute('SELECT * FROM phase_samples ORDER BY site,received').fetchall() == rows
        assert out.execute('PRAGMA integrity_check').fetchone() == ('ok',)
    path.with_suffix('.new').rename(path)


def mapped_gate(folder, snapshot, label):
    from dashboard.server import sites
    inventory = [s for s in sites() if s['region'] == 'Florida']
    original, mapped = raw_pair(snapshot, folder/'raw.sqlite3', inventory, local_geometry(snapshot),
                                rebuild_original=True)
    assert mapped and mapped['id'] == PALM
    # Paired original and remapped measurements must share the same frame cutoffs.
    save(label+'-palm.json', [original, mapped])


def development():
    check, snapshot = read_inputs(PREV)
    evidence = [site_evidence(PREV, check, snapshot, sid) for sid in (PLAZA, BOSTON)]
    save('clock-updates.json', evidence)
    mapped_gate(TRAIN, read(TRAIN/'snapshot.json'), 'train')


def verify_test():
    manifest = read(TEST/'manifest.json')
    for name, expected in manifest['checksums'].items():
        with (TEST/name).open('rb') as f:
            assert hashlib.file_digest(f, 'sha256').hexdigest() == expected, name
    start, end = manifest['start'], manifest['end']
    snapshot = read(TEST/'snapshot.json')
    assert (start, end) == (snapshot['start'], snapshot['end'])
    assert end-start == 3600 and snapshot['time_basis'] == 'receipt_debursted'
    geom = read(PREV/'frozen-model.json')['geometry']
    sites = {s['id']: s for s in snapshot['sites']}
    clocks, audit = [], []
    phase = STUDY / 'phase-20261210.sqlite3'
    with closing(sqlite3.connect(phase.as_uri()+'?mode=ro', uri=True)) as db:
        assert db.execute('PRAGMA integrity_check').fetchone() == ('ok',)
        for site in geom:
            sid = site['id']
            raw = sites[sid]
            sessions = {str(t['source_key'][0]) for t in raw['tracks'] if t.get('source_key')}
            rows = db.execute('SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                              (sid,start-10,end+10)).fetchall()
            if not rows or len(sessions)!=1 or sessions != {r[1] for r in rows}:
                raise ValueError('Session mismatch at '+sid)
            assert abs(raw['station_m']-site['station']) < .05
            streams = phase_clock(rows, start, 3600)
            schedule, replay = template(streams,site['approaches']['E']['phases'][0])
            clocks.append(dict(id=sid,template=schedule,replay=replay))
            known = [3600-streams[site['approaches'][arm]['phases'][0]].count('?') for arm in 'WE']
            audit.append(dict(name=site['name'], frames=raw['raw_frames'], polls=sum(start<=r[0]<end for r in rows),
                              knownEB=known[0], knownWB=known[1], coverage=round(sum(raw['coverage'])*60)))
    assert len(audit) == 7 and sum(s['frames'] for s in audit) == manifest['raw_counts']['frames']
    print(json.dumps(audit,indent=1))
    save('test-clock.json',dict(start=start,end=end,clocks=clocks,audit=audit))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('task',choices=['archive','development','verify-test','test-gate'])
    os.umask(0o077)
    STUDY.mkdir(exist_ok=True)
    task = parser.parse_args().task
    if task == 'archive':
        archive()
    elif task == 'development':
        development()
    elif task == 'verify-test':
        verify_test()
    elif (STUDY/'final-selection.json').is_file():
        mapped_gate(TEST, read(TEST/'snapshot.json'), 'test')
    else:
        raise SystemExit('Lock the validation choice before extracting test targets')
