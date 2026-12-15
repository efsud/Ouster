"""Independently bound waiting by optimizing second-level flows and outside stocks."""
from pathlib import Path
import json
import unittest

try:
    from scipy.optimize import linprog
    from scipy.sparse import coo_matrix
    import numpy as np
except ImportError:
    linprog = None

BASE = Path(__file__).resolve().parents[2]/'data/mgctm'
DIR = BASE/'phase-study-20261214'
ARCHIVE = BASE/'validation-20261124-20261208T200100'


def bounds(slots,mix,initial,rate,cap,lag,storage,finish,trips,travel,area):
    # Variables Q(0)..Q(T), then cumulative exits by movement. Only create
    # a new exit variable when that particular movement has green.
    n = len(slots)
    count = n+1
    limits = [(initial,initial)]+[(0,None)]*(n-1)+[finish]
    prev = [None]*len(mix)
    rows,cols,coef,rhs = [],[],[],[]

    def add(items,target):
        for col,value in items:
            if col is not None:
                rows.append(len(rhs))
                cols.append(col)
                coef.append(value)
        rhs.append(target)

    chunk,full = [],[]
    mass = lambda t: initial+rate*t
    size = n//len(area)
    for t in range(n+1):
        # External plus newly admitted mass still inside equals supply minus exits.
        group = [(t,1)]+[(j,1) for j in prev if j is not None]
        add(group,mass(t))
        add([(j,-1) for j,_ in group],storage-mass(t))
        if t==n:
            break
        full.extend(group)
        chunk.extend(group)
        if (t+1)%size==0:
            j = t//size
            add([(col,-1) for col,_ in chunk],area[j]-sum(map(mass,range(t+1-size,t+1))))
            chunk=[]
        add([(t+1,1),(t,-1)],rate)
        add([(t,1),(t+1,-1)],cap-rate)
        change=[]
        for m in slots[t]:
            # Releases into the earliest stop buffer precede the discharge.
            limit = mix[m]*mass(t+1-lag) if t>=lag else 0
            limits.append((0,limit))
            change.extend([(count,1),(prev[m],-1)])
            add([(prev[m],1),(count,-1)],0)
            prev[m]=count
            count+=1
        if change:
            add(change,cap)

    # Total tagged on-road vehicle-time includes all completed travel.
    add(full,sum(map(mass,range(n)))-travel)
    add([(i,1) for i in prev],trips)
    add([(i,-1) for i in prev],-trips)
    a = coo_matrix((coef,(rows,cols)),shape=(len(rhs),count)).tocsr()
    c = np.zeros(count)
    c[:n]=1
    answers=[]
    for sign in (1,-1):
        result = linprog(sign*c,A_ub=a,b_ub=rhs,bounds=limits,method='highs')
        if not result.success:
            raise ValueError(result.message)
        answers.append(sign*result.fun)
    return answers


def rows():
    out = json.loads((DIR/'nov-external-wait.json').read_bytes())
    origins = json.loads((DIR/'nov-source-queues.json').read_bytes())
    b = json.loads((DIR/'nov-boston-phase.json').read_bytes())
    sig = json.loads((DIR/'nov-signals.json').read_bytes())
    rec = json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
    model = json.loads((ARCHIVE/'frozen-model.json').read_bytes())
    index = 0
    for i,site in enumerate(model['geometry']):
        for arm,a in site['approaches'].items():
            if not sum(a['turnCounts']):
                continue
            speed = a['speed']
            q = model['physics']['arterialCapacityVph']/3600
            wave = q/(.145-q/speed) if arm in 'WE' else 4.5
            step = max(15,wave,speed)
            if a['length']>60:
                index+=max(1,int((a['length']-60)/step))
            length = int(60/step)
            start=index
            index+=length*len(a['groups'])
            if arm in 'WE':
                continue
            k = str(i)+arm
            mix = [x/sum(a['turnCounts']) for x in a['turnCounts']]
            lanes=a['groups']['shared']
            cap=.145*lanes/(1/4.5+1/speed)
            rate=sum(rec['movementCounts'][k])/3600
            p=origins['sides'][k]
            for mode,clock in [('before',rec['network']['sites'][i]),('after',sig['sites'][i])]:
                slots=[tuple(m for m,j in enumerate(a['phases']) if mix[m] and state[j-1]=='G')
                       for seconds,state in clock['replay'] for _ in range(seconds)]
                area=[sum(z[start:index])*lanes*60/length*300/1000 for z in b['density'][mode]]
                r=b['side'][mode][k]
                end=p['before'] if mode=='before' else [p['end']]*2
                values=bounds(slots,mix,p['initial'],rate,cap,length,60*.145*lanes,end,
                              r['trips'],r['delaySeconds']+r['trips']*60/speed,area)
                yield k,mode,out[mode]['sides'][k]['waiting'],[x/3600 for x in values]


@unittest.skipUnless(linprog is not None and (DIR/'nov-external-wait.json').exists(),
                     'Requires SciPy and local November evidence')
class Waiting(unittest.TestCase):
    def test_flow_extrema_inside_browser_bounds(self):
        tested=0
        for k,mode,reported,values in rows():
            self.assertLessEqual(reported[0],values[0]+1e-6,(k,mode,reported,values))
            self.assertGreaterEqual(reported[1]+1e-6,values[1],(k,mode,reported,values))
            tested+=2
        self.assertEqual(tested,52)

    def test_no_green(self):
        self.assertEqual(bounds([()]*4,[1],0,1,2,1,2,(4,4),0,0,[0,0]),[6,6])


if __name__=='__main__':
    unittest.main()
