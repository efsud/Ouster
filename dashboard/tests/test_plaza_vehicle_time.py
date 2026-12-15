"""Direct integration using the frozen geometry, independent of the JS cell builder."""
from collections import Counter
from math import floor, fsum
import unittest

from dashboard.tests.test_discharge_study import BASE, DASH, FOLDER, ROOT, RESULT as RAMPS, arm, included, load, sha
from dashboard.tests.test_plaza_clock_study import RESULT as CLOCK, SIGNALS

FILE = FOLDER / 'nov-plaza-vehicle-time.json'
GEOMETRY = ROOT / 'data/mgctm/validation-20261124-20261208T200100/frozen-model.json'


def cells(model):
    for i, site in enumerate(model['geometry']):
        for side, a in site['approaches'].items():
            if not sum(a['turnCounts']):
                continue
            v = a['speed']
            wave = 4.5
            if side in 'EW':
                q = model['physics']['arterialCapacityVph']/3600
                wave = q/(.145-q/v)
            groups = a['groups']
            for inner, length, lanes in [(False, a['length']-60, groups['shared']),
                                         *((True, 60, n) for n in groups.values())]:
                if length <= 0:
                    continue
                n = max(1, floor(length/max(v, wave, 15)))
                for _ in range(n):
                    yield str(i)+side, inner, length*lanes/n, v


@unittest.skipUnless(all(p.exists() for p in (BASE, CLOCK, DASH, RAMPS, GEOMETRY, FILE, SIGNALS)),
                     'Local time accounting unavailable')
class VehicleTime(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = load(FILE)
        cls.model = load(GEOMETRY)
        cls.mesh = list(cells(cls.model))
        cls.base = load(BASE)['run']
        cls.runs = {t['mode']: t['run'] for t in load(CLOCK)['trials']}
        cls.runs.update({'ramp'+str(t['periods']): t['run'] for t in load(RAMPS)['late']})
        cls.rows = {(arm(r), r['bin']): r for r in load(DASH)['periods']['nov']['rows']}

    def test_fingerprints_and_support(self):
        for path, expected in self.out['source'].items():
            self.assertEqual(sha(ROOT/path), expected)
        self.assertEqual(len(self.mesh), 217)
        self.assertEqual(Counter(c[1] for c in self.mesh), {True: 115, False: 102})
        self.assertEqual({item['id'] for item in self.out['cases']}, set(self.runs))
        self.assertEqual(len(self.out['cases']), 4)

    def test_every_cell_and_bin(self):
        for case in self.out['cases']:
            alt = self.runs[case['id']]
            self.assertEqual(set(x['key'] for x in case['rows']), set(self.base['bins']))
            for row in case['rows']:
                k = row['key']
                path = [(i, inside, size, v) for i, (key, inside, size, v) in enumerate(self.mesh) if key == k]
                self.assertEqual(len(path), row['inside']+row['link'])
                self.assertEqual(len(row['bins']), 12)
                for j, data in enumerate(row['bins']):
                    base, new = self.base['bins'][k][j], alt['bins'][k][j]
                    def integrate(inner):
                        return fsum((alt['density'][j][i]-self.base['density'][j][i])*size*0.3
                                    for i, inside, size, _ in path if inside == inner)
                    gate, link = integrate(True), integrate(False)
                    flow = new['count']-base['count']
                    service = new['service']-base['service']
                    trips = new['trips']-base['trips']
                    lost = new['delaySeconds']-base['delaySeconds']
                    free = 60*trips/path[0][-1]
                    exp = dict(gate=gate, upstream=link, total=gate+link, delay=lost, reference=free,
                               residual=gate-lost-free, entries=flow, served=service, completed=trips,
                               stock=flow-service, tagged=flow-trips,
                               queueMetreSeconds=300*(new['queueMean']-base['queueMean']))
                    r = self.rows.get((k, j+1))
                    ok = r is not None and included(r, 'delay') and min(new['trips'], base['trips']) >= 1
                    exp.update(pairs=int(ok), scoredDelay=lost if ok else 0, unscoredDelay=0 if ok else lost)
                    if ok:
                        obs = r['ref']['delay']
                        change = abs(new['delay']-obs)-abs(base['delay']-obs)
                        self.assertAlmostEqual(data['errorChange'], change, places=8)
                    else:
                        self.assertIsNone(data['errorChange'])
                    for field, val in exp.items():
                        self.assertAlmostEqual(data[field], val, places=8)
                        if row['direction'] == 'side':
                            self.assertAlmostEqual(val, 0, places=8)
                    self.assertAlmostEqual(base['backlog'], new['backlog'])
                for field, v in row['hour'].items():
                    self.assertAlmostEqual(v, fsum(x[field] for x in row['bins']), places=9)
            for direction, totals in case['groups'].items():
                for field, v in totals.items():
                    self.assertAlmostEqual(v, fsum(r['hour'][field] for r in case['rows']
                                                   if r['direction'] == direction), places=9)
            for name, run in [('netBefore', self.base), ('netAfter', alt)]:
                estimate = fsum(x*self.mesh[i][2]*0.3 for band in run['density'] for i, x in enumerate(band))
                self.assertAlmostEqual(case[name], estimate, places=6)
                a = run['audit']
                self.assertAlmostEqual(a['initial']+a['entered'], a['exited']+a['final'], places=6)
            self.assertAlmostEqual(case['netAfter']-case['netBefore'], case['entire']['total'], places=6)

    def test_plaza_time_via_first_moment_and_essex_signal_bound(self):
        for case in self.out['cases']:
            alt = self.runs[case['id']]
            # Each marginal transfer following the stock sample affects
            # exactly 3599 - t further one-second samples.
            moment = fsum((3599-a['t'])*(a['service']-b['service'])
                          for a, b in zip(self.base['trace'], alt['trace'], strict=True))
            self.assertTrue(all(a['entry'] == b['entry'] for a, b in zip(self.base['trace'], alt['trace'], strict=True)))
            plaza = next(r for r in case['rows'] if r['key'] == '4E')
            self.assertAlmostEqual(plaza['hour']['gate'], moment, places=7)

        spec = self.out['window']
        times = [b for a, b in zip(self.base['trace'], self.runs['continuous']['trace'], strict=True)
                 if a['phase'] == '?' and b['phase'] == 'G']
        self.assertEqual([r['t'] for r in times], list(range(1630, 1656)))
        clock = ''.join(colors[1]*length for length, colors in load(SIGNALS)['sites'][3]['replay'])
        self.assertEqual(clock[1630:1774], 'G'*13+'Y'*5+'R'*122+'?'*3+'G')
        steps = sum(k == '3E' for k, *_ in self.mesh)
        self.assertEqual(steps, 11)
        p, _, right = self.model['geometry'][4]['approaches']['E']['turnCounts']
        thru, left, turn = self.model['geometry'][3]['approaches']['E']['turnCounts']
        late = [x for x in times if x['t']+steps >= clock.index('Y', 1630)]
        self.assertEqual(len(late), 24)
        self.assertTrue(all(abs(r['request']-r['phase2']) < 1e-8 for r in late))
        ratio = p/(p+right)*(thru+turn)/(thru+left+turn)
        self.assertAlmostEqual(spec['minToPhase2'], fsum(x['phase2'] for x in late)*ratio)
        for end, field in [(1770, 'minTimeBeforeUnknown'), (1773, 'minTimeInModel')]:
            self.assertAlmostEqual(spec[field], fsum(x['phase2']*(end-x['t']) for x in late)*ratio)
