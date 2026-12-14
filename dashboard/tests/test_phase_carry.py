"""Optimize within-block arrivals and discharge jointly against four successive minima."""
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


def optimize(blocks, admission, service, fraction, lag, targets, capacity, objective):
    """Independent variables x, y, w, s and I for accepted movement, release,
    ready stock, total through stock and initially available through stock.
    """
    n = len(service)
    a = lil_matrix((2*n+len(blocks), 4*n+1))
    rhs = np.zeros(a.shape[0])
    for i in range(n):
        a[i,n+i] = a[i,2*n+i] = a[n+i,n+i] = a[n+i,3*n+i] = 1
        if i:
            a[i,2*n+i-1] = a[n+i,3*n+i-1] = -1
        else:
            a[0,4*n] = a[n,4*n] = -1
        if i >= lag:
            a[i,i-lag] = -fraction
        a[n+i,i] = -fraction
    for j,b in enumerate(blocks):
        a[2*n+j,10*j:10*(j+1)] = 1
        rhs[2*n+j] = b['feed']
    count = lil_matrix((4,4*n+1))
    for j in range(4):
        count[j,n+300*j:n+300*(j+1)] = -1
    c = np.zeros(4*n+1)
    initial = blocks[0]['initial']
    if objective == 'required':
        c[-1],start = 1,(0,capacity)
    else:
        c[3*n+899],start = (1 if objective=='min' else -1),(initial,initial)
    result = linprog(c, A_eq=a.tocsr(), b_eq=rhs, A_ub=count.tocsr(), b_ub=-np.array(targets),
                     bounds=[(0,x) for x in admission+service]+[(0,None)]*n+[(0,capacity)]*n+[start],
                     options={'primal_feasibility_tolerance':1e-9}, method='highs')
    if result.status == 2:
        return None
    if not result.success:
        raise ValueError(result.message)
    return -result.fun if objective=='max' else result.fun


@unittest.skipUnless(linprog is not None and (BASE/'nov-essex-carry.json').exists(),
                     'Requires local November summaries and SciPy')
class JointStock(unittest.TestCase):
    def test_consecutive_intervals(self):
        data,sim = read('essex-carry'),read('boston-phase')
        passages,signals = read('essex-through')['bins'],read('retained')['originalSignals']
        frozen = json.loads(FIXED.read_bytes())
        essex,plaza = (frozen['geometry'][i]['approaches'] for i in (3,4))
        arm = essex['E']
        share = arm['turnCounts'][0]/sum(arm['turnCounts'])
        rate = frozen['physics']['arterialCapacityVph']/3600
        dx = max(15,arm['speed'],rate/(.145-rate/arm['speed']))
        lag = math.floor((arm['length']-60)/dx)+math.floor(60/dx)
        cap = rate*arm['groups']['shared']
        storage = .145*arm['length']*arm['groups']['shared']
        self.assertAlmostEqual(storage,data['capacity'])
        def expand(i):
            return [s for length,s in signals[i] for _ in range(length)]
        local,upstream = expand(3),expand(4)
        sources = []
        for name,a in plaza.items():
            if 'W' not in a['destinations']:
                continue
            m = a['destinations'].index('W')
            lanes = a['groups'].get(('shared','left','right')[m],a['groups']['shared'])
            q = rate if name=='E' else 4.5*a['speed']*.145/(4.5+a['speed'])
            sources.append((a['phases'][m]-1,q*lanes))
        admission = [min(cap,sum(q for p,q in sources if upstream[t][p]=='G')) for t in range(1200)]
        service = [cap if t>=2 and not 618<=t<622 and all(local[k][1]=='G' for k in range(t-2,t+3))
                   else 0 for t in range(1200)]
        checked = 0
        for mode in ('before','after'):
            blocks = sim['trace'][mode]['3E']['timeline']
            for subset in ('both','continued'):
                expected = data[mode][subset]
                counts = [v['obs'][subset] for v in passages]
                for scope in ('finite','unlimited','isolated'):
                    targets = [0,0,0,counts[-1]] if scope=='isolated' else counts
                    bound = None if scope=='unlimited' else storage
                    for obj in ('min','max'):
                        with self.subTest(mode=mode,subset=subset,scope=scope,objective=obj):
                            value = optimize(blocks,admission,service,share,lag,targets,bound,obj)
                            self.assertEqual(expected[scope]['feasible'],value is not None)
                            if value is not None:
                                self.assertAlmostEqual(expected[scope][obj],value,delta=1e-6)
                            checked += 1
                value = optimize(blocks,admission,service,share,lag,counts,storage,'required')
                self.assertAlmostEqual(value,expected['required'],delta=1e-6)
                checked += 1
        self.assertEqual(checked,28)


if __name__ == '__main__':
    unittest.main()
