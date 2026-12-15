"""Independent allocation of 12 source waiting amounts and a separate cell index."""
import json
import unittest
from pathlib import Path

BASE=Path(__file__).resolve().parents[2]/'data/mgctm'
DIR=BASE/'phase-study-20261214'
ARCHIVE=BASE/'validation-20261124-20261208T200100'


def allocate(row,indices,maximum):
    # Start all bins at their minimum. For the minimum within the selected
    # window, fill the complement first. Reverse the order for the maximum.
    x=[r[0] for r in row['bins']]
    need=row['waiting'][int(maximum)]-sum(x)
    order=sorted(range(12),key=lambda i:(i in indices)!=maximum)
    for j in order:
        add=min(max(0,need),row['bins'][j][1]-x[j])
        x[j]+=add
        need-=add
    if abs(need)>1e-6:
        raise ValueError('Cannot attain requested hour endpoint')
    return sum(x[j] for j in indices)


def sections(model):
    groups={}
    offset=0
    for i,site in enumerate(model['geometry']):
        for arm,a in site['approaches'].items():
            if not sum(a['turnCounts']):
                continue
            q=model['physics']['arterialCapacityVph']/3600
            wave=q/(.145-q/a['speed']) if arm in 'WE' else 4.5
            dx=max(15,a['speed'],wave)
            cells=[]
            stretches=[(60,lanes) for lanes in a['groups'].values()]
            if a['length']>60:
                lanes=a['linkLanes'] if model['physics'].get('inventoryLinks') and a.get('linkLanes') else a['groups']['shared']
                stretches.insert(0,(a['length']-60,lanes))
            for length,lanes in stretches:
                count=max(1,int(length/dx))
                for _ in range(count):
                    cells.append((offset,length*lanes/(count*1000)))
                    offset+=1
            groups[str(i)+arm]=cells
    return groups,offset


@unittest.skipUnless((DIR/'nov-time-use.json').exists(),'Local November replay summaries')
class TimeUse(unittest.TestCase):
    def test_all_windows(self):
        out=json.loads((DIR/'nov-time-use.json').read_bytes())['windows']
        heads=json.loads((DIR/'nov-head-density.json').read_bytes())
        paired=json.loads((DIR/'nov-boston-phase.json').read_bytes())
        model=json.loads((ARCHIVE/'frozen-model.json').read_bytes())
        groups,n=sections(model)
        self.assertEqual((len(groups),n,len(out)),(27,217,78))
        checked=0
        for lo in range(12):
            for hi in range(lo+1,13):
                window=out[f'{lo}-{hi}']
                selected=range(lo,hi)
                for mode,other in [('before','after'),('after','before')]:
                    sources={**heads[mode]['sides'],**heads[mode]['boundary']}
                    inside,exterior={},{}
                    for key,cells in groups.items():
                        inside[key]=sum(paired['density'][mode][j][c]*factor*300
                                        for j in selected for c,factor in cells)/3600
                        exterior[key]=[allocate(sources[key],selected,opt) if key in sources else 0
                                       for opt in (False,True)]
                    for key,v in window.items():
                        filter_arms={'all':'WENS','side':'NS','eastbound':'W','westbound':'E'}.get(key)
                        members=[k for k in groups if k[1] in filter_arms] if filter_arms else [key]
                        for i in (0,1):
                            value=sum(inside[k]+exterior[k][i] for k in members)
                            self.assertAlmostEqual(value,v[mode][i],places=7)
                            if mode=='before':
                                self.assertAlmostEqual(v['saved'][i],value-v[other][1-i],places=7)
                                self.assertAlmostEqual(v['saved'][i],v['road']+v['wait'][i],places=7)
                        checked+=1
        self.assertEqual(checked,4836)


if __name__=='__main__':
    unittest.main()
