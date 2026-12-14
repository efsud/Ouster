"""Independent optimizations over unknown second-by-second Plaza receiving rates."""
import json
import math
from pathlib import Path
import unittest

try:
    import numpy as np
    from scipy.optimize import Bounds, LinearConstraint, milp
except ImportError:
    milp = None

BASE = Path(__file__).resolve().parents[2]/'data/mgctm'
DIR = BASE/'phase-study-20261214'
FROZEN = BASE/'validation-20261124-20261208T200100/frozen-model.json'


def solve(before, after, count, storage, cap, rate):
    # Per second, assign stock to each old link cell, flow R the first
    # cell can receive, recovered admitted flow F, and indicator z for F > R.
    # Unknown order is interchangeable. Put the high-stock seconds first.
    size = 10*(count+3)
    s = np.arange(10*count).reshape(10,count)
    r,f,z = np.arange(10*count,size).reshape(3,10)
    bounds = Bounds(np.zeros(size),np.repeat([storage,cap,cap,1],[10*count,10,10,10]))
    rules = []

    def add(coef,low=-np.inf,high=np.inf):
        row = np.zeros(size)
        for ix,v in coef:
            row[ix] = v
        rules.append(LinearConstraint(row,low,high))

    total = 10*count*storage*before['linkPct']/100
    add([(s,1)],total,total)
    add([(f,1)],after['feed'],after['feed'])
    add([(r,1)],before['feed'])
    for i in range(10):
        cut = .99*count*storage
        if i < before['jamSeconds']:
            add([(s[i],1)],low=cut)
        else:
            add([(s[i],1)],high=cut)
        add([(s[i,0],rate),(r[i],1)],high=rate*storage)
        add([(f[i],1),(r[i],-1),(z[i],-cap)],high=0)
    obj = np.zeros(size)
    obj[r] = -1
    hi = milp(obj,bounds=bounds,constraints=rules)
    obj[:] = 0
    obj[z] = 1
    lo = milp(obj,integrality=obj,bounds=bounds,constraints=rules,
              options={'mip_rel_gap':0})
    if not hi.success or not lo.success:
        raise ValueError((hi.message,lo.message))
    return -hi.fun,lo.fun


@unittest.skipUnless(milp is not None and (DIR/'nov-plaza-supply.json').exists(),
                     'Requires SciPy and archived November aggregates')
class Plaza(unittest.TestCase):
    def test_optimizations_and_transfer(self):
        model = json.loads(FROZEN.read_bytes())
        sim = json.loads((DIR/'nov-boston-phase.json').read_bytes())
        data = json.loads((DIR/'nov-plaza-supply.json').read_bytes())
        sig = json.loads((DIR/'nov-retained.json').read_bytes())['originalSignals'][4]
        clock = [c for n,c in sig for _ in range(n)]
        arm = model['geometry'][3]['approaches']['E']
        lanes,speed = arm['groups']['shared'],arm['speed']
        q = model['physics']['arterialCapacityVph']/3600
        wave = q/(.145-q/speed)
        length = arm['length']-60
        count = math.floor(length/max(15,speed,wave))
        dx = length/count
        a,b = (sim['trace'][k]['3E']['timeline'] for k in ('before','after'))
        records = [j for j in range(120) if abs(a[j]['feed']-b[j]['feed'])>1e-7]
        self.assertEqual(records,list(range(61,73)))
        for j,row in zip(records,data['blocks'],strict=True):
            self.assertEqual(row['lo'],10*j)
            self.assertTrue(all(c[1]=='G' and c[6]!='G' and c[7]!='G' for c in clock[j*10:j*10+10]))
            hi,lo = solve(a[j],b[j],count,dx*.145*lanes,q*lanes,wave/dx)
            self.assertAlmostEqual(hi,row['ceiling'],delta=1e-6)
            self.assertAlmostEqual(lo,row['seconds'],delta=1e-6)
        base,trial = (sim['density'][k][2] for k in ('before','after'))
        r, = (v for v in sim['rows'] if v['bin']==3 and v['i']==4 and v['direction']=='westbound')
        # Three archived 20 m Plaza stop cells, five lanes. Check the change
        # in occupancy-time separately from the completed-trip excess time.
        area = sum((base[i]-trial[i])*300*20*5/1000 for i in (132,133,134))
        delay = sum(sign*r[k]['delay']*r[k]['trips'] for sign,k in ((1,'before'),(-1,'after')))
        self.assertAlmostEqual(area,delay,delta=1e-6)
        self.assertAlmostEqual(area,data['timeChange'],delta=1e-6)


if __name__ == '__main__':
    unittest.main()
