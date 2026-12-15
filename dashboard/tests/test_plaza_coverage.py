"""Independent certificates for unscaled November Plaza timing bounds."""
from itertools import accumulate
from math import fsum
from random import Random
import unittest

from scripts import sr436_plaza_coverage as pc

try:
    from scipy.optimize import linprog
    from scipy.sparse import coo_matrix
except ImportError:
    linprog = None


def slow_bound(values, bounds, rate, slack, width):
    """Try every final group at every endpoint, without running maxima."""
    lo, hi = bounds
    best = [0.]
    for j in range(1, len(values)+1):
        b = min(len(lo)-1, j*width+slack)
        score = best[-1]
        for i in range(j):
            a = max(0, i*width-slack)
            limit = min(hi[b]-lo[a], (b-a)*rate)
            score = max(score, best[i]+sum(values[i:j])-limit)
        best.append(score)
    return best[-1]


def linear_bound(counts, bounds, rate, slack, width):
    """An LP on cumulative simulated flow X, covered flow Z and retained
    observations P. Each retained event must have arrived before it can
    be used, and must be used by its deadline.
    """
    n, m = len(bounds[0])-1, len(counts)
    z, p = n+1, 2*(n+1)
    size = p+m+1
    indices, columns, values, rhs = [], [], [], []

    def add(row, value=0.):
        for index, coefficient in row.items():
            indices.append(len(rhs))
            columns.append(index)
            values.append(coefficient)
        rhs.append(value)

    for t in range(1, n+1):
        add({t: 1, t-1: -1}, rate)
        add({t: -1, t-1: 1})
        add({z+t: 1, z+t-1: -1, t: -1, t-1: 1})
        add({z+t: -1, z+t-1: 1})
        opened = min(m, (t+slack+width-1)//width)
        expired = max(0, (t-slack)//width)
        add({z+t: 1, p+opened: -1})
        add({z+t: -1, p+expired: 1})
    for j, v in enumerate(counts):
        add({p+j+1: 1, p+j: -1}, v)
        add({p+j+1: -1, p+j: 1})
    add({p+m: 1, z+n: -1})
    caps = [(max(0., l), max(0., l, u)) for l, u in zip(*bounds)]
    caps.extend([(0., 0.)]+[(0., None)]*n+[(0., 0.)]+[(0., None)]*m)
    matrix = coo_matrix((values, (indices, columns)), shape=(len(rhs), size))
    lp = linprog([0.]*(size-1)+[-1.], A_ub=matrix, b_ub=rhs, bounds=caps, method='highs')
    if not lp.success:
        raise AssertionError(lp.message)
    return sum(counts)+lp.fun


def random_case(rng):
    width, blocks, rate = rng.randint(1, 6), rng.randint(1, 14), rng.uniform(.3, 4)
    counts = [rng.randint(0, 9) for _ in range(blocks)]
    demand = [rng.random()*rate for _ in range(width*blocks)]
    paths = []
    for _ in range(4):
        rng.shuffle(demand)
        paths.append(list(accumulate(demand, initial=0.)))
    bounds = list(map(min, zip(*paths))), list(map(max, zip(*paths)))
    return counts, bounds, rate, rng.randint(0, 2*width), width


class Timing(unittest.TestCase):
    def test_empty_and_censored_hour(self):
        zero = [0.]*11
        self.assertEqual(pc.compare([0, 0], (zero, zero), 1., 5), (0., []))
        self.assertEqual(pc.compare([4, 2], (zero, zero), 1., 60)[0], 6.)
        x = [0.]*6+[1.]*5
        self.assertEqual(pc.compare([1, 0], (x, x), 1., 0)[0], 1.)
        self.assertEqual(pc.compare([1, 0], (x, x), 1., 1)[0], 0.)
        # Both blocks can see the one unit. They must still compete for it.
        self.assertEqual(pc.compare([1, 1], (x, x), 1., 1)[0], 1.)

    def test_unobserved_volume_and_fractional_slots(self):
        x = [0., 1., 1., 1.25, 1.25]
        self.assertEqual(pc.compare([0, 1], (x, x), 1., 0, 2)[0], .75)
        lo, hi = [0., 0., 0., .25, 1.25], [0., 1., 1.25, 1.25, 1.25]
        self.assertEqual(pc.compare([0, 1], (lo, hi), 1., 0, 2)[0], 0.)
        self.assertEqual(pc.compare([1, 1], (lo, hi), 1., 0, 2)[0], .75)

    def test_invalid_archive(self):
        x = [0., 1., 2.]
        for case in [
            ([1], (x, x), 1., 0, 1), ([1], (x, x), 1., -1, 2),
            ([-1], (x, x), 1., 0, 2), ([1.5], (x, x), 1., 0, 2),
            ([1], (x, x), .5, 0, 2), ([1], (x, [0., 0., 2.]), 2., 0, 2),
            ([1], (x, [0., 1., 3.]), 2., 0, 2), ([1], (x, x), float('inf'), 0, 2),
            ([1], (x, [0., float('nan'), 2.]), 2., 0, 2)
        ]:
            with self.assertRaises(ValueError):
                pc.compare(*case)

    def test_random_certificates(self):
        rng = Random(436)
        for _ in range(1000):
            case = random_case(rng)
            total, events = pc.compare(*case)
            self.assertAlmostEqual(total, slow_bound(*case))
            self.assertTrue(all(u['end'] <= v['start'] for u, v in zip(events, events[1:])))
            self.assertTrue(all(w['missing'] > 0 for w in events))

    @unittest.skipIf(linprog is None, 'Optional independent SciPy comparison')
    def test_random_relaxations(self):
        rng = Random(2426)
        for _ in range(80):
            case = random_case(rng)
            self.assertAlmostEqual(pc.compare(*case)[0], linear_bound(*case), delta=1e-6)


@unittest.skipUnless(pc.gates.OUT.exists(), 'Private November timing aggregates unavailable')
class November(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.result = pc.verify() if pc.OUT.exists() else pc.build()
        cls.p = cls.result['packet']

    def test_scopes_and_support(self):
        stats = self.p['stats']
        self.assertEqual(len(stats), 18)
        self.assertEqual(stats['scored']['bins'], [3, 4, 5, 6, 7, 8, 9, 11])
        self.assertEqual(stats['unflagged']['bins'], [8, 9, 11])
        self.assertEqual((stats['hour']['entries'], stats['hour']['completions']), (1073, 929))
        for group, r in stats.items():
            for label in ('entries', 'completions'):
                self.assertEqual(r[label], sum(stats[str(k)][label] for k in r['bins']))
            for name, values in r['missing'].items():
                self.assertEqual(len(values), 8)
                for i, deficit in enumerate(values):
                    total = fsum(stats[str(k)]['missing'][name][i] for k in r['bins'])
                    self.assertGreaterEqual(deficit+1e-7, total, (group, name, i))
                    if i == 0 and name != 'freeBins':
                        self.assertAlmostEqual(deficit, total)
        self.assertAlmostEqual(stats['hour']['missing']['both'][3], 279.275, places=3)
        self.assertAlmostEqual(stats['hour']['missing']['service'][3], 233.029, places=3)
        self.assertAlmostEqual(stats['hour']['missing']['palm'][3], 67.272, places=3)
        self.assertAlmostEqual(stats['hour']['missing']['greenCapacity'][3], 12., places=3)
        self.assertAlmostEqual(stats['unflagged']['missing']['both'][3], 40.441, places=3)
        self.assertEqual(stats['interior']['missing']['service'][-1], 0.)

    def test_largest_examples_and_green(self):
        stats = self.p['stats']
        for key, start, count, actual, limit in [
            ('hour', 1795, 22, .222, .238), ('4', 900, 42, 24.576, 24.626), ('8', 2240, 12, 2.023, 2.434)
        ]:
            w = stats[key]['example']
            self.assertEqual((w['start'], w['observed']), (start, count))
            self.assertAlmostEqual(w['upper'], actual, places=3)
            self.assertAlmostEqual(w['ceiling'], limit, places=3)
            self.assertEqual(w['plaza']['G'], w['allowedEnd']-w['allowedStart'])
        self.assertEqual(stats['hour']['example']['palm']['?'], 3)
        self.assertEqual(stats['8']['example']['palm']['G'], 15)
        self.assertEqual(self.p['green']['unflagged']['completions'], 157)
        self.assertAlmostEqual(self.p['green']['unflagged']['missing'], 40.173, places=3)
        self.assertIsNone(stats['10']['example'])

    @unittest.skipIf(linprog is None, 'Optional independent SciPy comparison')
    def test_aggregate_linear_programs(self):
        p, obs, bounds, *_ = pc.inputs()
        for name in ('fixed', 'plaza', 'palm', 'both', 'freeBins', 'service', 'greenCapacity'):
            counts = obs['completions'] if name in ('service', 'greenCapacity') else obs['entries']
            for s in (0, 5, 30):
                bound = linear_bound(counts, bounds[name], p['rate'], s, 5)
                expected = self.p['stats']['hour']['missing'][name][pc.TOLERANCES.index(s)]
                self.assertAlmostEqual(expected, bound, delta=1e-5)
