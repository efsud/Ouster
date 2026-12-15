"""Independent synthetic and private aggregate tests for Palm turn visibility."""
import json
import math
from random import Random
import unittest

from scripts import sr436_palm_turn as turn


class Geometry(unittest.TestCase):
    def test_projection_at_vertex_and_inside_segment(self):
        for line, expected in [([[3, 4], [3, 8]], 5), ([[3, -4], [3, 5]], 3),
                               ([[3, -4], [3, -4], [3, 5]], 3), ([[1, 0], [-2, 0]], 0)]:
            p = turn.closest([0, 0], line, (1, 1))
            self.assertAlmostEqual(p['distance'], expected)
            self.assertAlmostEqual(math.hypot(*p['point']), expected)
        with self.assertRaises(ValueError):
            turn.closest([0, 0], [[0, 0], [0, 0]])

    def test_projection_against_dense_sampling(self):
        rng = Random(436)
        for _ in range(200):
            a, b = [[rng.uniform(-50, 50) for _ in range(2)] for j in range(2)]
            p = turn.closest([0, 0], [a, b], (1, 1))
            d = min(math.hypot(a[0]+i*(b[0]-a[0])/2000, a[1]+i*(b[1]-a[1])/2000) for i in range(2001))
            self.assertLessEqual(p['distance'], d+1e-9)
            self.assertLessEqual(d-p['distance'], math.dist(a, b)/4000+1e-9)

    def test_classifier_includes_radius_boundary(self):
        # First approach from north and finish westbound. Sample the
        # radial cutoff exactly, then move only that synthetic vertex.
        def route(d):
            points = [(0, y) for y in range(75, 35, -1)]+[(0, d)]
            points += [(-40*math.sin(i*math.pi/60), 40*math.cos(i*math.pi/60)) for i in range(1, 30)]
            points += [(-x, 0) for x in range(40, 76)]
            return turn.movements.classify([(i/10, x, y) for i, (x, y) in enumerate(points)])
        self.assertEqual(route(turn.RADIUS)['movement'], 'NW')
        self.assertEqual(route(turn.RADIUS+.001)['state'], 'unknown')

    def test_chain_order_and_invalid_maps(self):
        def edge(u, v):
            return dict(properties=dict(osmid=4, oneway=True, reversed=False, u=u, v=v),
                        geometry=dict(type='LineString', coordinates=[[-81.2, 28+u/100], [-81.2, 28+v/100]]))
        a, b = edge(1, 2), edge(2, 3)
        start, end, points, path = turn.chain([b, a], 4, False)
        self.assertEqual((start, end), (1, 3))
        self.assertEqual(len(points), 3)
        self.assertEqual(points, path)
        for features in [[], [a, a], [a, edge(1, 3)], [a, edge(2, 1)], [a, b, edge(4, 5)]]:
            with self.assertRaises(ValueError):
                turn.chain(features, 4, False)

    def test_unique_release_only(self):
        blocks = [dict(t=i*5, fromSide=v) for i, v in enumerate((.3, .4, 0))]
        self.assertEqual(turn.contributions(blocks, 'G????RRRRRG????', 'RRRRR?G???G????'),
                         ([.3, 0., 0.], [0., .4, 0.]))
        for p8, p4 in [('?????', 'RRRRR'), ('GRRRR', 'RRRRG'), ('G', 'R')]:
            with self.assertRaises(ValueError):
                turn.contributions(blocks[:1], p8, p4)


@unittest.skipUnless(turn.MAP.exists() and turn.coverage.OUT.exists(), 'Private archived map inputs unavailable')
class November(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.p = turn.verify() if turn.OUT.exists() else turn.build()['packet']

    def test_connectors_and_gate_order(self):
        g = self.p['geometry']
        self.assertAlmostEqual(g['nw']['distance'], 37.841, places=3)
        self.assertAlmostEqual(g['nw']['wgs84'], 37.812, places=3)
        self.assertAlmostEqual(g['ws']['distance'], 17.953, places=3)
        self.assertIsNone(g['nw']['classified'])
        self.assertEqual(g['ws']['classified'], 'WS')
        self.assertAlmostEqual(g['nw']['station'], 152.237, places=3)
        self.assertAlmostEqual(g['exit']['station'], 31.671, places=3)
        self.assertLess(g['exit']['station'], 70.)
        self.assertGreater(g['exit']['station'], 10.)
        # Independent great-circle check on the closest point.
        a, b = g['origin'], g['nw']['near']
        x, y = math.radians(a[0]), math.radians(b[0])
        h = math.sin((x-y)/2)**2+math.cos(x)*math.cos(y)*math.sin(math.radians(a[1]-b[1])/2)**2
        d = 2*6371000*math.asin(math.sqrt(h))
        self.assertGreater(d, 35.)
        self.assertLess(abs(d-g['nw']['wgs84']), .2)

    def test_separate_movements_and_source_totals(self):
        q = self.p['flows']
        self.assertEqual(q['overlappingBlocks'], 0)
        self.assertEqual((q['movements']['NW'], q['totals']['N']), (1, 445))
        self.assertEqual(q['movements']['SW'], 111)
        self.assertEqual(q['movements']['WS'], 44)
        b = q['bins']
        self.assertAlmostEqual(math.fsum(v['north'] for v in b), 1.02555535)
        self.assertAlmostEqual(math.fsum(v['south'] for v in b), 84.23794882)
        self.assertAlmostEqual(math.fsum(v['through'] for v in b), 1339.25644682)
        old = json.loads(turn.coverage.gates.OUT.read_bytes())['packet']['upstream']['bins']
        for i, x in enumerate(b):
            self.assertAlmostEqual(x['north']+x['south'], old[i]['fromSide'])
            self.assertAlmostEqual(x['through'], old[i]['fromPalm'])
        for j, count, length in [(3, 42, 70), (7, 12, 25)]:
            s = b[j]['example']
            self.assertEqual((s['red8'], s['red4'], s['observed']), (length, length, count))
            self.assertEqual(s['green8']+s['green4'], 0)
            self.assertLess(s['supply'], count)
