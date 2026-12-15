"""Synthetic guardrails for read-only November movement reconstruction."""
from datetime import datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest

from scripts.sr436_movement_reports import (CHANNELS, DESTINATIONS, LEFT, THROUGH, MOTORS,
                                             FROZEN, ROOT, collect, digest, gaps, new_rows, publish,
                                             reconcile, tally)


def frames(base=1000, label='1'):
    xs = [-65, -60, -55, -45, -45, -45, -40, -32, -25, -18, -7, 0, 5, 13, 30, 40, 45, 50, 55]
    result = []
    for index, x in enumerate(xs):
        stamp = datetime(2026, 11, 24)+timedelta(seconds=index)
        obj = {'id': 'sample', 'classType': label, 'centerX': x, 'centerY': 0}
        payload = json.dumps(dict(frame=dict(timestamp=stamp.isoformat(), objects=[obj])))
        result.append((base, base+index, payload, base+index+(.1 if index == 6 else 0)))
    return result


def setup():
    a, counts = {}, {}
    for arm, dests in DESTINATIONS.items():
        a[arm] = dict(phases=[THROUGH[arm], LEFT[arm], THROUGH[arm]], destinations=dests)
        counts['0'+arm] = [int(arm == 'W'), 0, 0]
    record = dict(network=dict(sites=[dict(approaches=a)]), movementCounts=counts)
    clock = {k: 'G'*3600 for k in CHANNELS}
    clock[2] = 'R'*200+'G'*3400
    cols = new_rows(0, record, clock)
    def poll(t):
        return (t, 1000, dict(initialized=True, phases={
            str(p): dict(status='RED' if p == 2 else 'GREEN', received_at=999) for p in CHANNELS if p != 8}))
    return cols, clock, [poll(t) for t in range(1000, 1021, 5)]


class Reconstruction(unittest.TestCase):
    def test_frozen_protocol_and_raw_gap_rule(self):
        for path, expected in FROZEN.items():
            self.assertEqual(digest(ROOT/path), expected)
        self.assertEqual(gaps([1000, 1001.5, 1004, 1004.1], 1000), [[1.5, 4]])

    def test_track_splits_have_exact_receipts_and_ignore_nonmotor_classes(self):
        for label in MOTORS:
            rows = frames(label=label)
            complete = collect(rows+frames(1025, label), 0., False, False)
            self.assertEqual(len(complete), 2)
            for tr in complete:
                self.assertEqual(tr['movement']['movement'], 'WE')
                self.assertEqual(tr['paired'][6].raw, tr['paired'][0].raw+6.1)
                self.assertEqual(tr['paired'][6].processed-tr['paired'][0].processed, 6)
                self.assertEqual(tr['paired'][6].label, label)
        self.assertFalse(collect(frames(label='12'), 0., False, False))

    def test_two_endpoints_and_phase_comparisons(self):
        tracks = collect(frames(), 0., False, False)
        cols, clock, polls = setup()
        tally(tracks, cols, 1000, polls, clock)
        row = cols['WE']
        self.assertEqual(row['classified'], 1)
        self.assertEqual(row['kept'], 1)
        for kind, event in row['events'].items():
            self.assertEqual(event['outcome'], {'G': 1})
            self.assertEqual(event['joint']['2'], {'GR': 1})
            self.assertEqual(event['joint']['8'], {'G?': 1})
            self.assertEqual(event['adjusted']['G'], int(kind == 'departure'))
            self.assertEqual(event['byBin'][0], {'G': 1})
        row['events']['entry']['joint']['2']['RG'] += 1
        with self.assertRaises(ValueError):
            reconcile(row)

    def test_duplicate_identity_and_gap_do_not_create_extra_evidence(self):
        for variant in ['two', 'missing', 'duplicate', 'mixed']:
            cols, clock, polls = setup()
            rows = frames()
            if variant == 'two':
                rows += [(1000, b, c, d) for _, b, c, d in frames(1025)]
                cols['WE']['classified'] = 2
                reason = 'fragmented'
            else:
                session, t, text, arrival = rows[5]
                event = json.loads(text)
                objects = event['frame']['objects']
                if variant == 'missing':
                    objects.clear()
                    reason = 'skipped'
                elif variant == 'mixed':
                    objects[0]['classType'] = '4'
                    reason = 'classification'
                else:
                    objects.append({**objects[0], 'classType': '12'})
                    reason = 'provenance'
                rows[5] = session, t, json.dumps(event), arrival
            tracks = collect(rows, 0., False, variant == 'mixed')
            tally(tracks, cols, 1000, polls, clock)
            self.assertEqual(cols['WE']['kept'], 0)
            self.assertEqual(cols['WE']['exclusions'], {reason: len(tracks)})

    def test_original_clock_unresolved_and_classification_mismatch(self):
        tracks = collect(frames(), 0., False, False)
        cols, clock, polls = setup()
        clock[6] = 'R'*10+'G'*3590
        tally(tracks, cols, 1000, polls, clock)
        self.assertEqual(cols['WE']['events']['entry']['outcome'], {'gridConflict': 1})
        self.assertEqual(cols['WE']['events']['entry']['joint']['2'], {'?R': 1})
        cols, clock, polls = setup()
        cols['WE']['classified'] = 2
        with self.assertRaises(ValueError):
            tally(tracks, cols, 1000, polls, clock)

    def test_private_atomic_report_cannot_overwrite(self):
        with TemporaryDirectory() as d:
            file = Path(d)/'test.json'
            publish(file, {'n': 3})
            self.assertEqual(file.stat().st_mode & 0o777, 0o600)
            with self.assertRaises(FileExistsError):
                publish(file, {'n': 4})
            self.assertEqual(json.loads(file.read_bytes())['result'], {'n': 3})
