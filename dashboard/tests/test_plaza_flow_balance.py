"""Validate inverse stock accounting on known paths and archived simulations."""
from math import fsum
from random import Random
import unittest

from scripts import sr436_plaza_flow_balance as fb


def example(start, inputs, signals, model):
    """Generate synthetic trajectories of cell totals from explicit initial stocks."""
    speed, wave, capacity, max_flow = model
    state = list(start)
    states, transfers = [], []
    for potential, green in zip(inputs, signals):
        receiving = [min(max_flow, wave*(capacity-u)) for u in state]
        sending = [min(max_flow, speed*u) for u in state]
        flow = [min(potential, receiving[0]), min(sending[0], receiving[1]),
                min(sending[1], receiving[2]), green*sending[2]]
        states.append(state)
        transfers.append(flow)
        state = [state[i]+flow[i]-flow[i+1] for i in range(3)]
    return states, transfers, state


def inputs(states, transfers):
    return ([f[0] for f in transfers], [f[-1] for f in transfers],
            [v[2] for v in states], list(map(fsum, zip(*states))))


class Inverse(unittest.TestCase):
    def test_saturated_and_random_cells(self):
        random = Random(217)
        for n in [1, 3, 15, 60, 300]:
            for j in range(25):
                speed, wave, capacity = random.uniform(.4, 1), random.uniform(.1, .8), random.uniform(5, 20)
                rate = capacity/(1/speed+1/wave)
                model = (speed, wave, capacity, rate)
                start = [capacity]*3 if j == 0 else [0]*3 if j == 1 else [capacity*random.random() for _ in range(3)]
                demand = [random.random()*rate*1.7 for _ in range(n)]
                signals = [random.choice([0, 1, random.random()]) for _ in range(n)]
                states, flow, end = example(start, demand, signals, model)
                got, actual, last = fb.reconstruct(*inputs(states, flow), model)
                for u, v in zip(got+actual+[last], states+flow+[end]):
                    for x, y in zip(u, v):
                        self.assertAlmostEqual(x, y)

    def test_signal_blocks_one_cell_at_capacity(self):
        model = (1., .5, 12., 4.)
        states, flow, end = example([0., 0., 12.], [0.], [0.], model)
        a, b, c = fb.summarize(states, flow, end, ['R'], model)
        self.assertEqual(a['nonFree']+b['nonFree'], 0.)
        self.assertEqual(c['aboveCapacity'], 8.)
        self.assertEqual(c['unsentByPhase']['R'], 4.)
        self.assertEqual(c['unsent'], 4.)
        self.assertEqual(c['nonFree'], 12.)

    def test_rejects_invalid_stock_or_demand(self):
        model = (.8, .4, 15., 4.)
        for inbound, departed, last, integral in [
            ([0], [0], [0], [16, 0, 0]),
            ([0], [0], [0], [0, 0, 1]),
            ([5], [0], [0], [0, 0, 0]),
            ([0], [1], [0], [0, 0, 0]),
            ([0, 0], [0, 0], [1, 3], [0, 0, 4]),
            ([0], [-1], [0], [0, 0, 0]),
        ]:
            with self.assertRaises(ValueError):
                fb.reconstruct(inbound, departed, last, integral, model)


@unittest.skipUnless(fb.OUT.exists(), 'Private simulated cells unavailable')
class FixedCases(unittest.TestCase):
    def test_counts_areas_and_stocks_at_every_cut(self):
        report = fb.verify()
        self.assertEqual(len(report['cases']), 5)
        for trial in report['cases']:
            self.assertLess(trial['wholeHourDiscrepancy'], 1e-8)
            blocks = trial['bins']
            self.assertEqual(len(blocks), 12)
            for j, rows in enumerate(blocks):
                self.assertEqual(len(rows), 3)
                for i, s in enumerate(rows):
                    if j:
                        self.assertAlmostEqual(s['begin'], blocks[j-1][i]['end'])
                    if i:
                        self.assertAlmostEqual(s['entered'], rows[i-1]['left'])
                    self.assertAlmostEqual(s['reference'], s['left']*20/17.8816)
                    self.assertAlmostEqual(s['nonFree'], s['time']-s['reference'])
                    self.assertAlmostEqual(s['nonFree'], s['aboveCapacity']+fsum(s['unsentByPhase'].values()))
                    self.assertLessEqual(s['maximum'], 14.5+1e-8)
                    self.assertGreaterEqual(s['nonFree'], -1e-8)
                self.assertAlmostEqual(fsum(s['end']-s['begin'] for s in rows), rows[0]['entered']-rows[2]['left'])
        base = report['cases'][0]
        self.assertEqual(base['name'], 'timed')
        self.assertAlmostEqual(base['hour'][1]['nonFree'], 278.521, places=3)
        self.assertAlmostEqual(base['hour'][2]['nonFree'], 3783.960, places=3)
        self.assertAlmostEqual(base['bins'][3][1]['nonFree'], 0)
        self.assertAlmostEqual(base['bins'][3][0]['nonFree'], 0)
