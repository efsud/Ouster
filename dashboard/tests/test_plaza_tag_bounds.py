"""Certificates for the November passive-tag timing limits."""
import json
from math import fsum
import subprocess
from random import Random
import unittest

from scripts import sr436_plaza_tag_bounds as tags


def certificate(entries, exits, lag, weights):
    """Lower bound independent of any assigned travel times.

    For each priority level, upper-bound the entry timestamps that can
    supply exits at this or a higher weight. Tags starting at s or later
    are limited both by remaining exit slots and by the bound at s+1
    plus entries at s. Summing suffix masses gives the timestamp moment.
    """
    n = len(entries)
    levels = sorted(set(weights+[0.]))
    fixed = fsum(t*w*y for t, (w, y) in enumerate(zip(weights, exits)))
    known = levels[0]*fsum(s*x for s, x in enumerate(entries))
    for prior, level in zip(levels, levels[1:]):
        slots = fsum(entries)-fsum(exits) if level <= 0 else 0.
        capacity = 0.
        for s in range(n-1, 0, -1):
            if s+lag < n and weights[s+lag] >= level:
                slots += exits[s+lag]
            capacity = min(capacity+entries[s], slots)
            known += capacity*(level-prior)
    return fixed-known


class Accounting(unittest.TestCase):
    def test_fractional_early_arrivals_and_end_stock(self):
        a, b = [1, 2, 0, 1.5], [0, 0, 0.5, 2]
        self.assertEqual(tags.ordered(a, b, 1, 2), [0, 5.5])
        self.assertEqual(tags.minimum(a, b, 1, 2, [0, 1]), [0, 5.0])
        self.assertEqual(tags.minimum(a, b, 1, 2, [0, -1]), [0, 5.5])
        self.assertEqual(tags.minimum([1, 1, 0, 0], [0, 0, 1, 0], 1, 2, [0, 1]), [0, 1])
        self.assertEqual(tags.minimum([1, 1, 0, 0], [0, 0, 1, 0], 1, 2, [0, -1]), [0, 2])

    def test_mass_and_eligibility(self):
        for a, b in [([1, 1], [1, 0]), ([1, 2], [0, 1.1]), ([-1, 2], [0, 0]), ([1, 1], [0, -1])]:
            with self.assertRaises(ValueError):
                tags.minimum(a, b, 1, 1, [1, 1])
        self.assertEqual(tags.ordered([0, 0], [0, 0], 1, 1), [0, 0])

    def test_random_transport_against_independent_bound(self):
        random = Random(24)
        for _ in range(500):
            lag = random.randint(1, 6)
            a = [random.randrange(15)/8 for _ in range(24)]
            b = []
            available = 0
            for i in range(len(a)):
                if i >= lag:
                    available += a[i-lag]
                b.append(random.randint(0, int(available*8))/8)
                available -= b[-1]
            w = [random.uniform(-2, 2) for _ in range(6)]
            value = tags.minimum(a, b, lag, 4, w)
            exact = certificate(a, b, lag, [w[t//4] for t in range(24)])
            self.assertAlmostEqual(fsum(x*y for x, y in zip(value, w)), exact, places=9)

    def test_transport_linear_program(self):
        try:
            from scipy.optimize import linprog
        except ImportError:
            self.skipTest('scipy unavailable')
        # Leave unused mass as slack in the supply constraints.
        a = [1.25, .5, .25, .5, 1., 3., .75, 1.]
        b = [0., 0., .75, .25, .5, 0., .25, 2.25]
        arcs = [(s, t) for t in range(8) for s in range(t-1)]
        for w in [[0, 1, 2, 3], [0, 1, -2, 0], [1, -1, 0, -3]]:
            c = [w[t//2]*(t-s) for s, t in arcs]
            result = linprog(c, A_ub=[[int(s == i) for s, _ in arcs] for i in range(8)], b_ub=a,
                             A_eq=[[int(t == i) for _, t in arcs] for i in range(8)], b_eq=b,
                             method='highs')
            self.assertTrue(result.success)
            self.assertAlmostEqual(result.fun, fsum(x*y for x, y in zip(tags.minimum(a, b, 2, 2, w), w)))


@unittest.skipUnless(tags.RESULT.exists(), 'Private November study absent')
class November(unittest.TestCase):
    def test_three_cells_for_every_movement(self):
        code = """
const west=require('./dashboard/static/florida-simulation-westbound.local.json');
const {network}=require('./dashboard/static/florida-simulation-engine.js');
const mesh=network({sites:west.geometry},west.physics);
const approach=mesh.approaches.find(a=>a.key==='4E');
const distances=approach.groupsByMove.map(path=>path.map(i=>mesh.cells[i].dx));
process.stdout.write(JSON.stringify(distances));
"""
        paths = json.loads(subprocess.check_output(['node', '-e', code], cwd=tags.ROOT, text=True))
        self.assertEqual(paths, [[20, 20, 20]]*3)

    def test_every_endpoint_has_a_matching_certificate(self):
        result = tags.verify()
        refs, a, b = tags.inputs()
        for j, r in enumerate(result['rows']):
            self.assertGreater(r['distance'], 0)
            for sign, key in [(1, 'low'), (-1, 'high')]:
                w = [sign if t//300 == j else 0 for t in range(3600)]
                limit = sign*certificate(a, b, 3, w)/r['trips']-result['free']
                self.assertAlmostEqual(limit, r[key])
            self.assertEqual(r['reasons'], refs[j]['reasons']['delay'])
        for key, start, end in [('early', 1, 6), ('later', 7, 12), ('full', 1, 12)]:
            group = result[key]
            rows = result['rows']
            selected = [x for x in rows if not x['reasons'] and start <= x['bin'] <= end]
            self.assertEqual(len(selected), group['n'])
            for sign, endpoint in [(1, 'jointMin'), (-1, 'jointMax')]:
                w = [0.]*12
                constant = 0.
                for r in selected:
                    slope = 1 if r['observed'] < r['low'] else -1
                    w[r['bin']-1] = sign*slope/r['trips']
                    constant -= slope*(r['observed']+tags.FREE)
                limit = certificate(a, b, 3, [w[t//300] for t in range(3600)])
                self.assertAlmostEqual((sign*limit+constant)/len(selected), group[endpoint])
        self.assertAlmostEqual(result['full']['timed'], 3.1223465098)
        self.assertAlmostEqual(result['full']['jointMin'], 2.9471730927)
        self.assertAlmostEqual(result['full']['fifo'], 3.0726258623)
