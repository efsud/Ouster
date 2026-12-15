"""Check Plaza boundary arithmetic without any trajectory or signal substitution."""
from itertools import accumulate, product
import json
from math import fsum
from random import Random
import unittest

from scripts import sr436_plaza_arrival_limits as al
from dashboard.tests.test_plaza_cells import fixture

try:
    from scipy.optimize import linprog
    from scipy.sparse import coo_matrix
except ImportError:
    linprog = None


class Accounting(unittest.TestCase):
    def test_joint_floor_never_exceeds_known_durations(self):
        rng = Random(436)
        for _ in range(400):
            paths = [(300*rng.random(), [300*rng.random()**6 for _ in range(3)])
                     for _ in range(rng.randint(1, 20))]
            offset = rng.choice([0, 0, 300, 600, 900])
            clipped = fsum(min(end+offset, fsum(d)) for end, d in paths)
            result = al.area_bounds(fixture(paths), offset, False)
            self.assertLessEqual(result['floor'], clipped+1e-7)
            self.assertGreaterEqual(result['floor'], result['separate'])
            self.assertGreaterEqual(result['floor'], result['joint'])
            inside = [(fsum(d)+1, d) for _, d in paths if fsum(d) < 299]
            self.assertAlmostEqual(al.area_bounds(fixture(inside), 0, True)['floor'],
                                   fsum(fsum(d) for _, d in inside))

    def test_discrete_slots_and_following_service(self):
        # With one admission at second 0 and service at 3, opening
        # inventories are 0,1,1,1. Partial last buckets are not permitted.
        a = al.admission_check([1., 0, 0, 0], [0, 0, 0, 1], 0., [1, 0], 4., 1., width=2)
        self.assertEqual(a['time'], 3.)
        self.assertEqual(a['slotLead'], [-1., 0.])
        self.assertEqual(a['continuousLead'], [-2., 0.])
        self.assertEqual(a['minimumMoved'], 0.)
        self.assertEqual(a['exactArea'], [3., 3.])
        # Service in the first second of the next bin forbids placing
        # current mass in either of the last two seconds.
        b = al.admission_check([0, 1., 0, 0], [0, 0, 0, 0, 1.], 0., [0, 2], 4., 1., width=2)
        self.assertEqual(b['shortage']['mass'], 0.)
        self.assertEqual(b['pipeline'], dict(mass=1., second=2))
        self.assertEqual(b['minimumMoved'], 1.)
        self.assertIsNone(b['exactArea'])

    def test_limited_supply_and_storage(self):
        low, high, immediate = al.supply_limits([3., 1.], 1., 4., 2., 2, width=2)
        self.assertEqual(low, [-3., -2., 0., 0., 1.])
        self.assertEqual(high, [1., 1., 1., 3., 4.])
        self.assertEqual(immediate, [1., 3., 4., 5., 5.])
        self.assertIsNone(al.envelopes(4, 0., 4., [0]*4, 5., 2., 1, {1: 2.}, (low, high)))
        self.assertIsNone(al.envelopes(4, 0., 4., [0]*4, 3., 2., 1))
        self.assertIsNone(al.envelopes(4, 1., 1., [0]*4, 2., 2., 1, {2: 2.}))

    def test_rejects_bad_shapes_missing_counts_and_impossible_archive(self):
        for entries, exits, counts in [
            ([0]*5, [0]*5, [1]), ([1]*5, [0]*5, [0]),
            ([1]*5, [0]*5, [-1, 2]), ([1]*5, [0]*5, [1.2]),
            ([1]*5, [1]*5, [1]), ([4]*5, [0]*5, [1]),
            ([1]*5, [0]*4, [1]), ([1]*5, [float('nan')]*5, [1]),
        ]:
            with self.assertRaises(ValueError):
                al.admission_check(entries, exits, 0., counts, 20., 2.)
        with self.assertRaises(ValueError):
            al.supply_limits([6.], 1., 4., 1., 2)

    def test_projection_against_integer_enumeration(self):
        # Enumerate every possible six-step path and independently count
        # the moved units. All endpoints and constraints here are integral.
        rng = Random(604)
        all_paths = [list(accumulate(x, initial=0)) for x in product(range(3), repeat=6)]
        feasible = 0
        for _ in range(160):
            opening, total = rng.randrange(5), rng.randrange(1, 10)
            y = [rng.randrange(2) for _ in range(8)]
            released = list(accumulate(y, initial=0))
            supply = list(accumulate([rng.randrange(3) for _ in range(6)], initial=rng.randrange(5)))
            lower = [v-6 for v in supply]
            valid = [p for p in all_paths if p[-1] == total and
                     all(released[k+2] <= opening+v <= released[k]+5 and lower[k] <= v <= supply[k]
                         for k, v in enumerate(p))]
            args = (6, opening, total, y, 5, 2, 2)
            bounds = al.envelopes(*args, supply=(lower, supply))
            if not valid:
                self.assertIsNone(bounds)
                continue
            feasible += 1
            self.assertIn(bounds[0], valid)
            self.assertIn(bounds[1], valid)
            self.assertEqual(bounds[0], list(map(min, zip(*valid))))
            self.assertEqual(bounds[1], list(map(max, zip(*valid))))
            target = [0]*3
            for i in range(total):
                target[rng.randrange(3)] += 1
            def distance(p):
                return sum(abs(p[2*k+2]-p[2*k]-v) for k, v in enumerate(target))/2
            pins, optimum = al.closest(bounds, target, 2)
            self.assertEqual(optimum, min(map(distance, valid)))
            self.assertIsNotNone(al.envelopes(*args, pins, (lower, supply)))
        self.assertGreater(feasible, 30)


def certificate(row, exits, measured, rate, space, upstream=None):
    """Independent sparse LP. Optionally include the actual Palm supply
    buckets with free within-bucket times, and two prior buckets when
    available. No analytical lower or upper envelope is supplied.
    """
    # Variables are cumulative gate counts X0..X300, 60 nonnegative
    # absolute errors, then optional cumulative upstream input P0..Pn.
    inequalities, rhs, bounds = [], [], []
    start = row['begin']
    y = list(accumulate(exits, initial=0.))
    def add(items, value):
        inequalities.append(items)
        rhs.append(value)
    for t in range(301):
        bounds.append((0., row['entered']))
        if t:
            add({t: 1, t-1: -1}, rate)
            add({t-1: 1, t: -1}, 0.)
        add({t: 1}, space+y[t]-start)
        add({t: -1}, start-y[min(t+3, len(exits))])
    bounds[0] = (0., 0.)
    bounds[300] = (row['entered'], row['entered'])
    for j, v in enumerate(measured):
        target = v*row['entered']/sum(measured)
        bounds.append((0., None))
        for sign in (1, -1):
            add({(j+1)*5: sign, j*5: -sign, 301+j: -1}, sign*target)
    if upstream:
        blocks, storage = upstream
        extra = len(blocks)*5-300
        opening = blocks[-60]['upstream']
        counted = 0.
        past = fsum(s['fromPalm']+s['fromSide'] for s in blocks[:-60])
        first = len(bounds)
        for t in range(301+extra):
            i = first+t
            if t > 0:
                add({i: 1, i-1: -1}, rate)
                add({i-1: 1, i: -1}, 0.)
                if t % 5 == 0:
                    s = blocks[t//5-1]
                    counted += s['fromPalm']+s['fromSide']
            bounds.append((counted, counted) if t % 5 == 0 else (0., None))
        for t in range(301):
            add({t: 1, first+max(0, t+extra-7): -1}, opening-past)
            add({first+t+extra: 1, t: -1}, storage-opening+past)
    triplets = [(i, k, v) for i, row in enumerate(inequalities) for k, v in row.items()]
    a, b, data = zip(*triplets)
    matrix = coo_matrix((data, (a, b)), shape=(len(rhs), len(bounds)))
    def solve(obj):
        result = linprog(obj+[0.]*(len(bounds)-len(obj)), A_ub=matrix, b_ub=rhs, bounds=bounds, method='highs')
        if not result.success:
            raise AssertionError(result.message)
        return result.fun
    mass = solve([0.]*301+[.5]*60)
    fixed = 300*start-fsum(y[:300])
    return mass, fixed+solve([1.]*300), fixed-solve([-1.]*300)


@unittest.skipUnless(al.flow.OUT.exists(), 'Private November aggregates unavailable')
class Archived(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.packet = al.verify() if al.OUT.exists() else al.build()['packet']

    def test_interval_guards_and_area(self):
        p = self.packet
        self.assertEqual(len(p['windows']), 78)
        self.assertEqual([i+1 for i, r in enumerate(p['flags']) if not r['reasons']], [3,4,5,6,7,8,9,11])
        self.assertEqual([r['name'] for r in p['cases']], ['timed', 'yellow', 'continuous', 'ramp1', 'ramp2'])
        for trial in p['cases']:
            self.assertEqual(len(trial['bins']), 12)
            for b in trial['bins']:
                self.assertIsNone(b['exactArea'])
                self.assertGreater(b['shortage']['mass'], 0)
                self.assertAlmostEqual(b['begin']+b['entered'], b['end']+b['left'])
                self.assertLessEqual(b['minimumMoved'], b['difference'])
        incompatible = []
        for w in p['windows']:
            a, b = w['first'], w['last']
            if w['upstream']['deficit'] > 1e-7:
                incompatible.append((a, b))
            for cut in range(a, b):
                left = next(v for v in p['windows'] if v['first'] == a and v['last'] == cut)
                right = next(v for v in p['windows'] if v['first'] == cut+1 and v['last'] == b)
                self.assertLessEqual(left['floor']+right['floor'], w['floor']+1e-7)
            if (a, b) == (4, 4):
                self.assertAlmostEqual(w['floor'], 943.445, places=3)
                self.assertAlmostEqual(w['upstream']['maxArea'], 754.127, places=3)
                self.assertAlmostEqual(w['upstream']['looseCeiling'], 797.709, places=3)
            if (a, b) == (1, 12):
                self.assertAlmostEqual(w['cases']['timed']['minimumMoved'], 246.712, places=3)
                self.assertAlmostEqual(w['upstream']['minimumMoved'], 606.96, places=2)
        self.assertEqual(incompatible, [(4, 4), (4, 5)])

    @unittest.skipIf(linprog is None, 'SciPy optional for independent checks')
    def test_independent_linear_programs(self):
        p = self.packet
        trace = json.loads(al.cells.tags.CONTROL.read_bytes())['run']['trace']
        five = json.loads(al.CYCLES.read_bytes())['five']
        for j, row in enumerate(p['cases'][0]['bins']):
            exits = [r['service'] for r in trace[300*j:300*j+303]]
            measured = [r['observed'] for r in five[60*j:60*(j+1)]]
            prior = five[max(0, 60*j-2):60*(j+1)]
            for upstream in (None, (prior, p['upstream']['storage'])):
                ref = row if upstream is None else p['upstream']['bins'][j]
                solution = certificate(row, exits, measured, p['rate'], p['space'], upstream)
                for expected, value in zip([ref['minimumMoved']]+ref['anyArea'], solution):
                    self.assertAlmostEqual(expected, value, delta=1e-5)
