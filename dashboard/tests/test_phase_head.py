"""Independent check of exterior queue bounds using direct one-second inequalities."""
import json
from pathlib import Path
import unittest

BASE=Path(__file__).resolve().parents[2]/'data/mgctm'
DIR=BASE/'phase-study-20261214'
ARCHIVE=BASE/'validation-20261124-20261208T200100'


def batch(r,c,h,d,n,first,last):
    # Direct lower and upper limits on the queue at the opposite cut.
    change=r*n-h*(n-d)
    largest_gain=r*min(n,d)
    low=max(0,first[0]+n*(r-c),first[0]+change,last[0])
    high=min(last[1],max(first[1]+change,largest_gain))
    return low,high


def independent(q,periods):
    cuts=list(q)
    for i,(r,c,h,d) in enumerate(periods):
        cuts[i+1]=batch(r,c,h,d,300,cuts[i],cuts[i+1])
    for i in reversed(range(len(periods))):
        r,c,h,d=periods[i]
        last=cuts[i+1]
        low=last[0]-r*300
        if last[0]>r*d+1e-6:
            low+=h*(300-d)
        high=last[1]-300*r+min(c*300,h*(300-d))
        cuts[i]=(max(low,cuts[i][0]),min(high,cuts[i][1]))
    ranges=[]
    for i,(r,c,h,d) in enumerate(periods):
        start,end=cuts[i:i+2]
        upper=lower=0
        for t in range(300):
            left=300-t
            _,hi=batch(r,c,h,min(t,d),t,start,(0,1e6))
            # For the lower bound let all available vacant space be in the prefix.
            lo=max(0,start[0]+r*t-min(h*(300-d),c*t),end[0]-r*left)
            if end[0]>r*min(left,d)+1e-6:
                lo=max(lo,end[0]-r*left+h*max(0,left-d))
            hi=min(hi,end[1]-r*left+min(c*left,h*(300-d)))
            assert lo<=hi+1e-6
            lower+=lo
            upper+=hi
        # Independent discrete inequality from q_next² <= (q + r - h + hx)²
        # and x² <= x. No continuous area adjustment is used.
        alt=(2*h*start[1]*d+h*r*d*d+start[1]**2-end[0]**2)/(2*(h-r))
        alt+=((h-r)*300-h*d)/2
        # Alternative bound by treating each reset as a lost fraction of one step.
        area=(h*d*(start[1]+.5*r*d)+.5*(start[1]**2-end[0]**2))/(h-r)
        trap=area+start[1]+.5*(r*d-end[0])
        ranges.append((lower,upper,alt,trap))
    return cuts,ranges


def summarize(use_prior=True):
    model=json.loads((ARCHIVE/'frozen-model.json').read_bytes())
    source=json.loads((DIR/'nov-source-queues.json').read_bytes())
    paired=json.loads((DIR/'nov-boston-phase.json').read_bytes())
    earlier=json.loads((DIR/'nov-external-wait.json').read_bytes())
    expected=json.loads((DIR/'nov-head-density.json').read_bytes())
    for mode in ('before','after'):
        index=0
        for i,site in enumerate(model['geometry']):
            for arm,a in site['approaches'].items():
                turns=a['turnCounts']
                if not sum(turns):
                    continue
                k=str(i)+arm
                speed=a['speed']
                main=arm in 'WE'
                rate=model['physics']['arterialCapacityVph']/3600
                wave=rate/(.145-rate/speed) if main else 4.5
                length=int(60/max(15,speed,wave))
                if a['length']>60:
                    index+=int((a['length']-60)/max(15,speed,wave))
                ids={group:index+length*j for j,group in enumerate(a['groups'])}
                index+=length*len(ids)
                if main and k not in ('0W','6E'):
                    continue
                assert a['length']==60
                group='boundary' if main else 'sides'
                data=source['arterial' if main else 'sides'][k]
                if main:
                    prior=[tuple(y/3600 for y in x['wait']) for x in data[mode]]
                    rates=[x['arrival']/300 for x in data[mode]]
                    base=sum_ranges(prior)
                    limits=[(data['initial'],)*2]+[(x['end'],)*2 for x in data[mode]]
                else:
                    prior=earlier[mode]['sides'][k]['bins']
                    base=earlier[mode]['sides'][k]['waiting']
                    rates=[data['demand']/3600]*12
                    limits=[(data['initial'],)*2]+[(0,data['initial']+data['demand'])]*11
                    limits.append((data['end'],)*2 if mode=='after' else data['before'])
                if not use_prior:
                    prior=[(0,1e8)]*12
                    base=(0,1e8)
                calculated=[]
                for g,col in ids.items():
                    weight=sum(x for m,x in zip(('shared','left','right'),turns)
                               if (m if m in ids else 'shared')==g)/sum(turns)
                    if not weight:
                        continue
                    lanes=a['groups'][g]
                    c=lanes*.145/(1/speed+1/wave)
                    h=lanes*.145*wave
                    pars=[(v*weight,c,h,300*max(0,min(1,z[col]/145)))
                          for v,z in zip(rates,paired['density'][mode])]
                    initial=[(0,v) for _,v in limits] if len(ids)>1 else limits
                    calculated.append(independent(initial,pars))
                bins=[]
                for j,(low,upper) in enumerate(prior):
                    observations=[values[j] for _,values in calculated]
                    mins=sum(x[0] for x in observations)/3600
                    maxes=[sum(min(x[1],x[h]) for x in observations)/3600 for h in (1,2,3)]
                    bins.append((max(low,mins),*[min(upper,x) for x in maxes]))
                hour=[max(base[0],sum(x[0] for x in bins))]+[min(base[1],sum(x[h] for x in bins)) for h in (1,2,3)]
                yield k,mode,expected[mode][group][k],bins,hour
        assert index==217


def sum_ranges(values):
    return tuple(map(sum,zip(*values)))


@unittest.skipUnless((DIR/'nov-head-density.json').exists(),'Requires the local November archive')
class FirstCells(unittest.TestCase):
    def test_density_and_both_time_formulas(self):
        count=0
        for key,mode,item,bins,hour in summarize():
            for b,x in zip([*item['bins'],item['waiting']],[*bins,hour]):
                self.assertAlmostEqual(b[0],x[0],places=6)
                self.assertAlmostEqual(b[1],x[3],places=6)
                self.assertLessEqual(x[0],x[2]+1e-6)
                count+=1
        self.assertEqual(count,390)


    def test_discrete_cross_check_and_information_removed(self):
        values=json.loads((DIR/'nov-external-wait.json').read_bytes())
        for prior in (True,False):
            totals={mode:[values[mode]['road']]*4 for mode in ('before','after')}
            for _,mode,_,_,row in summarize(prior):
                totals[mode]=[a+b for a,b in zip(totals[mode],row)]
            lower=totals['before'][0]
            if prior:
                self.assertGreater(lower-totals['after'][2],9.39)
                self.assertGreater(lower-totals['after'][3],11.4)
                self.assertLess(lower,totals['after'][1])
            else:
                self.assertLess(lower,totals['after'][3])


if __name__=='__main__':
    unittest.main()
