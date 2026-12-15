"""Check whether November peak continuity filters retain the same mix of gate crossings."""
from contextlib import ExitStack
import csv
from datetime import datetime
import fcntl
from fractions import Fraction
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_peak_storage import BASE, NY, PEAK, check, load, table
else:
    from sr436_gate_peak_storage import BASE, NY, PEAK, check, load, table

REPORT = 'peak-gate-retention.csv'
KEYS = 'peak site direction gate_m'
FIELDS = ('road','clipped','gap_free','gap_free_clipped','continuous','continuous_clipped',
          'clean','clean_clipped')


def split(r):
    """Separate the old sensor strip classes within the mapped-road sample."""
    keys = ('road','gap_free','continuous','clean')
    check(all(type(r[k]) is int and r[k]>=0 for k in FIELDS))
    outside = tuple(r['clipped' if k=='road' else k+'_clipped'] for k in keys)
    inside = tuple(r[k]-x for k,x in zip(keys,outside))
    for n,g,c,h in (outside,inside):
        check(0<=h<=min(g,c)<=max(g,c)<=n,'Invalid clean subset within a strip class')
    return outside,inside


def later_gap(n,g,c,h):
    """G and C overlap in at least h clean cases. Any excess failed the path gap rule."""
    return max(0,g+c-n-h),min(g,c)-h


def compare(bins):
    check(bins)
    classes = [split(r) for r in bins]
    weights = [min(a[1],b[1]) for a,b in classes]
    total = sum(weights)
    result = dict(common_bins=sum(w>0 for w in weights),weight=total)
    for i,key in enumerate(('outside','inside')):
        parts = [v[i] for v in classes]
        n,g,c,h = map(sum,zip(*parts))
        low,high = map(sum,zip(*(later_gap(*v) for v in parts)))
        check(0<=low<=high<=g-h)
        common = sum(v[1] for w,v in zip(weights,parts) if w)
        # Aggregate exact fractions, preserving a missing denominator.
        weighted = sum(w*Fraction(v[3],v[1]) for w,v in zip(weights,parts) if w)
        values = dict(road=n,eligible=g,passed=h,common=common,
                      rate=Fraction(h,g) if g else None,
                      standardized=weighted/total if total else None,
                      later_gap_low=low,later_gap_high=high)
        result.update({key+'_'+k:v for k,v in values.items()})
    result['difference'] = (result['outside_standardized']-result['inside_standardized']
                            if total else None)
    return result


def results(base=BASE):
    totals = table(base/'peak-continuity.csv',KEYS,56)
    bins = table(base/'peak-continuity-bins.csv',KEYS+' bin',1344)
    seen = set()
    for peak,hour in PEAK.items():
        start = datetime(2026,11,13,hour,tzinfo=NY).timestamp()
        for i in range(7):
            source = load(base/f'continuity-{peak}-{i}.json')
            prior = load(base/f'peak-{peak}-{i}.json')
            site = source['site']
            check(peak==source['peak']==prior['peak'] and prior['start']==start)
            check(source['raw']==prior['raw'] and len(source['directions'])==4)
            lost = set(source['flagged_bins'])
            check(lost=={j for r in source['receipt_gaps'] for j in r['bins']})
            for block in source['directions']:
                d,gate = block['direction'],str(block['gate'])
                key = peak,site,d,gate
                check(key not in seen and d in ('eastbound','westbound') and gate in ('70','10'))
                seen.add(key)
                t = totals[key]
                samples = []
                check(len(block['bins'])==24)
                for j,v in enumerate(block['bins'],1):
                    row = bins[(*key,str(j))]
                    check(row['start_ny']==datetime.fromtimestamp(start+300*(j-1),NY).isoformat())
                    check(int(row['receipt_gap'])==int(j in lost))
                    check(int(row['sensor_breaks'])==dict(source['sensor_breaks']).get(j,0))
                    counts = {k:int(row[k]) for k in FIELDS}
                    check(all(counts[k]==v.get(k,0) for k in FIELDS))
                    check(j not in lost or counts['gap_free']==counts['clean']==0)
                    samples.append(counts)
                for field in FIELDS:
                    check(sum(v[field] for v in samples)==int(t[field])==block['totals'].get(field,0))
                ref = prior['directions'][d][gate]
                check(int(t['road'])==ref['road'] and int(t['clipped'])==ref['outsideOnRoad'])
                yield dict(zip(KEYS.split(),key),**compare(samples))
    check(seen==set(totals))


def flat(row):
    return {k:'' if x is None else str(x) for k,x in row.items()}


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('peaks','continuity','gate-retention'):
            lock = stack.enter_context((base/(name+'.lock')).open('a'))
            mode = fcntl.LOCK_EX if name=='gate-retention' else fcntl.LOCK_SH
            fcntl.flock(lock,mode|fcntl.LOCK_NB)
        rows = [flat(r) for r in results(base)]
        with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
            temp = Path(f.name)
            stack.callback(temp.unlink)
            writer = csv.DictWriter(f,fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        target = base/REPORT
        if target.exists():
            check(target.read_bytes()==temp.read_bytes(),'A different retention report exists')
        else:
            os.link(temp,target)
        return len(rows)


if __name__=='__main__':
    print('Verified peak/site/direction/gate combinations:',save())
