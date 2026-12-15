"""Read the November movement sample on its original and processed time bases.

Run as a module from the project root. No writes to the original archives,
no model updates and no object identifiers in the saved aggregate.
"""
from collections import Counter
from contextlib import closing
from datetime import datetime
from hashlib import sha256
from itertools import groupby
from pathlib import Path
import fcntl
import json
import math
import os
import sqlite3
from tempfile import NamedTemporaryFile

from dashboard.movement_phases import summarize
from dashboard.movements import MOVEMENTS, TrackCollector
from dashboard.server import sites
from deepctm.florida_rolling import read_frame_window
from deepctm.transform_manifest import manifest
from scripts.build_florida_simulation import DESTINATIONS, LEFT, THROUGH, phase_clock, runs
from scripts.sr436_movement_timing import MOTORS, Observation, bounds, exclusion, pairs, supported_color

ROOT = Path(__file__).resolve().parents[1]
RUN = ROOT/'data/mgctm/ctm-delay-20261215'
NOV = ROOT/'data/frozen/florida/20261124T194525Z'
RECORD = ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-ctm.json'
TARGET = RUN/'nov-movement-timing.json'
FROZEN = {
    'docs/florida-movement-timing-protocol.md': '8978a26d487ef330e31f8a41b895b4eee4cd6f27bb0da19bb34a1407c5845093',
    'scripts/sr436_movement_timing.py': 'fa03591732cece5c49d3c6fa9fd46b1d30ad12c730c3d0a4a0a833d6701f3612',
    'dashboard/tests/test_movement_timing.py': '47ecdbf81819c3559692758edfce210d02d28bcbda39736d73bb0a5c2cbae513',
}
CHANNELS = range(1, 9)
EVENTS = ('entry', 'departure')
COLORS = {'G', 'Y', 'R'}
TURNS = ('straight', 'left', 'right')


def check(condition, label):
    if not condition:
        raise ValueError(label)


def digest(path):
    h = sha256()
    with path.open('rb') as f:
        for part in iter(lambda: f.read(1024*1024), b''):
            h.update(part)
    return h.hexdigest()


def raw_sources():
    for src, signature in FROZEN.items():
        check(digest(ROOT/src) == signature, 'Timing protocol changed')
    archive = json.loads((NOV/'manifest.json').read_bytes())
    plan = json.loads((RUN/'shared-freeze.json').read_bytes())
    checks = {'record': plan['source'][str(RECORD.relative_to(ROOT))],
              'raw': archive['checksums']['raw.sqlite3'], 'plot': archive['checksums']['snapshot.json']}
    check(digest(RECORD) == checks['record'], 'Model recording changed')
    check(digest(NOV/'snapshot.json') == checks['plot'], 'Snapshot changed')
    check(digest(NOV/'raw.sqlite3') == checks['raw'], 'Journal changed')
    record = json.loads(RECORD.read_bytes())
    snap = json.loads((NOV/'snapshot.json').read_bytes())
    entries = sorted((s for s in sites() if s['region'] == 'Florida'),
                     key=lambda s: s['reference_location']['lng'])
    check(manifest(entries) == snap['transform_manifest'], 'Transform differs')
    check(len(entries) == len(record['network']['sites']) == len(snap['sites']) == 7, 'Inventory differs')
    for k in ('start', 'end'):
        check(archive[k] == record[k] == snap[k] == record['network'][k], 'Different window')
    check(snap['end']-snap['start'] == 3600 and snap['start'] == plan['start'], 'Different hour')
    check(snap['time_basis'] == record['clock'] == 'receipt_debursted', 'Different clock')
    check(snap['processing_interval_s'] == .5 and not snap['merge_vehicle_classes'], 'Different sampler')
    return archive, checks, record, snap, entries


class WithReceipts(TrackCollector):
    """Mirror exactly the production collector's starts, discards and splits."""
    def __init__(self):
        super().__init__()
        self.pending = {}

    def observe(self, key, obs, unique):
        super().feed(key, obs.processed, obs.x, obs.y)
        if key in self.active:
            history = self.pending.setdefault(key, [])
            history.append(obs if unique else None)
            check(len(history) == len(self.active[key]), 'Point count changed')

    def flush(self, key):
        points = self.pending.pop(key, [])
        check(len(points) == len(self.active.get(key, [])), 'Fragment count changed')
        n = len(self.finished)
        super().flush(key)
        if len(self.finished) != n:
            record = self.finished[-1]
            for p, observed in zip(points, record['points'], strict=True):
                check(p is None or (p.session == key[0] and (p.processed, p.x, p.y) == observed),
                      'Point or session changed')
            record['paired'] = points


def collect(rows, rotation, mirror, merge):
    collector = WithReceipts()
    c, sn = math.cos(rotation), math.sin(rotation)
    identities = {}
    for index, (session, t, payload, receipt) in enumerate(rows):
        packet = json.loads(payload)
        frame = packet.get('frame', {})
        try:
            stamp = datetime.fromisoformat(frame.get('timestamp') or packet['timestamp'])
        except (ValueError, KeyError, TypeError):
            continue
        sdk = (stamp.replace(tzinfo=None)-datetime(2000, 1, 1)).total_seconds()
        objects = frame.get('objects', [])
        ids = Counter(str(o['id']) for o in objects if o.get('id'))
        for obj in objects:
            if not obj.get('id'):
                continue
            label = str(obj.get('classType', 'unknown'))
            if label not in MOTORS:
                continue
            key = (session, str(obj['id']), label)
            if merge:
                key = identities.setdefault(key[:2], key)
            try:
                x = float(obj.get('centerX', 0))
                y = float(obj.get('centerY', 0))*(-1 if mirror else 1)
            except (ValueError, TypeError):
                continue
            obs = Observation(session, index, label, sdk, receipt, t, c*x-sn*y, sn*x+c*y)
            unique = ids[key[1]] == 1 and 'centerX' in obj and 'centerY' in obj
            collector.observe(key, obs, unique)
        collector.expire(t)
    return collector.finish()


def gaps(stamps, start):
    return [[a-start, b-start] for a, b in zip(stamps, stamps[1:]) if b-a > 1.5]


def sample(db, snap, site, config):
    start, end = snap['start'], snap['end']
    sid = site['id']
    check(config['id'] == sid, 'Unexpected site order')
    check(site['coverage_basis'] == snap['time_basis'], 'Different coverage basis')
    raw, duplicate, audit, rows = read_frame_window(
        db, sid, start, min(end, site['last_receipt']), snap['time_basis'],
        sid in snap['moderate_timing_sites'], snap.get('clock_reorder_limit_s', 0), snap['processing_interval_s'])
    processed = [p[1] for p in rows]
    check((len(raw), duplicate, len(rows)) ==
          (site['raw_frames'], site['duplicate_frame_payloads'], site['frames']), 'Frame totals differ')
    check((raw[0], raw[-1], processed[0], processed[-1]) ==
          (site['first_receipt'], site['last_receipt'], site['first_observation_time'],
           site['last_observation_time']), 'Frame bounds differ')
    check(audit == site['clock_audit'], 'Clock audit differs')
    check(processed == sorted(processed) and start <= processed[0] <= processed[-1] <= end,
          'Sample order or coverage invalid')
    check(gaps(processed, start) == site['observation_gaps'] and gaps(raw, start) == site['receipt_gaps'],
          'Frame gaps differ')
    seconds = {int(t-start) for t in processed if 0 <= t-start < 3600}
    occupied = Counter(t//60 for t in seconds)
    check([occupied[m]/60 for m in range(60)] == site['coverage'], 'Minute coverage differs')
    angle = math.radians(config.get('preview_rotation_deg', 220))-math.radians(site['projection_bearing_deg'])
    complete = collect(rows, angle, config.get('preview_mirror_y', False), snap['merge_vehicle_classes'])
    # Keep the production guard: never pass receipt polls to the adjusted-time summary.
    summary = summarize(complete, [])
    for k in ('unknown_tracks', 'roles', 'movements', 'phase_samples'):
        check(summary[k] == site['movement_summary'][k], 'Archived movement summary differs')
    return complete, dict(raw=len(raw), duplicate=duplicate, sampled=len(rows), covered=len(seconds),
                          receiptGaps=len(site['receipt_gaps']), processedGaps=len(site['observation_gaps']),
                          adjusted=sum(t != original for _, t, _, original in rows),
                          unclassified=summary['unknown_tracks'])


def signals(db, start, site, spec):
    sessions = {str(tr['source_key'][0]) for tr in site['tracks'] if tr.get('source_key')}
    original = db.execute('SELECT received,session,payload FROM phase_samples WHERE site=? '
                          'AND received BETWEEN ? AND ? ORDER BY received',
                          (site['id'], start-10, start+3610)).fetchall()
    chosen = [row for row in original if row[1] in sessions]
    epochs = [sid for sid, _ in groupby(chosen, key=lambda row: row[1])]
    check(len(chosen) == spec['polls'] and set(epochs) == sessions and
          len(epochs) == len(sessions) == spec['sessions'], 'Signal session coverage differs')
    clock = phase_clock(chosen, start, 3600)
    check(runs([''.join(clock[p][t] for p in CHANNELS) for t in range(3600)]) == spec['replay'],
          'Original clock differs')
    # Keep every intervening poll for the strict same-session test, even if
    # outside the editor's session set. Never skip over a different session.
    polls = [(t, sid, json.loads(raw)) for t, sid, raw in original]
    return clock, polls


def new_event(phase):
    return dict(absent=Counter(), outcome=Counter(), adjusted=Counter(), byBin=[Counter() for _ in range(12)],
                joint={str(k): Counter() for k in CHANNELS if k != phase})


def new_rows(i, record, clock):
    columns = {}
    for arm, dests in DESTINATIONS.items():
        a = record['network']['sites'][i]['approaches'][arm]
        check(a['destinations'] == dests, 'Destination order differs')
        left = LEFT[arm] if 'G' in clock[LEFT[arm]] else THROUGH[arm]
        check(a['phases'] == [THROUGH[arm], left, THROUGH[arm]], 'Phase assignment differs')
        counts = record['movementCounts'][str(i)+arm]
        for m, dest in enumerate(dests):
            code, phase = arm+dest, a['phases'][m]
            check(MOVEMENTS[code]['turn'] == TURNS[m], 'Turn order differs')
            columns[code] = dict(arm=arm, turn=TURNS[m], phase=phase, leftFallback=m == 1 and phase == THROUGH[arm],
                                 classified=counts[m], classes=Counter(), exclusions=Counter(), kept=0,
                                 events={kind: new_event(phase) for kind in EVENTS})
    check(set(columns) == set(MOVEMENTS), 'Incomplete movement inventory')
    return columns


def observe_event(data, step, points, start, polls, times, clock, phase):
    if isinstance(step, str):
        data['absent'][step] += 1
        return
    window = bounds(points, step, start)
    colors = {p: supported_color(start, window, points[0].session, times, polls, p, clock[p]) for p in CHANNELS}
    assigned = colors[phase]
    data['outcome'][assigned] += 1
    if any(points[j].raw != points[j].processed for j in step):
        data['adjusted'][assigned] += 1
    index = math.floor((points[step[1]].processed-start)/300)
    if 0 <= index < 12:
        data['byBin'][index][assigned if assigned in COLORS else '?'] += 1
    else:
        check(assigned == 'boundary' and index == 12, 'Unexpected bin boundary')
        data['atEnd'] = data.get('atEnd', 0)+1
    for k, value in colors.items():
        if k != phase:
            pair = (assigned if assigned in COLORS else '?')+(value if value in COLORS else '?')
            data['joint'][str(k)][pair] += 1


def tally(complete, columns, start, polls, clock):
    # Multiplicity includes unknown tracks of length >= 8. Keys remain transient.
    fragments = Counter(tr['key'][:2] for tr in complete)
    times = [t for t, _, _ in polls]
    check(sorted(times) == times, 'Invalid poll order')
    for tr in complete:
        code = tr['movement'].get('movement')
        if code is None:
            continue
        key, points = tr['key'], tr['paired']
        row = columns[code]
        check(key[2] in MOTORS, 'Unsupported motor label')
        row['classes'][key[2]] += 1
        reason = exclusion(points, code, fragments[key[:2]])
        if reason:
            row['exclusions'][reason] += 1
            continue
        row['kept'] += 1
        for kind, step in pairs(points).items():
            observe_event(row['events'][kind], step, points, start, polls, times, clock, row['phase'])
    for row in columns.values():
        reconcile(row)


def reconcile(row):
    check(sum(row['classes'].values()) == row['classified'] ==
          row['kept'] + sum(row['exclusions'].values()), 'Classification ledger differs')
    for event in row['events'].values():
        count = sum(event['outcome'].values())
        check(sum(event['absent'].values()) + count == row['kept'], 'Event ledger differs')
        check(all(v <= event['outcome'].get(k, 0) for k, v in event['adjusted'].items()),
              'Adjusted tally differs')
        bins = Counter()
        for b in event['byBin']:
            bins.update(b)
        bins['?'] += event.get('atEnd', 0)
        check(sum(bins.values()) == count and
              all(bins[c] == event['outcome'].get(c, 0) for c in COLORS), 'Bin coverage differs')
        check(set(event['joint']) == {str(p) for p in CHANNELS if p != row['phase']}, 'Missing pair')
        for other in event['joint'].values():
            margin = Counter()
            for pair, n in other.items():
                check(len(pair) == 2 and set(pair) <= COLORS | {'?'}, 'Unexpected indication')
                margin[pair[0]] += n
            check(margin == bins, 'Joint support differs')


def audit():
    archive, checks, record, snap, entries = raw_sources()
    results = []
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        check(db.execute('PRAGMA query_only').fetchone() == (1,), 'Read-only mode unavailable')
        for table in ('frames', 'phase_samples'):
            check(db.execute('SELECT COUNT(*) FROM '+table).fetchone()[0] == archive['raw_counts'][table],
                  'Journal coverage differs')
        for i, config in enumerate(entries):
            site, spec = snap['sites'][i], record['network']['sites'][i]
            check(config['id'] == site['id'] == spec['id'], 'Unexpected site identity')
            check(spec['name'].isascii() and spec['name'].replace(' ', '').isalpha(), 'Invalid site label')
            clock, polls = signals(db, snap['start'], site, spec)
            columns = new_rows(i, record, clock)
            complete, inventory = sample(db, snap, site, config)
            tally(complete, columns, snap['start'], polls, clock)
            results.append(dict(name=spec['name'], frames=inventory, movements=columns))
            del complete
            print('Reconciled site', i+1, 'of 7', flush=True)
    check(sum(r['frames']['raw'] for r in results) + 197 == archive['raw_counts']['frames'],
          'Published plot cutoff differs')
    return dict(version=1, start=snap['start'], protocol=FROZEN, sources=checks, sites=results)


def publish(path, packet):
    encoded = json.dumps(packet, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()
    wrapper = b'{"hash":"'+sha256(encoded).hexdigest().encode()+b'","result":'+encoded+b'}'
    with NamedTemporaryFile(dir=path.parent) as tmp:
        tmp.write(wrapper)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.link(tmp.name, path)


def main():
    with (RUN/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        check(not TARGET.exists(), 'Existing report retained')
        result = audit()
        publish(TARGET, result)
        print('Saved aggregate evidence for all sites')


if __name__ == '__main__':
    main()
