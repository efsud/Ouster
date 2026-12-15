"""Independent closure, feasible exit times and synthetic censoring checks."""
from itertools import product
from math import fsum
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
import sr436_plaza_recovery as rec
import sr436_plaza_recovery_report as view

try:
    from scipy.optimize import linprog
except ImportError:
    linprog = None


class RecoveryTests(unittest.TestCase):
    def test_bucket_uncertainty_including_edges(self):
        counts = [1, 2, 1]
        choices = list(product(range(5), range(5, 10), range(5, 10), range(10, 15)))
        for a in range(15):
            for b in range(a+1, 16):
                n = [sum(a <= t < b for t in option) for option in choices]
                self.assertEqual(rec.bucket_bounds(counts, a, b), [min(n), max(n)])
        self.assertIsNone(rec.bucket_bounds(counts, -1, 5))
        self.assertIsNone(rec.bucket_bounds(counts, 5, 16))
        self.assertEqual(rec.bucket_bounds(counts, 5, 10.3), [2, 3])
        self.assertEqual(list(rec.spells('??G?RR?')), [(0, 2), (3, 4), (6, 7)])

    def test_marginals_are_insufficient_when_later_completions_are_possible(self):
        totals = dict(n=3, seconds=4, over10=0, crossesBin=0, slow=0)
        obs = {'byState': {'unknown': totals}}
        counts = [0, 3, 2, 0, 0, 0]
        self.assertEqual(rec.within_gap(obs, counts, 5, 10, 0)['both'], [1, 3])
        counts[2] = 0
        self.assertEqual(rec.within_gap(obs, counts, 5, 10, 0)['both'], [3, 3])
        totals.update(crossesBin=1, over10=1)
        self.assertEqual(rec.within_gap(obs, counts, 5, 10, 0)['both'], [1, 3])

    def test_fractional_extremes(self):
        slots = [(1, .5), (2, 1.), (4, 1.5)]
        for m in range(1, 7):
            costs = [sum(x*t for x, (t, _) in zip(choice, slots))/m
                     for choice in product(range(2), range(3), range(4)) if sum(choice) == m]
            self.assertEqual(rec.extreme(slots, m/2), min(costs))
            self.assertEqual(rec.extreme(slots, m/2, True), max(costs))
        with self.assertRaises(ValueError):
            rec.extreme(slots, 4)

    def test_earlier_carry_and_separate_turn_service(self):
        trace = [dict(entry=0, trips=0, phase2=0) for _ in range(30)]
        trace[5]['entry'] = 1
        trace[7]['entry'] = 1
        trace[12]['trips'] = .25
        trace[18].update(phase2=2, trips=2)
        # The first quarter vehicle is old stock. Two new arrivals leave
        # 13 and 11 seconds after entry (both eight seconds after recovery).
        done = dict(trips=2.25, delaySeconds=24+.25*12-2.25*rec.FREE)
        result = rec.cohort(trace, 5, 10, 30, .25, done)
        self.assertLessEqual(result['afterReturn'][0], 8)
        self.assertGreaterEqual(result['afterReturn'][1], 8)
        self.assertAlmostEqual(result['minimumShareAtOrAfterPhase2'], .875)
        self.assertIsNone(rec.cohort(trace, 5, 10, 30, 2.25, done))
        with self.assertRaises(ValueError):
            rec.cohort(trace, 5, 10, 30, 0, done)
        trace[8]['trips'] = .5
        with self.assertRaises(ValueError):
            rec.cohort(trace, 5, 10, 30, .25, done)

    def test_first_entry_gets_no_elapsed_time_on_its_own_step(self):
        rows = [dict(t=i, phase='G', trips=0, entry=0, phase2=0, phase5=0, service=0,
                     delaySeconds=0) for i in range(6)]
        rows[0]['entry'] = 1
        rows[4].update(trips=.75, phase2=.75, service=.75, delaySeconds=.75*(4-rec.FREE))
        result = rec.ledger(rows)
        self.assertAlmostEqual(result['elapsedRemaining'], 1.25)
        self.assertEqual(result['remaining'], .25)
        rows[0].update(trips=1, phase2=1, service=1)
        with self.assertRaises(ValueError):
            rec.ledger(rows)


@unittest.skipUnless(all(p.is_file() for p in (rec.SELECTION, rec.ARCHIVE, rec.LOCAL, rec.CONTROL,
                                               rec.SIGNALS, rec.FIVE, rec.OBS)), 'Private archive unavailable')
class NovemberRecovery(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.study = rec.build()
        cls.trace = rec.read(rec.CONTROL)['run']['trace']
        cls.obs = rec.read(rec.OBS)

    def test_inputs_and_independent_integral(self):
        if rec.OUTPUT.exists():
            saved = rec.read(rec.OUTPUT)
            for k, v in saved.pop('source').items():
                self.assertEqual(rec.digest(rec.ROOT/k), v)
            self.assertEqual(saved, self.study)
        flows = [x['entry']-x['trips'] for x in self.trace]
        ledger = self.study['ledger']
        self.assertAlmostEqual(ledger['remaining'], fsum(flows))
        self.assertAlmostEqual(ledger['integral'], fsum((3599-i)*v for i, v in enumerate(flows)))
        recorded = rec.read(rec.ARCHIVE)['periods']['nov']['rows']
        elapsed = fsum(x['timed']['delaySeconds']+x['timed']['trips']*60/17.8816
                       for x in recorded if x['i'] == 4 and x['direction'] == 'westbound')
        self.assertAlmostEqual(ledger['completedTime'], elapsed)
        self.assertAlmostEqual(ledger['integral']-elapsed, ledger['elapsedRemaining'])

    @unittest.skipUnless(rec.OUTPUT.is_file() and view.PUBLIC.is_file(), 'No local panel')
    def test_map_has_only_checked_aggregates(self):
        report = view.package()
        self.assertEqual(report, rec.read(view.PUBLIC))
        self.assertNotIn('ledger', report)
        self.assertNotIn('source', report)
        self.assertEqual(report['start'], self.study['start'])
        for record, plotted in zip(self.study['gaps'], report['gaps'], strict=True):
            self.assertEqual(plotted['ctmCompletions'], 0)
            self.assertEqual(record, {k: v for k, v in plotted.items() if k != 'ctmCompletions'})

    def test_all_gaps_and_hour_edges(self):
        gaps = self.study['gaps']
        actual = {r['t'] for r in self.trace if r['phase'] == '?'}
        self.assertEqual(len(actual), 71)
        self.assertEqual(actual, {i for r in gaps for i in range(r['a'], r['b'])})
        self.assertEqual([r['measuredDuring'] for r in gaps],
                         [[2, 4], [4, 6], [13, 13], [0, 0], [1, 1], [1, 1]])
        self.assertEqual([r['bin'] for r in gaps if r['scored']], [6, 7])
        self.assertIsNone(gaps[0]['exitBounds'][0])
        self.assertIsNone(gaps[-1]['exitBounds'][-1])
        self.assertIsNone(gaps[-1]['firstService'])
        for item in gaps:
            self.assertTrue(all(x['phase2'] == x['phase5'] == x['service'] == 0
                                for x in self.trace[item['a']:item['b']]))

    def test_gap_observations_without_resolving_the_phase(self):
        item = self.study['gaps'][2]
        self.assertEqual((item['a'], item['b']), (1630, 1661))
        self.assertEqual(item['through'], 13)
        self.assertEqual([x['both'] for x in item['linkage']], [[12, 12], [13, 13], [13, 13]])
        self.assertEqual(sum(self.obs['completions'][1660//5:1680//5]), 0)
        self.assertTrue(all(x['phase'] == 'R' for x in self.trace[1661:1731]))
        self.assertEqual((item['firstPhase5'], item['firstPhase2']), (1695, 1731))
        self.assertLess(item['cohort']['carry'], 1e-12)
        self.assertAlmostEqual(item['cohort']['delay'], 94.27514604)
        self.assertGreater(item['cohort']['minimumShareAtOrAfterPhase2'], .9888)

    @unittest.skipUnless(linprog, 'SciPy unavailable')
    def test_plaza_six_independent_time_and_capacity_bounds(self):
        # Independently assign fractional entries and exits. The observed
        # model-time moment limits which simultaneous assignments are feasible.
        gap = self.study['gaps'][2]
        cohort = gap['cohort']
        self.assertLess(cohort['carry'], 1e-12)
        entries = self.trace[1630:1661]
        exits = self.trace[1661:1800]
        bounds = [(0, r['entry']) for r in entries]+[(0, r['trips']) for r in exits]
        pre = [1661-r['t'] for r in entries]+[0]*len(exits)
        post = [0]*len(entries)+[r['t']-1661 for r in exits]
        A = [[1]*len(entries)+[0]*len(exits), [0]*len(entries)+[1]*len(exits)]
        m = cohort['completed']
        b = [m, m]

        def solve(weights, sign=1):
            opt = linprog([sign*y for y in weights], A_eq=A, b_eq=b, bounds=bounds, method='highs')
            self.assertTrue(opt.success, opt.message)
            return opt.fun*sign/m

        self.assertAlmostEqual(solve(post), cohort['firstAvailableMean'], places=6)
        first = [0]*len(entries)+[int(r['t'] < 1731) for r in exits]
        self.assertAlmostEqual(1-solve(first, -1), cohort['minimumShareAtOrAfterPhase2'], places=6)
        A.append([v+w for v, w in zip(pre, post)])
        b.append(gap['unknownDelaySeconds']+60/17.8816*m)
        for w, name in ((pre, 'untilReturn'), (post, 'afterReturn')):
            low, high = cohort[name]
            self.assertGreaterEqual(solve(w), low-1e-6)
            self.assertLessEqual(solve(w, -1), high+1e-6)
            self.assertLess(high-low, .001)
