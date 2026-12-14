"""Independent finite-horizon linear programs for the November Essex mass ceilings."""
import json
import math
from pathlib import Path
import unittest

try:
    import numpy as np
    from scipy.optimize import linprog
    from scipy.sparse import lil_matrix
except ImportError:
    linprog = None

DATA = Path(__file__).resolve().parents[2]/'data/mgctm'
BASE = DATA/'phase-study-20261214'
FIXED = DATA/'validation-20261124-20261208T200100/frozen-model.json'


def read(key):
    return json.loads((BASE/f'nov-{key}.json').read_bytes())


def maximum(feed, admission, service, fraction, lag):
    """Choose arrivals within each 10 s block independently of the JS algorithm.

    Decision variables in order: accepted inflow, stable discharge, end stock.
    """
    n = len(service)
    a = lil_matrix((n+len(feed), 3*n))
    rhs = np.zeros(n+len(feed))
    rhs[0] = feed[0]['initial']
    for i in range(n):
        a[i,n+i] = a[i,2*n+i] = 1
        if i:
            a[i,2*n+i-1] = -1
        if i >= lag:
            a[i,i-lag] = -fraction
    for j,block in enumerate(feed):
        a[n+j,10*j:10*(j+1)] = 1
        rhs[n+j] = block['feed']
    result = linprog(np.r_[np.zeros(n),-np.ones(n),np.zeros(n)],
                     A_eq=a.tocsr(), b_eq=rhs, method='highs',
                     bounds=[(0,v) for v in admission+service]+[(0,None)]*n,
                     options={'primal_feasibility_tolerance':1e-9})
    if not result.success:
        raise ValueError(result.message)
    return -result.fun


@unittest.skipUnless(linprog is not None and (BASE/'nov-essex-availability.json').exists(),
                     'Requires SciPy and the local November aggregate checks')
class Availability(unittest.TestCase):
    def test_all_departure_bounds(self):
        result = read('essex-availability')
        sim,signals = read('boston-phase'),read('retained')['originalSignals']
        frozen = json.loads(FIXED.read_bytes())
        essex,plaza = (frozen['geometry'][i]['approaches'] for i in (3,4))
        approach = essex['E']
        through = approach['turnCounts'][0]/sum(approach['turnCounts'])
        rate = frozen['physics']['arterialCapacityVph']/3600
        backward = rate/(.145-rate/approach['speed'])
        min_dx = max(15,approach['speed'],backward)
        lag = math.floor((approach['length']-60)/min_dx)+math.floor(60/min_dx)
        self.assertEqual(lag,result['steps'])
        self.assertAlmostEqual(through,result['share'])
        def expand(i):
            return [s for length,s in signals[i] for _ in range(length)]
        local,upstream = expand(3),expand(4)
        cap = rate*approach['groups']['shared']
        sources = []
        for arm,a in plaza.items():
            if 'W' not in a['destinations']:
                continue
            m = a['destinations'].index('W')
            lanes = a['groups'].get(('shared','left','right')[m], a['groups']['shared'])
            q = rate if arm=='E' else 4.5*a['speed']*.145/(4.5+a['speed'])
            sources.append((a['phases'][m]-1,q*lanes))
        self.assertEqual(len(sources),3)
        checked = 0
        for mode in ('before','after'):
            for scope in ('bins','prefixes'):
                for row in result[mode][scope]:
                    lo,hi = 300*(row['first']-1),300*row['last']
                    feed = sim['trace'][mode]['3E']['timeline'][lo//10:hi//10]
                    self.assertAlmostEqual(row['mass'],feed[0]['initial']+sum(b['feed'] for b in feed))
                    admission = [min(cap,sum(q for p,q in sources if upstream[t][p]=='G')) for t in range(lo,hi)]
                    service = [cap if t>=2 and not 618<=t<622 and
                               all(local[k][1]=='G' for k in range(t-2,t+3)) else 0 for t in range(lo,hi)]
                    for key,fraction,steps in [('stable',through,lag),('noLag',through,0),
                                               ('noTurns',1,lag),('neither',1,0)]:
                        limit = maximum(feed,admission,service,fraction,steps)
                        self.assertAlmostEqual(limit,row[key],delta=1e-6)
                        checked += 1
        self.assertEqual(checked,64)


if __name__ == '__main__':
    unittest.main()
