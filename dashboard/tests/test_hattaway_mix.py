"""Exercise timing, movement and delay accounting, including unsupported groups."""
import json
from pathlib import Path
import sys
import unittest
from statistics import fmean

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from sr436_hattaway_mix import (GROUPS, OUTPUT, ROOT, balance, empty, movement, record, samples)
from sr436_hattaway_report import package


class HattawayMix(unittest.TestCase):
    def test_provisional_arms(self):
        self.assertEqual(movement('EW'), 'through')
        for code in ('NW', 'SW', 'EN', 'ES'):
            self.assertEqual(movement(code), 'turn')
        self.assertEqual(movement(None), 'unknown')
        with self.assertRaises(ValueError):
            movement('WE')

    def test_overlap_and_speed_thresholds(self):
        points = [[0, 0, 1], [2, 0, 4], [3, 0, 2.5], [4, 0, 1], [7, 0, 5]]
        self.assertEqual(samples(dict(points=points), 2, 3), (True, True))
        self.assertEqual(samples(dict(points=points), .1, 2.1), (False, False))
        with self.assertRaises(ValueError):
            samples(dict(points=[[0, 0, 3], [4, 0, 4]]), 1, 3)
        a = empty()
        for sec in [-2., 10., 11., 24.]:
            record(a, sec, sec < 20., False)
        self.assertEqual((a['seconds'], a['capped'], a['excess'], a['tail'], a['slowTail']),
                         (43., 28., 15., 2, 1))

    def test_reconcile_when_one_group_has_no_turns(self):
        b = {key: {k: empty() for k in GROUPS} for key in ['through', 'turn', 'unknown', 'all']}
        for k, move, n, sec in [('long', 'through', 15, 1), ('added', 'through', 15, 5),
                                ('added', 'turn', 10, 10), ('long', 'unknown', 5, 2)]:
            for _ in range(n):
                record(b[move][k], sec, False, False)
                record(b['all'][k], sec, False, False)
        v = balance([b], 'through', 'all')
        self.assertEqual(v['weight'], 20)
        self.assertEqual(v['delta']['seconds'], 4)
        self.assertEqual(v['delta']['turn'], 2)
        self.assertEqual(v['delta']['unknown'], -.25)
        self.assertEqual(v['delta']['all'], 5.75)
        self.assertIsNone(balance([b], 'turn')['delta'])
        self.assertIsNone(balance([b], 'unknown')['delta'])

    @unittest.skipUnless((OUTPUT/'dec-hattaway-mix.json').is_file(), 'Local gate checks only')
    def test_independent_standardized_differences(self):
        report = package()
        file = ROOT / 'dashboard/static/florida-simulation-hattaway-mix.local.json'
        if file.exists():
            self.assertEqual(report, json.loads(file.read_bytes()))
        for day in ('nov', 'dec'):
            data = json.loads((OUTPUT/f'{day}-hattaway-mix.json').read_bytes())
            for gate, table in data['gates'].items():
                groups = report['periods'][day]['gates'][gate]
                self.assertEqual(len(groups), 12)
                # Replicate means rather than using balance() or its differences.
                def average(key, total, count):
                    return fmean(b[key][total]/b[key][count] for b in groups
                                 for _ in range(min(b['long']['n'], b['added']['n'])))
                for total, count, kind, col in [('seconds', 'n', 'all', 'seconds'),
                                                ('excess', 'n', 'all', 'excess'),
                                                ('throughSeconds', 'through', 'sameWeights', 'seconds')]:
                    delta = average('added', total, count) - average('long', total, count)
                    self.assertAlmostEqual(delta, table['results'][kind]['delta'][col])
                self.assertEqual(len(table['results']['sameWeights']['bins']), 12)
                for key in GROUPS:
                    t = table['totals']['all'][key]
                    self.assertEqual(t['tail'], t['slowTail'])
                    self.assertEqual(t['n'], table['totals']['oneSecond'][key]['n'])
