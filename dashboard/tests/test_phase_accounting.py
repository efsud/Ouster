"""Independent transport feasibility checks for the archived November CTM.

These synthetic allocations are never exported as estimated vehicle identities.
"""
import json
import math
from pathlib import Path
import unittest

try:
    import numpy as np
    from scipy.optimize import linprog
except ImportError:
    linprog = None

BASE = Path(__file__).resolve().parents[2]/'data/mgctm'
DIR = BASE/'phase-study-20261214'
FROZEN = BASE/'validation-20261124-20261208T200100/frozen-model.json'


def feasible_initial(observations, area, storage, speed):
    """Relax cell dynamics, retaining entry/exit volumes, 3-step minimum
    transit, aggregate trip time, occupancy and stocks at bin boundaries.
    """
    n = len(observations)
    cohorts = [(i,j) for i in range(n) for j in range(i,n+1)]
    # One mass and two sums of within-bin offsets for each possible
    # entry/exit combination. Column zero holds untagged final stock.
    # A final n means the cohort has yet to finish at the end of the hour.
    width = 1+n+3*len(cohorts)
    eq = np.zeros((4*n,width))
    rhs = np.zeros(4*n)
    ub,lim = [],[]
    bounds = [(0,None)]*width
    warm = [max(0,v['exits']-v['trips']) for v in observations]
    for t,v in enumerate(observations):
        rhs[t] = v['count']
        rhs[n+t] = v['trips']
        rhs[2*n+t] = v['delaySeconds']+60/speed*v['trips']
        rhs[3*n+t] = area[t]-300*sum(warm[t+1:])
        eq[3*n+t,0] = 300
        eq[3*n+t,1+t] = 1
        bounds[1+t] = (warm[t],300*warm[t])
    for j,(start,end) in enumerate(cohorts):
        mass = n+1+3*j
        enter,exit_time = mass+1,mass+2
        eq[start,mass] = 1
        for col in [enter,exit_time]:
            a = np.zeros(width)
            a[col],a[mass] = 1,-299
            ub.append(a)
            lim.append(0)
        if end<n:
            eq[n+end,mass] = 1
            spent = np.zeros(width)
            spent[mass],spent[enter],spent[exit_time] = 300*(end-start),-1,1
            eq[2*n+end] += spent
            a = -spent
            a[mass] += 3
            ub.append(a)
            lim.append(0)
        else:
            bounds[exit_time] = (0,0)
        if start==end:
            eq[3*n+start] += spent
        else:
            eq[3*n+start,mass],eq[3*n+start,enter] = 299,-1
            eq[3*n+start+1:3*n+end,mass] = 300
            if end<n:
                eq[3*n+end,mass],eq[3*n+end,exit_time] = 1,1
    for k in range(n+1):
        stock = np.zeros(width)
        stock[0] = 1
        for j,(start,end) in enumerate(cohorts):
            if start < k <= end:
                stock[n+1+3*j] = 1
        ub.append(stock)
        lim.append(storage-sum(warm[k:]))
    ends = []
    for sign in (1,-1):
        obj = np.zeros(width)
        obj[0] = sign
        r = linprog(obj,A_ub=ub,b_ub=lim,A_eq=eq,b_eq=rhs,bounds=bounds,method='highs',
                    options={'primal_feasibility_tolerance':1e-7})
        if not r.success:
            raise ValueError(r.message)
        ends.append(sum(warm)+sign*r.fun)
    return ends


def layout(frozen):
    # Rebuild cell order from the frozen link lengths and lane groups.
    index = 0
    for i,site in enumerate(frozen['geometry']):
        for arm,road in site['approaches'].items():
            if not sum(road['turnCounts']):
                continue
            speed = road['speed']
            q = frozen['physics']['arterialCapacityVph']/3600
            wave = q/(.145-q/speed) if arm in 'EW' else 4.5
            step = max(speed,wave,15)
            if road['length']>60:
                index += max(1,math.floor((road['length']-60)/step))
            cells = {}
            count = max(1,math.floor(60/step))
            for lanes in road['groups'].values():
                for _ in range(count):
                    cells[index] = 60/count*lanes
                    index += 1
            if arm in 'EW':
                yield i,'eastbound' if arm=='W' else 'westbound',cells,speed
    if index!=217:
        raise ValueError('Different archived network')


@unittest.skipUnless(linprog is not None,'Requires SciPy')
class TimeAccounting(unittest.TestCase):
    def test_two_bins_with_old_stock_and_crossing_trips(self):
        # One warm vehicle leaves on tick 1. One enters at the end of
        # interval one and leaves 6 seconds later. No other arrivals.
        obs = [dict(count=1,trips=0,exits=1,delaySeconds=0),
               dict(count=0,trips=1,exits=1,delaySeconds=2)]
        lo,hi = feasible_initial(obs,[1,6],2,15)
        self.assertAlmostEqual(lo,1)
        self.assertAlmostEqual(hi,1)
        with self.assertRaises(ValueError):
            feasible_initial(obs,[1,2],2,15)

    @unittest.skipUnless((DIR/'nov-time-accounting.json').exists(),'Local November aggregates')
    def test_all_saved_time_balances(self):
        report = json.loads((DIR/'nov-time-accounting.json').read_bytes())
        sim = json.loads((DIR/'nov-boston-phase.json').read_bytes())
        model = json.loads(FROZEN.read_bytes())
        checked = 0
        for i,d,cells,speed in layout(model):
            rows = sorted((v for v in sim['rows'] if v['i']==i and v['direction']==d),key=lambda v:v['bin'])
            published = report['approaches'][f'{i}-{d}']
            intervals = [published['initial']]
            for mode in ['before','after']:
                obs = [r[mode] for r in rows]
                area = [.3*sum(density[c]*dx for c,dx in cells.items()) for density in sim['density'][mode]]
                stock,residual = 0,0
                for j,v in enumerate(obs):
                    stock += v['count']-v['trips']
                    residual += area[j]-v['delaySeconds']-v['trips']*60/speed
                    check = published['bins'][j][mode]
                    self.assertAlmostEqual(area[j],check['presence'],delta=1e-6)
                    self.assertAlmostEqual(stock,check['unfinished'],delta=1e-6)
                    self.assertAlmostEqual(residual,check['prefixResidual'],delta=1e-6)
                    checked += 1
                with self.subTest(site=i,direction=d,mode=mode):
                    intervals.append(feasible_initial(obs,area,.145*sum(cells.values()),speed))
            self.assertLessEqual(max(a for a,b in intervals),min(b for a,b in intervals)+1e-6)
        self.assertEqual(checked,336)


if __name__=='__main__':
    unittest.main()
