"""Independent checks on the conditional clocks. Use saved results only."""
import hashlib
from statistics import fmean
import unittest

from dashboard.tests.test_discharge_study import (
    BASE, DASH, FOLDER, LOCAL, ROOT, arm, calculate, included, load, sha)

PLAN, MID, RESULT = [FOLDER / f'nov-plaza-clock-{suffix}.json' for suffix in ('plan', 'half', 'results')]
SIGNALS = ROOT / 'data/mgctm/phase-study-20261214/nov-signals.json'
LABELS = ('west', 'east', 'delay', 'plaza')


@unittest.skipUnless(all(p.is_file() for p in (PLAN, MID, RESULT, SIGNALS, DASH, BASE, LOCAL)),
                     'Private Plaza clock results unavailable')
class ClockStudy(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = load(RESULT)
        cls.plan = load(PLAN)
        cls.mid = load(MID)
        cls.base = load(BASE)['run']
        cls.archive = load(DASH)['periods']['nov']
        cls.local = load(LOCAL)['periods']['nov']
        cls.clocks = [[s for n, s in site['replay'] for _ in range(n)] for site in load(SIGNALS)['sites']]

    def test_chronological_lock(self):
        self.assertEqual(self.out['planHash'], sha(PLAN))
        self.assertEqual(self.out['halfHash'], sha(MID))
        self.assertEqual(self.mid['planHash'], sha(PLAN))
        self.assertEqual(self.mid['early'], [case['early'] for case in self.out['trials']])
        self.assertEqual(self.out['retained'], 'timed')
        self.assertTrue(self.out['conditional'])
        for p, h in self.plan['source'].items():
            self.assertEqual(sha(ROOT/p), h)
        self.assertEqual([c['mode'] for c in self.out['trials']], ['yellow', 'continuous'])

    def test_clocks_and_physical_balance(self):
        for spec, trial in zip(self.plan['list'], self.out['trials'], strict=True):
            run = trial['run']
            clock = [list(x) for x in self.clocks]
            n = 0
            for edit in spec['changes']:
                t, i = edit['t'], edit['phase']-1
                self.assertIn(i, (1, 5))
                self.assertEqual(clock[4][t][i], '?')
                self.assertEqual(edit['bin'], 1+t//300)
                colors = list(clock[4][t])
                colors[i] = edit['assumption']
                clock[4][t] = ''.join(colors)
                n += 1
            self.assertEqual(n, 10 if trial['mode'] == 'yellow' else 94)
            states = ''.join(''.join(seconds) for seconds in zip(*clock, strict=True))
            digest = hashlib.sha256(states.encode()).hexdigest()
            a = run['audit']
            self.assertEqual(digest, spec['clock'])
            self.assertEqual(digest, a['phaseHash'])
            self.assertEqual(a['periods'], 0)
            self.assertLessEqual(a['maxError'], 1e-6)
            self.assertLessEqual(a['maxUtilization'], 1+1e-7)
            self.assertAlmostEqual(a['initial']+a['entered'], a['exited']+a['final'], places=6)
            self.assertAlmostEqual(a['entered'], self.base['audit']['entered'])
            self.assertAlmostEqual(a['initial'], self.base['audit']['initial'])
            self.assertAlmostEqual(sum(a['originFinal'].values()), a['originBacklog'])
            for x in run['trace']:
                color = clock[4][x['t']]
                self.assertEqual(color[1], x['phase'])
                for i in (2, 5):
                    if color[i-1] != 'G':
                        self.assertEqual(x[f'phase{i}'], 0)
            self.assertEqual(len(run['density']), 12)
            for band in run['density']:
                self.assertEqual(len(band), 217)
                self.assertTrue(all(-1e-7 <= x <= 145+1e-7 for x in band))

    def test_yellow_only_cannot_change_traffic(self):
        control = self.out['trials'][0]['run']
        self.assertEqual(control['density'], self.base['density'])
        for k, bins in control['bins'].items():
            for x, y in zip(bins, self.base['bins'][k], strict=True):
                for field, v in y.items():
                    if field != 'known':
                        self.assertEqual(v, x[field])
        for x, y in zip(control['trace'], self.base['trace'], strict=True):
            for field, v in x.items():
                if field not in ('onset', 'phase'):
                    self.assertEqual(v, y[field])

    def test_every_score_on_identical_intervals(self):
        local = {(arm(r), r['bin']): r for r in self.local['rows']}
        for case, sets in zip(self.out['trials'], self.out['stages'], strict=True):
            for cut, keep in [('early', range(1, 7)), ('later', range(7, 13)), ('hour', range(1, 13))]:
                rows = [r for r in self.archive['rows'] if r['bin'] in keep]
                scored = sets[cut]['scored']
                self.assertTrue(sets[cut]['same'])
                passed = True
                for label in LABELS:
                    computed = calculate(rows, case['run']['bins'], label)
                    self.assertEqual(set(computed['mask']), set(scored[label]['mask']))
                    self.assertEqual((scored[label]['lost'], scored[label]['gained']), (0, 0))
                    for k in ('n', 'before', 'after', 'change', 'signedBefore', 'signedAfter'):
                        self.assertAlmostEqual(computed[k], scored[label][k], places=10)
                    passed &= computed['change'] < -1e-8 if label == 'plaza' else computed['change'] <= 1e-8
                    field = 'count' if label in ('west', 'east') else 'delay'
                    errors = []
                    for r in rows:
                        if f"{arm(r)}/{r['bin']}" not in computed['mask']:
                            continue
                        self.assertTrue(included(r, field))
                        correction = local[arm(r), r['bin']]['timed'][field]
                        errors.append(abs(correction-r['ref'][field]))
                    self.assertAlmostEqual(fmean(errors), self.out['estimate'][cut][label]['after'])
                self.assertEqual(passed, scored['pass'])
        diagnostic = self.out['stages'][1]
        self.assertTrue(diagnostic['early']['scored']['pass'])
        self.assertTrue(diagnostic['hour']['scored']['pass'])
        self.assertEqual(diagnostic['later']['scored']['fails'], ['west error rose', 'Plaza delay did not fall'])
