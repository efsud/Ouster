"""Check the nested-time inequalities with known trajectories and fixed archives."""
from math import fsum
from random import Random
import unittest
from unittest.mock import patch

from scripts import sr436_hattaway_bounds as hb


def duration(times, metres):
    delay = [x-metres/hb.SPEED for x in times]
    return dict(n=len(times), seconds=fsum(delay), capped=fsum(min(x, 10) for x in delay),
                excess=fsum(max(0, x-10) for x in delay), tail=sum(x > 10 for x in delay))


def group(long, more, length):
    return dict(long=duration(long, length), added=duration(more, length))


def fixture():
    x = dict(all=group([8], [9], 40), through=group([8], [9], 40),
             turn=group([], [], 40), unknown=group([], [], 40))
    y = dict(all=group([3], [5, 7], 20), through=group([3], [5], 20),
             turn=group([], [7], 20), unknown=group([], [], 20))
    return dict(stop=4, **duration([10], 60)), x, y


class HattawayBounds(unittest.TestCase):
    def test_nested_fragments_never_counted_twice(self):
        full, x, y = fixture()
        d = hb.bounds(8-hb.SPEED**-1*60, full, x, y)
        self.assertAlmostEqual(d['prefix40']['required'], -3)
        self.assertAlmostEqual(d['prefix40']['seen'], 2)
        self.assertAlmostEqual(d['prefix20']['required'], 1)
        self.assertAlmostEqual(d['prefix20']['seen'], 7)
        # Positive mean required at the shorter cut. The measured 40 m
        # portion still precludes this target for the nested 20 m sample.
        for k, n, sec, gap, excluded in [('last40', 2, 19, 20, True), ('last20', 3, 26, 60, True),
                                         ('downstream', 4, 26, 120, False)]:
            b = d[k]
            self.assertEqual(b['n'], n)
            self.assertEqual(b['missingMetres'], gap)
            self.assertAlmostEqual(b['elapsedFloor'], sec)
            self.assertEqual(b['below'], excluded)
            self.assertAlmostEqual(b['budget'], n*8-sec)
        self.assertAlmostEqual(d['downstream']['minimumSpeed'], 20)
        self.assertTrue(d['downstream']['referenceBelow'])

    def test_exact_tie_and_zero_added(self):
        full = dict(stop=1, **duration([3], 60))
        x = {k: group([2] if k in ('through', 'all') else [], [], 40) for k in ('all', *hb.MOVES)}
        y = {k: group([1] if k in ('through', 'all') else [], [], 20) for k in ('all', *hb.MOVES)}
        d = hb.bounds(3-60/hb.SPEED, full, x, y)
        self.assertIsNone(d['prefix40']['required'])
        self.assertFalse(d['last20']['below'])
        self.assertIsNone(d['downstream']['minimumSpeed'])
        self.assertLess(d['last40']['floor'], 0)

    def test_both_tail_cuts_can_strengthen_the_bound(self):
        # The first setup puts a long wait in the first 20 m of X.
        # The second has a long wait on a different, Y-only trajectory.
        for x, y in [([45], [1, 8, 9]), ([9, 8], [1, 1, 45])]:
            plain, tighter = hb.nested(duration(x, 40), duration(y, 20))
            self.assertGreater(tighter, plain)
            self.assertLessEqual(tighter, sum(x)+sum(y[len(x):])+1e-8)

    def test_known_elapsed_times_bound_the_oracle_for_2000_nested_sets(self):
        rng = Random(14285)
        for _ in range(2000):
            n = rng.randrange(25)
            y = [rng.random()**3*150 for _ in range(n)]
            x = [v+rng.random()**3*90 for v in y[:rng.randrange(n+1)]]
            a, b = hb.nested(duration(x, 40), duration(y, 20))
            self.assertAlmostEqual(a, max(sum(x), sum(y)))
            self.assertLessEqual(a, b+1e-8)
            self.assertLessEqual(b, fsum(x)+fsum(y[len(x):])+1e-8)

    def test_refuse_inverted_or_unsupported_inputs(self):
        with self.assertRaises(ValueError):
            hb.nested(duration([3], 40), duration([], 20))
        with self.assertRaises(ValueError):
            hb.nested(duration([3], 40), duration([4], 20))
        with self.assertRaises(ValueError):
            hb.nested(dict(duration([3], 40), tail=1), duration([1], 20))
        with self.assertRaises(ValueError):
            hb.sample(float('nan'), 3, 5, 20)
        with self.assertRaises(ValueError):
            hb.sample(2, 0, 0, 0)
        with self.assertRaises(ValueError):
            hb.paths('other')
        with patch.object(hb, 'verify', side_effect=ValueError('lock changed')) as verify:
            with patch.object(hb, 'report') as evaluate:
                with self.assertRaises(ValueError):
                    hb.run('dec')
                verify.assert_called_once_with('nov')
                evaluate.assert_not_called()


class ArchivedChecks(unittest.TestCase):
    def check(self, day):
        if not hb.path(day).exists():
            self.skipTest('Local diagnostic unavailable')
        saved = hb.verify(day)
        self.assertIs(saved['scored'], False)
        raw, groups, moves = map(hb.read, hb.paths(day))
        hour = hb.read(hb.WEB)['periods'][day]
        targets = [e for e in hour['rows'] if e['i'] == 1 and e['direction'] == 'westbound']
        self.assertEqual(len(saved['rows']), 12)
        self.assertEqual(saved['speed'], 17.8816)
        for j, (r, target) in enumerate(zip(saved['rows'], targets, strict=True)):
            g = raw['gates']
            self.assertEqual(r['bin'], j+1)
            self.assertEqual(r['start'], raw['start']+300*j)
            self.assertEqual(r['model'], target['timed']['delay'])
            self.assertEqual(target['reasons']['delay'], r['reasons'])
            self.assertIn('weak two-gate visibility', r['reasons'])
            n, stop = g['70'][j]['n'], g['70'][j]['stop']
            self.assertLess(2*n, stop)
            observed = g['70'][j]['seconds']
            speed = saved['speed']
            for key, length in [('30', 20), ('50', 40)]:
                pair = groups['gates'][key]['bins'][j]
                prefix = r['prefix'+str(length)]
                added = g[key][j]['n']-n
                self.assertEqual(added, prefix['added'])
                missing = (60-length)/speed
                self.assertAlmostEqual(prefix['seen'], missing+observed/n-pair['long']['mean'])
                combined = (observed+pair['added']['seconds']+
                            added*(prefix['required']-missing))/(n+added)
                self.assertAlmostEqual(combined, target['timed']['delay'])
            low = r['last40']
            self.assertAlmostEqual(low['budget'], r['prefix40']['required']*r['prefix40']['added'])
            self.assertLessEqual(r['overlapFloor'], r['movementFloor']+1e-8)
            self.assertLessEqual(r['movementFloor'], r['last20']['floor']+1e-8)
            self.assertEqual(r['last20']['elapsedFloor'], r['downstream']['elapsedFloor'])
            self.assertEqual(r['downstream']['n'], stop)
            # Rebuild the union as measured 20 m time plus a lower bound
            # on the unseen difference for the overlapping membership.
            extra = 0.
            for m in ('through', 'turn', 'unknown'):
                x, y = [moves['gates'][k]['bins'][j][m]['added'] for k in ('50', '30')]
                difference = x['seconds']-y['seconds']+(40*x['n']-20*y['n'])/speed
                saved_upper = x['excess']+20/speed*x['tail']-y['excess']
                saved_lower = difference-x['excess']+y['excess']-20/speed*y['tail']
                extra += max(0., difference, saved_upper, saved_lower)
            measured = observed+60*n/speed
            short = groups['gates']['30']['bins'][j]['added']
            self.assertAlmostEqual(r['last20']['elapsedFloor'], measured+short['seconds']+20*short['n']/speed+extra)
            for key in hb.SAMPLES:
                b = r[key]
                self.assertEqual(b['below'], b['margin'] < -1e-8)
                self.assertAlmostEqual(b['referenceFloor'], b['floor']+b['missingMetres']/(speed*b['n']))
                self.assertEqual(b['referenceBelow'], r['model'] < b['referenceFloor']-1e-8)
                if b['minimumSpeed'] is not None:
                    self.assertAlmostEqual(b['missingMetres']/b['minimumSpeed']+b['elapsedFloor'],
                                           b['n']*(r['model']+60/speed))

    def test_development(self):
        self.check('nov')

    def test_prior_review(self):
        self.check('dec')
