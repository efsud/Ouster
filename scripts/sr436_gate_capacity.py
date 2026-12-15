"""Storage sensitivity of the November gate-balance hypothesis, from local aggregates.

Count pairs are unchanged. No multiplier is chosen for use in the CTM.
"""
from contextlib import ExitStack
import csv
import fcntl
from fractions import Fraction
from itertools import combinations
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_proportion import BASE, PERIODS, check, fits, map_proportion, runs, series, windows
else:
    from sr436_gate_proportion import BASE, PERIODS, check, fits, map_proportion, runs, series, windows

REPORT = 'nov-gate-capacity.csv'
LANE = 87  # tenths of a vehicle equivalent, 60 m at 0.145 per metre


def threshold(groups):
    """Minimum S allowing some common nonnegative multiplier on the 70 m counts.

    Compare every lower bound (X_i-S)/E_i with every upper bound (X_j+S)/E_j.
    For zero entries require S >= X. Work in vehicles throughout this function.
    """
    check(groups, 'No archives')
    rows = [(p, *w) for p,parts in groups.items() for w in windows(parts)]
    if not all(groups.values()):
        return None
    positive = [v for v in rows if v[3]]
    zero = max((v for v in rows if not v[3]), key=lambda v:v[4], default=None)
    numerator, denominator = (zero[4] if zero else 0), 1
    left, right = zero, None
    for a,b in combinations(positive,2):
        diff = a[4]*b[3]-b[4]*a[3]
        total = a[3]+b[3]
        if abs(diff)*denominator > numerator*total:
            numerator,denominator = abs(diff),total
            left,right = (a,b) if diff > 0 else (b,a)
    minimum = Fraction(numerator,denominator)
    original = max(abs(v[4]-v[3]) for v in rows)
    check(0 <= minimum <= original)
    # Verify the intersection is nonempty and prefix stocks can fit at the threshold.
    lo = max([Fraction(0)]+[(r[4]-minimum)/r[3] for r in positive])
    check(all(lo <= (r[4]+minimum)/r[3] for r in positive))
    check(fits(groups,10*minimum,lo) and fits(groups,10*original,Fraction(1)))
    if right is not None:
        check(lo == (right[4]+minimum)/right[3] == (left[4]-minimum)/left[3])
    elif minimum:
        check(left[3] == 0 and left[4] == minimum)
    return dict(minimum=minimum, unchanged=original, left=left, right=right, windows=len(rows))


def results(base=BASE, verified=None):
    prior = map_proportion(base) if verified is None else verified
    sources = {}
    for p,site,d,cap,rows in series(base):
        group = sources.setdefault((site,d),{})
        check(p in PERIODS and p not in group)
        group[p] = cap,rows
    check(len(sources)==14 and sources.keys()==prior.keys(), 'Missing November factors')
    for (site,d),group in sources.items():
        check(set(group)==set(PERIODS))
        cap, = {v[0] for v in group.values()}
        check(cap > 0 and cap % LANE == 0)
        earlier = {}
        for mask in ('timing','guard'):
            parts = {p:runs(group[p][1],p,mask=='guard') for p in PERIODS}
            separate = []
            for key in (*PERIODS,'all'):
                ref = prior[site,d][mask][key]
                r = threshold(parts if key=='all' else {key:parts[key]})
                check((r is None)==(ref['status']=='unsupported'))
                if r is None:
                    continue
                check(r['windows']==ref['windows'])
                check((10*r['minimum']<=cap)==(ref['status']=='compatible'))
                check((10*r['unchanged']<=cap)==ref['unity'])
                if mask=='timing':
                    earlier[key]=r
                else:
                    check(all(r[k]<=earlier[key][k] for k in ('minimum','unchanged')))
                if key=='all':
                    check(r['unchanged']==max(x['unchanged'] for x in separate))
                    check(r['minimum']>=max(x['minimum'] for x in separate))
                else:
                    separate.append(r)
                yield dict(site=site,direction=d,mask=mask,archive=key,bins=ref['bins'],
                           capacity=cap/10,extra_capacity=(cap+LANE)/10,
                           fits_extra=10*r['minimum']<=cap+LANE,**r)


def flat(r):
    out = {k:str(v) for k,v in r.items() if k not in ('left','right')}
    for name in ('left','right'):
        for k,v in zip(('period','first','last','entries','downstream'),r[name] or ['']*5):
            out[name+'_'+k]=str(v)
    return out


def attach_capacity(base, factors):
    """Optional enhancement to the existing factor rows, with no raw observations."""
    file = base/REPORT
    if not file.exists():
        return
    records = list(results(base,factors))
    with file.open(newline='') as f:
        check(list(csv.DictReader(f))==[flat(v) for v in records], 'Storage evidence differs')
    for r in records:
        row = factors[r['site'],r['direction']][r['mask']][r['archive']]
        v = r['minimum']
        row['storageTest'] = dict(minimum=[v.numerator,v.denominator], unchanged=r['unchanged'],
                                  extra=r['extra_capacity'], possible=r['fits_extra'])


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage','gate-proportion','gate-capacity'):
            f = stack.enter_context((base/(name+'.lock')).open('a'))
            mode = fcntl.LOCK_EX if name=='gate-capacity' else fcntl.LOCK_SH
            fcntl.flock(f,mode | fcntl.LOCK_NB)
        records = [flat(r) for r in results(base)]
        check(records, 'No supported November rows')
        with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
            temp = Path(f.name)
            stack.callback(temp.unlink)
            writer = csv.DictWriter(f,fieldnames=list(records[0]))
            writer.writeheader()
            writer.writerows(records)
        target = base/REPORT
        if target.exists():
            check(target.read_bytes()==temp.read_bytes(), 'Existing sensitivity report differs')
        else:
            os.link(temp,target)
        return len(records)


if __name__=='__main__':
    print('Verified November gate storage thresholds:',save())
