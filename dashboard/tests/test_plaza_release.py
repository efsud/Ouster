"""Check release envelopes against direct assignments, without field data."""
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from sr436_plaza_release import (REPORT, SOURCE, build, contrast, read, selection,
                                 starts, window)


def series(counts):
    return [dict(completed=x, trips=x, exit=x) for x in counts]


class ReleaseBounds(unittest.TestCase):
    def test_observed_onset_not_assumed_after_a_gap(self):
        clock = 'G'*31+'R?'+('G'*36)+'R'+('G'*29)+'Y'+'G'*30
        self.assertEqual([e['reason'] for e in starts(clock)],
                         ['Unseen onset', 'Unseen onset', 'Short or interrupted green', None])
        self.assertEqual(list(starts('R'+'G'*12+'?'+'G'*40))[1]['reason'], 'Unseen onset')
        with self.assertRaises(ValueError):
            list(starts('GR-'))

    def test_aligned_window(self):
        r = window(series([3, 1, 0, 0, 0, 1]), 'completed', 0)
        self.assertEqual(r['mass'], [5, 5])
        self.assertEqual(r['share'], [.8, .8])
        self.assertEqual(r['mean'], [6, 11])

    def test_float_mass_and_unobserved_exits(self):
        rows = series([6., 1., 1., 2., 0., 1., 1.])
        r = window(rows, 'trips', 3, 5.)
        self.assertEqual(r['mass'], [9., 11.])
        self.assertEqual(r['early'], [5., 7.])
        self.assertAlmostEqual(r['share'][0], .5)
        rows[0]['exit'] += 3
        wider = window(rows, 'trips', 3, 5.)
        self.assertEqual(wider['early'][0], 2.)
        self.assertLess(wider['share'][0], r['share'][0])
        with self.assertRaises(ValueError):
            window(rows, 'trips', 3, 15.)

    def test_shares_and_means_cover_all_possible_event_times(self):
        # For each alignment try every possible integer time of one event
        # per occupied bucket. Also verify the tighter first-service envelope.
        counts = [1, 1, 1, 0, 1, 0, 1]
        samples = series(counts)
        buckets = [range(i*5, i*5+5) for i, n in enumerate(counts) if n]
        for g in range(5):
            generic = window(samples, 'completed', g)
            exact = {}
            fractions = []
            for events in product(*buckets):
                times = [t-g for t in events if g <= t < g+30]
                n = len(times)
                first = sum(t < 5 for t in times)
                if first not in exact:
                    exact[first] = window(samples, 'trips', g, first)
                frac = sum(t < 10 for t in times)/n
                fractions.append(frac)
                for item in [generic, exact[first]]:
                    for key, value in [('mean', sum(times)/n), ('share', frac), ('mass', n)]:
                        self.assertLessEqual(item[key][0], value)
                        self.assertGreaterEqual(item[key][1], value)
            self.assertEqual(generic['share'], [min(fractions), max(fractions)])

    def test_insufficient_guaranteed_support(self):
        r = window(series([12, 0, 0, 0, 0, 0, 9]), 'trips', 2)
        self.assertIsNone(r['share'])
        self.assertIsNone(contrast(r, r))
        with self.assertRaises(ValueError):
            window(series([0]*6), 'trips', -1)
        with self.assertRaises(ValueError):
            window(series([1, 0, 0, -1, 0, 0]), 'trips', 0)

    def test_incomplete_coverage_can_reverse_order(self):
        observed = window(series([1, 1, 2, 2, 2, 2]), 'completed', 0)
        modeled = window(series([2, 2, 1, 1, 1, 1]), 'trips', 0)
        self.assertGreater(contrast(observed, modeled)['share'][0], 0)
        s = selection(observed, modeled, other=1, incomplete=6)
        self.assertTrue(s['throughSeparated'])
        self.assertFalse(s['allSeparated'])
        self.assertEqual(s['minimumEarlyAdditions'], 6)
        self.assertTrue(selection(observed, modeled, 1, 5)['allSeparated'])

    @unittest.skipUnless(SOURCE.exists() and REPORT.exists(), 'Local November aggregates unavailable')
    def test_archived_windows_and_strata(self):
        result = build()
        saved = read(REPORT)
        self.assertEqual(result, {k: v for k, v in saved.items() if k != 'source'})
        for r in result['rows']:
            self.assertGreaterEqual(r['length'], 30)
            self.assertEqual(r['difference'], r['clock'][1])
            if r['full']:
                self.assertTrue(r['bracketed'])
        groups = result['groups']
        self.assertEqual(groups['complete']['paired'],
                         groups['queue']['paired']+groups['noQueue']['paired'])
        self.assertTrue(all(x['reason'] for x in result['excluded']))


if __name__ == '__main__':
    unittest.main()
