"""Independently check the threshold equations and both browser exports."""
from csv import DictReader
from datetime import datetime
from io import StringIO
import json
from math import fsum
from random import Random
import subprocess
import unittest

from scripts import sr436_plaza_missing_delay as dx


class UnknownMean(unittest.TestCase):
    def test_point_of_equal_error_and_preference(self):
        random = Random(436)
        for _ in range(2000):
            n = random.randint(1, 150)
            k = random.uniform(0.1, 35)
            observed, before, after = [random.uniform(-2, 50) for _ in range(3)]
            r = dx.threshold(n, observed, n+50, k, before, after)
            self.assertEqual(r['status'], 'conditional')
            self.assertAlmostEqual(r['outside'], 50-k)

            def difference(mean):
                average = (observed*n+k*mean)/(n+k)
                return abs(after-average)-abs(before-average)

            self.assertAlmostEqual(difference(r['tie']), 0)
            self.assertAlmostEqual(difference(r['baseline']), abs(after-before))
            self.assertAlmostEqual(difference(r['trial']), -abs(after-before))
            self.assertEqual(difference(r['tie']+1) < 0, r['closer'] == 'above')
            self.assertEqual(difference(r['tie']-1) < 0, r['closer'] == 'below')

    def test_impossible_empty_and_tied_cases(self):
        for k, a, state in [(-1, 6, 'below complete sample'), (0, 6, 'no additional support'),
                            (10, 5, 'no change')]:
            r = dx.threshold(1, 1, 11, k, 5, a)
            self.assertEqual(r['status'], state)
            self.assertNotIn('tie', r)
        with self.assertRaises(ValueError):
            dx.threshold(4, 1, 10, 8, 5, 6)
        with self.assertRaises(ValueError):
            dx.threshold(0, 1, 10, 8, 5, 6)
        self.assertEqual(dx.samples({'reasons': []}, 1, 2), {})


@unittest.skipUnless(dx.WEB.exists(), 'Local gate and CTM summaries unavailable')
class MissingDelayArchive(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = dx.verify()['rows']
        cls.clock = json.loads(dx.CLOCK.read_bytes())
        js = """
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const engine=require('./dashboard/static/florida-simulation-engine.js');
const west=read('westbound'),mesh=engine.network({sites:west.geometry},west.physics);
const clock=require('./dashboard/static/florida-plaza-clock.js').adapt(read('plaza-clock'),west);
const ui=require('./dashboard/static/florida-missing-delay.js');
const studies=ui.adapt(read('missing-delay'),clock,mesh);
process.stdout.write(JSON.stringify([ui.csv(studies),ui.ranges(studies)]));
"""
        result = subprocess.check_output(['node', '-e', js], cwd=dx.ROOT, text=True)
        cls.rows, cls.ranges = [list(DictReader(StringIO(x))) for x in json.loads(result)]

    def test_every_interval_and_original_exclusions(self):
        self.assertEqual(len(self.rows), 336)
        for j, row in enumerate(self.rows):
            t = self.clock['trials'][j//168]
            b, g = t['rows'][j % 168], self.raw[j % 168]
            self.assertEqual(row['assumption'], t['mode'])
            self.assertEqual(row['site'], self.clock['sites'][b['i']])
            self.assertEqual(row['direction'], b['direction'])
            self.assertEqual(row['start_ny'], datetime.fromtimestamp(b['start'], dx.ZONE).strftime('%Y-%m-%d %H:%M:%S'))
            self.assertEqual(row['zone'], 'America/New_York')
            self.assertEqual(row['count_reasons'], ' | '.join(b['reasons']['count']))
            self.assertEqual(row['delay_reasons'], ' | '.join(b['reasons']['delay']))
            self.assertEqual(int(row['complete']), b['ref']['n'])
            self.assertEqual(int(row['downstream']), b['ref']['stop'])
            self.assertEqual(int(row['recorded_entries']), b['ref']['count'])
            self.assertEqual(int(row['sampled_entries']), g['entries'])
            self.assertEqual(int(row['frame_pair_entries']), g['pairEntries'])
            self.assertAlmostEqual(float(row['receipt_delay_s']), g['receiptMean'])
            for name, flag in [('delivery_gap', 'gap'), ('sensor_step', 'step'), ('delivery_adjustment', 'adjusted')]:
                self.assertEqual(row[name], str(g[flag]).lower())
            for metric, suffix in [('count', ''), ('delay', '_s')]:
                value = row['paired_'+metric+'_abs_error_change']
                radius = row[metric+'_excluded_radius'+suffix]
                if metric == 'count' and b['boundary']:
                    self.assertEqual((value, radius), ('', ''))
                    continue
                a, c = b['phase'][metric], b['timed'][metric]
                if b['reasons'][metric]:
                    self.assertEqual(value, '')
                    self.assertAlmostEqual(float(radius), abs(a-c))
                else:
                    y = b['ref'][metric]
                    self.assertAlmostEqual(float(value), abs(c-y)-abs(a-y))
                    self.assertEqual(float(radius), 0)
            for k in ['all', 'sampled', 'pairs']:
                scenario = g[t['mode']]['cases'].get(k, {})
                self.assertEqual(row[k+'_status'], scenario.get('status', ''))
                for label in ['baseline', 'trial', 'tie', 'k', 'outside']:
                    if label in scenario:
                        self.assertAlmostEqual(float(row[k+'_'+label]), scenario[label])
                    else:
                        self.assertEqual(row[k+'_'+label], '')

    def test_all_range_endpoints_from_common_references(self):
        # For each excluded observation choosing the trial prediction as
        # the common reference reaches the lower endpoint. Reversing reaches
        # the upper. Scored observations keep their recorded values.
        self.assertEqual(len(self.ranges), 186)
        self.assertEqual(len({(x['scope'], x['window'], x['assumption']) for x in self.ranges}), 186)
        for x in self.ranges:
            t = next(t for t in self.clock['trials'] if t['mode'] == x['assumption'])
            m = x['metric']
            sites = [i for i, name in enumerate(self.clock['sites']) if x['scope'].startswith(name)]
            rows = [b for b in t['rows'] if (not sites or b['i'] in sites)
                    and (not x['direction'] or x['direction'] == b['direction'])
                    and (m != 'count' or not b['boundary'])
                    and (x['window'] == 'Hour' or (x['window'] == 'First 30 min') == (b['bin'] <= 6))]
            self.assertEqual(len(rows), int(x['total']))
            kept = [b for b in rows if not b['reasons'][m]]
            self.assertEqual(len(kept), int(x['scored']))
            if not kept:
                self.assertEqual(x['paired_mae_change'], '')
            for key, source in [('possible_low', 'timed'), ('possible_high', 'phase')]:
                terms = []
                for b in rows:
                    target = b[source][m] if b['reasons'][m] else b['ref'][m]
                    terms.append(abs(target-b['timed'][m])-abs(target-b['phase'][m]))
                self.assertAlmostEqual(float(x[key]), fsum(terms)/len(rows), places=10)

    def test_essex_uses_the_delay_strip_and_same_clock(self):
        g = next(r for r in self.raw if r['i'] == 3 and r['bin'] == 6 and r['direction'] == 'westbound')
        self.assertEqual((g['complete'], g['exits'], g['receiptComplete'], g['receiptExits']), (86, 184, 68, 162))
        self.assertEqual((g['entries'], g['pairEntries'], g['storage']), (100, 109, 34.8))
        self.assertTrue(g['gap'] and g['adjusted'] and not g['step'])
        cases = g['continuous']['cases']
        self.assertAlmostEqual(cases['all']['tie'], 38.7269528182)
        self.assertAlmostEqual(cases['sampled']['tie'], 56.5073192791)
        self.assertAlmostEqual(cases['pairs']['tie'], 50.9926896274)
