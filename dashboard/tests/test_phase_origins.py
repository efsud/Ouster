"""Independent November network integral, terminal source ranges and wait limits."""
import json
import math
from pathlib import Path
import unittest

try:
    import numpy as np
    from scipy.optimize import linprog
    from scipy.sparse import diags, vstack
except ImportError:
    linprog = None

BASE = Path(__file__).resolve().parents[2]/'data/mgctm'
DIR = BASE/'phase-study-20261214'
FROZEN = BASE/'validation-20261124-20261208T200100/frozen-model.json'


def result(c, **kw):
    x = linprog(c,method='highs',**kw)
    if not x.success:
        raise ValueError(x.message)
    return x.fun


def wait_range(steps,initial,rate,capacity,final):
    # Each row is a conservation constraint. The decision variables
    # are beginning queue stocks and an extra value for the last cut.
    delta = diags([-1,1],[0,1],shape=(steps,steps+1),dtype=float)
    a = vstack((delta,-delta),format='csr')
    b = np.repeat([rate,capacity-rate],steps)
    bounds = [(initial,initial)]+[(0,None)]*(steps-1)+[tuple(final)]
    totals = []
    for sign in (1,-1):
        c = np.r_[sign*np.ones(steps),0]
        totals.append(sign*result(c,A_ub=a,b_ub=b,bounds=bounds))
    return np.array(totals)


@unittest.skipUnless(linprog is not None and (DIR/'nov-source-queues.json').exists(),
                     'Requires SciPy and local November summaries')
class Origins(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.audit = json.loads((DIR/'nov-source-queues.json').read_bytes())
        cls.model = json.loads(FROZEN.read_bytes())
        cls.boston = json.loads((DIR/'nov-boston-phase.json').read_bytes())
        cls.recovered = json.loads((DIR/'nov-boston-combined.json').read_bytes())['sim']['local']

    def test_all_cell_areas_and_terminal_stocks(self):
        factors = {k:[] for k in ['eastLink','westLink','eastSegment','westSegment','side']}
        capacity = self.model['physics']['arterialCapacityVph']/3600
        index = 0
        for site in self.model['geometry']:
            for arm,r in site['approaches'].items():
                if not sum(r['turnCounts']):
                    continue
                direction = {'E':'west','W':'east'}.get(arm)
                speed = r['speed']
                wave = capacity/(.145-capacity/speed) if direction else 4.5
                step = max(15,speed,wave)
                if r['length']>60:
                    cnt = max(1,math.floor((r['length']-60)/step))
                    for _ in range(cnt):
                        factors[direction+'Link'].append((index,(r['length']-60)/cnt*r['groups']['shared']))
                        index += 1
                for lanes in r['groups'].values():
                    count = max(1,math.floor(60/step))
                    for _ in range(count):
                        factors[direction+'Segment' if direction else 'side'].append((index,60/count*lanes))
                        index += 1
        self.assertEqual(index,217)
        for mode in ('before','after'):
            a = self.audit[mode]
            for name,group in factors.items():
                values = [.3*sum(row[i]*length for i,length in group) for row in self.boston['density'][mode]]
                for x,y in zip(values,a['bins'],strict=True):
                    self.assertAlmostEqual(x,y[name],delta=1e-6)
                self.assertAlmostEqual(sum(values)/3600,a['hour'][name],delta=1e-6)
            stats = self.boston['checks'][mode]
            self.assertAlmostEqual(stats['initial']+stats['entered']-stats['exited'],a['road']+a['sources'])
            self.assertAlmostEqual(stats['originBacklog'],a['sources'])
        self.assertAlmostEqual(sum(x['backlog'] for x in self.recovered.values()),self.audit['after']['sources'])

    def test_side_stock_ranges_against_joint_allocation(self):
        keys = list(self.audit['sides'])
        n = len(keys)
        # One terminal reservoir plus one in-segment tagged stock per side.
        eq = np.zeros((n+1,2*n))
        eq[n,:n] = 1
        rhs = [self.recovered[k]['backlog']+self.recovered[k]['volume']-
               self.boston['side']['before'][k]['trips'] for k in keys]
        rhs.append(self.audit['before']['sideEnd'])
        bounds = [(0,None)]*n
        for i,k in enumerate(keys):
            eq[i,i] = eq[i,n+i] = 1
            lanes = self.model['geometry'][int(k[0])]['approaches'][k[1]]['groups']['shared']
            bounds.append((0,lanes*60*.145))
        for i,k in enumerate(keys):
            self.assertAlmostEqual(self.recovered[k]['backlog'],self.audit['sides'][k]['end'])
            for pos,sign in enumerate([1,-1]):
                obj = np.zeros(2*n)
                obj[i] = sign
                opt = sign*result(obj,A_eq=eq,b_eq=rhs,bounds=bounds)
                self.assertAlmostEqual(opt,self.audit['sides'][k]['before'][pos],delta=1e-6)

    def test_source_areas_by_second(self):
        for mode in ('before','after'):
            combined = np.zeros(2)
            for k,r in self.audit['sides'].items():
                arm = self.model['geometry'][int(k[0])]['approaches'][k[1]]
                v = arm['speed']
                cap = arm['groups']['shared']*v*4.5*.145/(4.5+v)
                self.assertAlmostEqual(r['cap'],cap)
                ends = r['before'] if mode=='before' else [r['end']]*2
                combined += wait_range(3600,r['initial'],r['demand']/3600,cap,ends)
            for k,r in self.audit['arterial'].items():
                arm = self.model['geometry'][int(k[0])]['approaches'][k[1]]
                cap = sum(arm['groups'].values())*self.model['physics']['arterialCapacityVph']/3600
                start = self.recovered[k]['backlog']+self.recovered[k]['volume']-r['demand']
                self.assertAlmostEqual(start,r['initial'])
                start = max(0,start)
                for b in r[mode]:
                    self.assertAlmostEqual(b['end'],start+b['arrival']-b['entered'])
                    v = wait_range(300,start,b['arrival']/300,cap,[b['end']]*2)
                    np.testing.assert_allclose(v,b['wait'],atol=1e-5,rtol=0)
                    combined += v
                    start = b['end']
            np.testing.assert_allclose(combined/3600,self.audit[mode]['waiting'],atol=1e-5,rtol=0)


if __name__=='__main__':
    unittest.main()
