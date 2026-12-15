"""Overlap bounds from Nov 24 aggregate tables only. Never join local IDs.

Each incomplete downstream key appears once per site. Movement groups and
downstream bins partition those same events on two different axes. We know
their margins, not their joint cells. All ranges are logical outer bounds.
"""
from collections import Counter
from contextlib import ExitStack
import csv
import fcntl
import io
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

BASE=Path(__file__).resolve().parents[1]/'data/mgctm/gates-20261214'
FIELDS=('incomplete','absent','continuous','shared','noPrior','absentNoPrior','timing','longGap')
RANGES=('unlisted','timedContinuous','timedUnlisted','timedAbsent')


def require(ok):
    if not ok:
        raise ValueError('Inconsistent November gate margins')


def margins(row):
    """The key can occur in the entry list anywhere within the hour."""
    def get(k):
        n=row.get(k,0)
        require(type(n) is int and n>=0)
        return n
    n=get('missing')
    absent=get('no_above70')
    require(get('no_above70_no_entry')==absent)
    require(get('raw_entry_pair')+get('above_no_pair')+absent==n)
    require(get('raw_continuous')+get('raw_pair')==get('raw_entry_pair'))
    require(sum(get(k) for k in row if k.startswith('reason_'))==n)
    require(get('no_prior')==get('reason_no_prior_sample'))
    return dict(incomplete=n,absent=absent,continuous=get('raw_continuous'),
                shared=get('sample_entry_key'),noPrior=get('no_prior'),
                absentNoPrior=get('no_above70_no_prior'),timing=get('reason_clock_or_receipt'),
                longGap=get('reason_gap_over_3s'))


def limits(v):
    """Bound entry overlap and earlier timing flags without independence.

    In the complement of the no-upstream set both raw-continuous and shared
    keys can occur. A timing flag is possible only with a previous sample.
    """
    n,a,c,e,q,h,t,g=(v[k] for k in FIELDS)
    require(all(type(v[k]) is int and v[k]>=0 for k in FIELDS))
    u=n-a
    require(0<=h<=min(a,q) and q-h<=u and max(c,e)<=u and t+g<=n-q)
    # T uses the existing clock_or_receipt label only. Gaps above 3 seconds
    # were classified first and are deliberately a separate category.
    low=max(0,t-(a-h))
    high=min(t,u-(q-h))
    require(low<=high)
    left=max(0,c-e)
    right=min(c,u-e)
    return v | dict(unlisted=[left,right],
                    timedContinuous=[max(0,c+low-u),min(c,high)],
                    timedUnlisted=[max(0,left+low-u),min(right,high)],
                    timedAbsent=[t-high,t-low])


def combine(groups):
    """Sum disjoint cohorts. Do not combine movement and bin totals as events."""
    require(bool(groups))
    r={k:sum(v[k] for v in groups) for k in FIELDS}
    for k in RANGES:
        r[k]=[sum(v[k][j] for v in groups) for j in (0,1)]
    return r


def constrain(group,partition,hour):
    """The complementary groups must be able to reach the same hourly range."""
    out=group.copy()
    for k in RANGES:
        lo,hi=group[k]
        bound=[max(lo,hour[k][0]-(partition[k][1]-hi)),
               min(hi,hour[k][1]-(partition[k][0]-lo))]
        require(0<=bound[0]<=bound[1])
        out[k]=bound
    return out


def overlap(obs,flags):
    require(len(flags)==len(obs['rows'])==12 and all(type(x) is bool for x in flags))
    require(set(obs['by_movement']) <= {'through','other','unknown'})
    hour=limits(margins(obs['total']))
    bins=[limits(margins(v)) for v in obs['rows']]
    movement={k:limits(margins(v)) for k,v in obs['by_movement'].items()}
    by_time,by_move=combine(bins),combine(list(movement.values()))
    require(all(hour[k]==by_time[k]==by_move[k] for k in FIELDS))
    for k in RANGES:
        low=max(hour[k][0],by_time[k][0],by_move[k][0])
        high=min(hour[k][1],by_time[k][1],by_move[k][1])
        require(low<=high)
        hour[k]=[low,high]
    groups={}
    for flagged,label in [(False,'clear'),(True,'flagged')]:
        items=[v for v,f in zip(bins,flags) if f==flagged]
        if items:
            groups[label]=constrain(combine(items),by_time,hour) | dict(nBins=len(items))
    return dict(hour=hour,groups=groups,
                bins=[constrain(v,by_time,hour) | dict(flagged=f) for v,f in zip(bins,flags)],
                movement={k:constrain(v,by_move,hour) for k,v in movement.items()})


def for_site(obs,clock,reference):
    """Confirm the same denominator and 10 m gate bins as the local map."""
    flags=[]
    require(len(reference)==12)
    for i,(v,r) in enumerate(zip(obs['rows'],reference,strict=True),1):
        z=clock[obs['site'],'westbound',str(i)]
        require(int(z['corrected_stops'])==r['stop'] and int(z['corrected_complete'])==r['n'])
        require(r['stop']-r['n']==v['missing'])
        bits=[z[k] for k in ('delivery_gap','sensor_break')]
        require(set(bits)<={'False','True'})
        flags.append('True' in bits)
    return overlap(obs,flags)


def flattened(site,results):
    groups=[('hour','all',results['hour'])]
    groups.extend(('bin',str(i),v) for i,v in enumerate(results['bins'],1))
    groups.extend(('movement',key,v) for key,v in results['movement'].items())
    groups.extend(('clock',key,v) for key,v in results['groups'].items())
    for dimension,group,v in groups:
        row=dict(site=site,dimension=dimension,group=group,flagged=v.get('flagged',''),
                 n_bins=v.get('nBins',''))
        row.update({k:v[k] for k in FIELDS})
        for k in RANGES:
            row[k+'_min'],row[k+'_max']=v[k]
        yield row


def main():
    os.umask(0o077)
    with ExitStack() as stack:
        for name in ('gate-view','wb-reach','gate-clock','overlap'):
            handle=stack.enter_context((BASE/(name+'.lock')).open('a'))
            fcntl.flock(handle,(fcntl.LOCK_EX if name=='overlap' else fcntl.LOCK_SH)|fcntl.LOCK_NB)
        with (BASE/'clock-intervals.csv').open(newline='') as f:
            source=list(csv.DictReader(f))
        clock={(v['site'],v['direction'],v['bin']):v for v in source}
        require(len(clock)==len(source)==168)
        page=BASE.parents[2]/'dashboard/static/florida-simulation-gate-audit.local.json'
        report=json.loads(page.read_bytes())
        rows=[]
        for i in (0,2,3,4,5,6):
            obs=json.loads((BASE/f'nov-wb-reach-{i}.json').read_bytes())
            site=report['periods']['nov']['sites'][i]
            require(report['geometry'][i]['name']==obs['site'] and site['raw']==obs['raw'])
            group=for_site(obs,clock,site['directions']['westbound']['road']['rows'])
            rows.extend(flattened(obs['site'],group))
            print(obs['site'],group['hour'])
        buffer=io.StringIO(newline='')
        writer=csv.DictWriter(buffer,fieldnames=list(rows[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)
        dest=BASE/'nov-wb-overlap.csv'
        if dest.exists():
            require(dest.read_text()==buffer.getvalue())
        else:
            with NamedTemporaryFile(mode='w',dir=BASE,delete=False) as f:
                f.write(buffer.getvalue())
            Path(f.name).replace(dest)


if __name__=='__main__':
    main()
