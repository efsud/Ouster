"""Audit the sealed November comparison independently of the JS experiment."""
from math import fsum
from statistics import fmean
import unittest

from dashboard.tests.test_discharge_study import DASH, ROOT, TOL, arm, calculate, included, load, sha
from dashboard.tests.test_plaza_vehicle_time import GEOMETRY, cells

RUN = ROOT / 'data/mgctm/ctm-delay-20261215'
PLAN, EARLY, FINAL = (RUN/f'shared-{stage}.json' for stage in ('freeze', 'early', 'later'))


@unittest.skipUnless(all(p.is_file() for p in (DASH, GEOMETRY, PLAN, EARLY, FINAL)),
                     'Private November shared-turn replay unavailable')
class SharedTurnAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = load(DASH)['periods']['nov']
        cls.plan, cls.early, cls.report = map(load, (PLAN, EARLY, FINAL))
        cls.mesh = list(cells(load(GEOMETRY)))
        cls.base = cls.report['before']
        cls.trial = cls.report['after']

    def test_frozen_sources_and_prefix(self):
        self.assertEqual(self.early['planHash'], sha(PLAN))
        self.assertEqual(self.report['planHash'], sha(PLAN))
        self.assertEqual(self.report['earlyHash'], sha(EARLY))
        self.assertEqual(self.early['result'], self.report['early'])
        for file, digest in self.plan['source'].items():
            self.assertEqual(sha(ROOT/file), digest, file)
        self.assertEqual(self.plan['tolerance'], TOL)
        self.assertEqual(self.plan['start'], self.p['start'])
        self.assertEqual(self.report['start'], self.p['start'])
        self.assertEqual(self.base['audit']['phaseHash'], self.trial['audit']['phaseHash'])
        self.assertEqual(self.base['audit']['originInitial'], self.trial['audit']['originInitial'])

    def test_same_original_eligibility_and_mae(self):
        passed = []
        for label, lo, hi in [('early', 1, 6), ('later', 7, 12), ('full', 1, 12)]:
            metrics = self.report[label]['metrics']
            rows = [r for r in self.p['rows'] if lo <= r['bin'] <= hi]
            self.assertEqual(len(rows), 14*(hi-lo+1))
            for r in rows:
                self.assertEqual(r['start'], self.p['start']+300*(r['bin']-1))
                before = self.base['bins'][arm(r)][r['bin']-1]
                for k in ('count', 'delay'):
                    self.assertEqual(included(r, k), not r['reasons'][k])
                    if r['timed'][k] is None:
                        self.assertIsNone(before[k])
                    else:
                        self.assertAlmostEqual(r['timed'][k], before[k], places=7)
            for name, predicate in (
                    ('west', lambda r: True), ('east', lambda r: True), ('delay', lambda r: True),
                    ('eastDelay', lambda r: arm(r)[1] == 'W'), ('westDelay', lambda r: arm(r)[1] == 'E'),
                    ('plaza', lambda r: arm(r) == '4E'), ('renaissance', lambda r: arm(r) == '2E')):
                target = name if name in ('west', 'east') else 'delay'
                check = calculate([r for r in rows if predicate(r)], self.trial['bins'], target)
                for key, value in check.items():
                    if key == 'mask':
                        self.assertEqual(metrics[name][key], value)
                    else:
                        self.assertAlmostEqual(metrics[name][key], value, places=9)
                self.assertEqual(metrics[name]['gained'] + metrics[name]['lost'], 0)
            passed.append(metrics['delay']['change'] < -TOL and
                          max(metrics[k]['change'] for k in ('west', 'east')) <= TOL)
            self.assertEqual(passed[-1], metrics['pass'])
        self.assertEqual(self.report['qualifies'], all(passed))
        self.assertEqual(passed, [True, False, False])
        self.assertEqual(self.report['retained'], 'timed')

    def test_movement_sums_and_vehicle_time(self):
        self.assertEqual(len(self.mesh), 217)
        for run in [self.base, self.trial]:
            a = run['audit']
            self.assertEqual(a['seconds'], 3600)
            self.assertLess(abs(a['initial']+a['entered']-a['exited']-a['final']), 1e-6)
            self.assertLess(max(a['maxMass'], a['maxTags']), 1e-6)
            self.assertLess(a['maxAge'], 1e-5)
            self.assertLessEqual(a['maxStock'], 1+1e-7)
            self.assertEqual(len(run['bins']), 27)
            self.assertNotIn('2S', run['bins'])
            self.assertEqual(set(run['bins']), {item[0] for item in self.mesh})
            for key, bins in run['bins'].items():
                self.assertEqual(len(bins), 12)
                for j, b in enumerate(bins):
                    original = self.base['bins'][key][j]
                    for field in ('green', 'known'):
                        self.assertEqual(b[field], original[field])
                    self.assertLessEqual(b['activeSeconds'], b['green'])
                    self.assertTrue(0 <= b['queueMean'] <= b['queueMax'] <= 60+1e-7)
                    self.assertEqual(len(b['moves']), 3)
                    for total, field in [('service', 'served'), ('count', 'entered'),
                                         ('trips', 'trips'), ('delaySeconds', 'delaySeconds'),
                                         ('backlog', 'backlog'), ('outsideS', 'outsideS')]:
                        self.assertAlmostEqual(b[total], fsum(m[field] for m in b['moves']), places=6)
                    for m, ref in zip(b['moves'], original['moves'], strict=True):
                        self.assertEqual(m['arrivals'], ref['arrivals'])
                        self.assertAlmostEqual(m['served']+m['heldBySupply'], m['offered'], places=7)
                    # Mean veh/km/lane times lane-metres, integrated over 300 s.
                    expected = fsum(run['density'][j][i]*size*.3
                                    for i, (k, _, size, _) in enumerate(self.mesh) if k == key)
                    self.assertAlmostEqual(b['vehicleSeconds'], expected, places=6)
                    if run is self.base:
                        self.assertEqual(b['extraOffered'], 0)
                        self.assertEqual(b['activeSeconds'], 0)
            self.assertAlmostEqual(a['originBacklog'], fsum(v[-1]['backlog'] for v in run['bins'].values()),
                                   places=7)

    def test_side_and_arterial_burdens(self):
        for period in ['early', 'later', 'full']:
            d = self.report[period]
            lo, hi = d['lo']-1, d['hi']
            for index, run in enumerate((self.base, self.trial)):
                for group, letters, size in [('side', 'NS', 13), ('main', 'EW', 14)]:
                    exp = d[group][index]
                    by_arm = {k:v for k, v in run['bins'].items() if k[1] in letters}
                    self.assertEqual(len(by_arm), size)
                    rows = [b for v in by_arm.values() for b in v[lo:hi]]
                    exp_start = fsum(v[lo-1]['backlog'] if lo else run['audit']['originInitial'][k]
                                     for k, v in by_arm.items())
                    self.assertAlmostEqual(exp['initialBacklog'], exp_start)
                    self.assertAlmostEqual(exp['finalBacklog'], fsum(v[hi-1]['backlog'] for v in by_arm.values()))
                    self.assertAlmostEqual(exp['boundaryWait'], fsum(b['outsideS'] for b in rows))
                    self.assertAlmostEqual(exp['meanThroughQueue'], fmean(b['queueMean'] for b in rows))
                    self.assertAlmostEqual(exp['delayPerCompletion'],
                                           fsum(b['delaySeconds'] for b in rows)/fsum(b['trips'] for b in rows))
                    self.assertEqual(exp['activeSeconds'], sum(b['activeSeconds'] for b in rows))
                    for move in range(3):
                        for field in ['served', 'heldBySupply', 'arrivals', 'unknownStockS']:
                            self.assertAlmostEqual(exp[field][move], fsum(b['moves'][move][field] for b in rows))
