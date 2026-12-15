"""Independent time-window checks using known fragment durations."""
import csv
from datetime import datetime
import io
import json
from math import fsum
from random import Random
import subprocess
import unittest

from scripts import sr436_plaza_cells as pc


def summarize(trips):
    times = [sum(x[1]) for x in trips]
    delays = [x-3*pc.FREE for x in times]
    return dict(n=len(trips), crossesBin=sum(t-s < 0 for (t, _), s in zip(trips, times)),
                over10=sum(v > 10 for v in delays), excess=fsum(max(0, v-10) for v in delays),
                seconds=fsum(delays), cellSeconds=[fsum(x[i]-pc.FREE for _, x in trips) for i in range(3)])


def fixture(trips):
    row = {'all': summarize(trips)}
    for j, name in enumerate(pc.PARTITIONS):
        width = j % 4 + 1
        row[name] = {str(i): summarize(trips[i::width]) for i in range(width)}
    row['byMovement'] = dict(EW=summarize(trips[::2]), other=summarize(trips[1::2]))
    row['stateMoves'] = dict(green_EW=summarize(trips[::4]), other_EW=summarize(trips[2::4]),
                             other=summarize(trips[1::2]))
    return row


class WindowAccounting(unittest.TestCase):
    def test_discarding_an_incomplete_group_is_optional(self):
        # Only 10 seconds of the first cell fall before the window.
        trips = [(20, [15, 10, 5]), (100, [1, 1, 1])]
        r = fixture(trips)
        self.assertAlmostEqual(pc.outside(summarize(trips), 0), 30.)
        result = pc.contribution(r, 0, False)
        self.assertEqual(result['contained'], [1., 1., 1.])
        self.assertTrue(all(x <= y for x, y in zip(result['minimum'], [6, 11, 6])))
        full = pc.contribution(r, 300, False)
        self.assertEqual(full['minimum'], [16., 11., 6.])

    def test_negative_delays_are_retained_and_overlaps_are_not_added(self):
        trips = [(25., [.1, .5, 1.]), (55., [.3, .5, .7])]
        r = fixture(trips)
        self.assertLess(r['all']['seconds'], 0)
        result = pc.contribution(r, 0, False)
        for i, expected in enumerate([.4, 1., 1.7]):
            self.assertAlmostEqual(result['minimum'][i], expected)
            self.assertAlmostEqual(result['contained'][i], expected)
        r['byState']['extra'] = summarize(trips)
        with self.assertRaises(ValueError):
            pc.validate(r, dict(n=2, observed=r['all']['seconds']/2))

    def test_random_paths_against_exact_clipping(self):
        random = Random(436)
        for _ in range(700):
            trips = [(random.random()*300, [random.random()**7*420 for _ in range(3)])
                     for _ in range(random.randint(1, 20))]
            row = fixture(trips)
            pc.validate(row, dict(n=len(trips), observed=row['all']['seconds']/len(trips)))
            # Exact elapsed time between successive gates after clipping.
            offset = random.choice([0, 0, 300, 600, 900])
            known = [0.]*3
            visible = [0.]*3
            for j, (end, times) in enumerate(trips):
                left = end+offset-sum(times)
                for i, duration in enumerate(times):
                    segment = max(0., left+duration)-max(0., left)
                    known[i] += segment
                    if j % 2 == 0:
                        visible[i] += segment
                    left += duration
            result = pc.contribution(row, offset, False)
            for i in range(3):
                self.assertLessEqual(result['minimum'][i], known[i]+1e-7)
                self.assertLessEqual(result['through'][i], visible[i]+1e-7)
                self.assertLessEqual(result['contained'][i], result['minimum'][i]+1e-7)


@unittest.skipUnless(pc.WEB.exists(), 'Private cell study unavailable')
class NovemberCells(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = pc.verify()
        cls.obs = json.loads(pc.OBS.read_bytes())['rows']
        cls.windows = {(w['first'], w['last']): w for w in cls.data['windows']}

    def test_full_hour_matches_the_original_completed_paths(self):
        hour = self.windows[1, 12]
        self.assertEqual((hour['n'], hour['throughN'], hour['crossBin']), (929, 911, 22))
        for i in range(3):
            for part, totals in [('all', hour['minimum']), ('EW', hour['through'])]:
                rows = [r['all'] if part == 'all' else r['byMovement'][part] for r in self.obs]
                self.assertAlmostEqual(totals[i], fsum(r['cellSeconds'][i]+r['n']*20/17.8816 for r in rows))
        self.assertEqual((hour['scored'], hour['flagged']), (8, 6))
        self.assertAlmostEqual(hour['minimum'][1]-hour['simulated']['timed'][1], 842.58, places=2)
        self.assertTrue(all(v[1] < hour['through'][1] for v in hour['simulated'].values()))
        self.assertLess(hour['minimum'][2], hour['simulated']['timed'][2])
        self.assertEqual((self.windows[8, 9]['scored'], self.windows[8, 9]['flagged']), (2, 0))
        self.assertGreater(self.windows[8, 9]['contained'][1], self.windows[8, 9]['simulated']['timed'][1])

    def test_intervals_allow_more_time_together_than_apart(self):
        for (first, last), w in self.windows.items():
            for split in range(first, last):
                x, y = self.windows[first, split], self.windows[split+1, last]
                for i in range(3):
                    for k in ['minimum', 'through', 'contained']:
                        self.assertGreaterEqual(w[k][i]+1e-7, x[k][i]+y[k][i])
                    for name, times in w['simulated'].items():
                        self.assertAlmostEqual(times[i], x['simulated'][name][i]+y['simulated'][name][i])

    def test_export_every_window_and_model(self):
        js = """
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const engine=require('./dashboard/static/florida-simulation-engine.js');
const west=read('westbound'),mesh=engine.network({sites:west.geometry},west.physics);
const clock=require('./dashboard/static/florida-plaza-clock.js').adapt(read('plaza-clock'),west);
const ramps=require('./dashboard/static/florida-discharge-review.js').adapt(read('discharge'),west);
const ui=require('./dashboard/static/florida-plaza-cells.js'),raw=read('plaza-cells');
const study=ui.adapt(raw,west,mesh,clock,ramps);
process.stdout.write(ui.csv(study));
"""
        text = subprocess.check_output(['node', '-e', js], cwd=pc.ROOT, text=True)
        rows = list(csv.DictReader(io.StringIO(text)))
        self.assertEqual(len(rows), 78*3*5)
        names = {'Timed CTM': 'timed', 'Yellow only': 'yellow', 'Assumed green': 'continuous',
                 '3.42 s release': 'ramp1', '6.84 s release': 'ramp2'}
        visited = set()
        for row in rows:
            f, l = int(row['first_bin']), int(row['last_bin'])
            w, model, i = self.windows[f, l], names[row['scenario']], int(row['cell_id'])-132
            visited.add((f, l, model, i))
            self.assertEqual((int(row['gate_from_m']), int(row['gate_to_m'])), (70-20*i, 50-20*i))
            self.assertEqual(row['zone'], 'America/New_York')
            for label, j in [('start_utc', f-1), ('end_utc_exclusive', l)]:
                stamp = datetime.fromisoformat(row[label].replace('Z', '+00:00')).timestamp()
                self.assertAlmostEqual(stamp, self.data['start']+300*j, delta=.001)
            self.assertEqual(int(row['paths_completed']), w['n'])
            self.assertEqual(int(row['flagged_intervals']), w['flagged'])
            self.assertEqual(int(row['delay_scored_intervals']), w['scored'])
            flags = self.data['flags'][f-1:l]
            self.assertEqual(row['original_exclusions'], ' | '.join(str(j+f)+' '+s
                             for j, flag in enumerate(flags) for s in flag['reasons']))
            for label, field in [('contained_vehicle_s', 'contained'), ('minimum_vehicle_s', 'minimum'),
                                 ('through_minimum_vehicle_s', 'through')]:
                self.assertAlmostEqual(float(row[label]), w[field][i])
            v = w['simulated'][model][i]
            d = w['minimum'][i]-v
            self.assertAlmostEqual(float(row['simulated_vehicle_s']), v)
            self.assertAlmostEqual(float(row['minimum_minus_simulated_vehicle_s']), d)
            if d > 1e-7:
                self.assertAlmostEqual(float(row['shortfall_s_per_completed_path']), d/w['n'])
            else:
                self.assertEqual(row['shortfall_s_per_completed_path'], '')
            for name, src in [('measured_60m_s_veh', 'observed'), ('timed_60m_s_veh', 'timed'),
                              ('timed_order_low', 'low'), ('timed_order_high', 'high'), ('timed_fifo', 'fifo')]:
                if model == 'timed' and f == l:
                    self.assertAlmostEqual(float(row[name]), self.data['tags']['rows'][f-1][src])
                else:
                    self.assertEqual(row[name], '')
        self.assertEqual(len(visited), len(rows))
