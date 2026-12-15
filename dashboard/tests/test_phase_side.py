"""Check the three-movement service bound with an independent primal program."""
import json
import unittest
from pathlib import Path

try:
    from scipy.optimize import linprog
    from scipy.sparse import coo_matrix
except ImportError:
    linprog = None

BASE = Path(__file__).resolve().parents[2]/'data/mgctm'
DIR = BASE/'phase-study-20261214'
ARCHIVE = BASE/'validation-20261124-20261208T200100'


def maximum(opportunities,n,rate,initial,mix,lag,capacity):
    # Decision variables are departures per movement in each run of constant
    # availability. Uniform departures within a run respect all intermediate
    # stocks because arrivals are uniform after the initial batch.
    starts = [t for t in range(lag,n) if t==lag or opportunities[t]!=opportunities[t-1]]
    if not starts:
        return 0
    row,col,rhs = [],[],[]
    served = [[],[],[]]
    size = 0
    for t,u in zip(starts,starts[1:]+[n]):
        if not opportunities[t]:
            continue
        for m in opportunities[t]:
            row.append(len(rhs))
            col.append(size)
            served[m].append(size)
            size+=1
        rhs.append((u-t)*capacity)
        for m in opportunities[t]:
            row.extend([len(rhs)]*len(served[m]))
            col.extend(served[m])
            rhs.append(mix[m]*(initial+(u-lag)*rate))
    if size==0:
        return 0
    a = coo_matrix(([1]*len(row),(row,col)),shape=(len(rhs),size)).tocsr()
    x = linprog([-1]*size,A_ub=a,b_ub=rhs,method='highs')
    if not x.success:
        raise ValueError(x.message)
    return -x.fun


@unittest.skipUnless(linprog is not None and (DIR/'nov-side-service.json').exists(),
                     'Requires SciPy and November reports')
class SideService(unittest.TestCase):
    def test_shared_stop_with_concurrent_green(self):
        self.assertEqual(maximum([(0,1)]*3,3,2,0,[.5,.5,0],0,1),3)
        self.assertEqual(maximum([(0,),(),()],3,1,0,[1,0,0],1,1),0)

    def test_all_time_cuts(self):
        out = json.loads((DIR/'nov-side-service.json').read_bytes())
        signals = json.loads((DIR/'nov-signals.json').read_bytes())
        rec = json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
        local = json.loads((DIR/'nov-boston-combined.json').read_bytes())['sim']['local']
        frozen = json.loads((ARCHIVE/'frozen-model.json').read_bytes())
        total = 0
        for key,r in out['sides'].items():
            i = int(key[0])
            a = frozen['geometry'][i]['approaches'][key[1]]
            mix = [x/sum(a['turnCounts']) for x in a['turnCounts']]
            lanes,speed = a['groups']['shared'],a['speed']
            cap = .145*lanes/(1/speed+1/4.5)
            lag = int(a['length']/max(speed,15,4.5))
            demand = sum(rec['movementCounts'][key])
            warm = max(0,local[key]['volume']+local[key]['backlog']-demand)
            for mode,site in [('before',rec['network']['sites'][i]),('after',signals['sites'][i])]:
                for scenario,colors in [('replay','G'),('optimistic','G?')]:
                    slots = [tuple(m for m,p in enumerate(a['phases']) if mix[m] and state[p-1] in colors)
                             for seconds,state in site['replay'] for _ in range(seconds)]
                    self.assertEqual(len(slots),3600)
                    for t in [620,*range(300,3601,300)]:
                        record = r[mode][scenario][str(t)]
                        service = maximum(slots,t,demand/3600,warm,mix,lag,cap)
                        need = warm+demand*t/3600
                        self.assertAlmostEqual(record['required'],need)
                        self.assertEqual(record['green'],sum(bool(x) for x in slots[:t]))
                        self.assertAlmostEqual(record['remaining'],need-service,places=6)
                        self.assertAlmostEqual(record['external'],max(0,need-service-.145*lanes*60),places=6)
                        total+=1
        self.assertEqual(total,676)


if __name__=='__main__':
    unittest.main()
