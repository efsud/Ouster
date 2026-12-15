"""Can one anomalous November interval account for inconsistent relative gate counts?"""
from contextlib import ExitStack
import csv
import fcntl
from fractions import Fraction
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_capacity import BASE, LANE, PERIODS, attach_capacity, check, map_proportion, runs, series, windows
else:
    from sr436_gate_capacity import BASE, LANE, PERIODS, attach_capacity, check, map_proportion, runs, series, windows

REPORT = 'nov-gate-influence.csv'


def verdict(rows, capacity):
    """Constant nonnegative entry multiplier and unchanged-count checks."""
    check(rows and type(capacity) is int and capacity>=0)
    lower,upper = Fraction(0),None
    unity = True
    for _,_,_,e,x in rows:
        unity &= 10*abs(e-x) <= capacity
        if not e:
            if 10*x>capacity:
                return 'conflict',False
            continue
        lower = max(lower,Fraction(10*x-capacity,10*e))
        high = Fraction(10*x+capacity,10*e)
        upper = high if upper is None else min(upper,high)
        if lower>upper:
            return 'conflict',False
    return 'possible',unity


def cases(parts, cap):
    """A cut discards exactly those contiguous windows containing the removed bin."""
    check(set(parts)==set(PERIODS))
    all_windows = [(p,*w) for p in PERIODS for w in windows(parts[p])]
    singles = [(p,i) for p,i,j,e,x in all_windows if i==j]
    omissions = [('full',None,None)]+[('period',p,None) for p in PERIODS]
    omissions.extend(('bin',p,i) for p,i in singles)
    for kind,archive,number in omissions:
        active = [r for r in all_windows if r[0]!=archive or
                  (number is not None and not r[1]<=number<=r[2])]
        wanted = set(PERIODS)-({archive} if kind=='period' else set())
        supported = {r[0] for r in active}==wanted
        row = dict(kind=kind,omitted=archive,bin=number,bins=sum(a==b for _,a,b,_,_ in active),
                   windows=len(active))
        for name,capacity in [('current',cap),('extra',cap+LANE)]:
            status,unity = verdict(active,capacity) if supported else ('unsupported',None)
            row[name],row[name+'_unchanged'] = status,unity
        check(row['current']!='possible' or row['extra']=='possible')
        check(not row['current_unchanged'] or row['extra_unchanged'])
        yield row


def results(base=BASE, prior=None):
    if prior is None:
        prior = map_proportion(base)
        attach_capacity(base,prior)
    sites = {}
    for period,site,direction,cap,rows in series(base):
        group = sites.setdefault((site,direction),{})
        check(period not in group)
        group[period] = cap,rows
    check(len(sites)==14 and sites.keys()==prior.keys())
    for (site,direction),group in sites.items():
        cap, = {q for q,_ in group.values()}
        for mask in ('timing','guard'):
            ref = prior[site,direction][mask]['all']
            parts = {p:runs(r,p,mask=='guard') for p,(_,r) in group.items()}
            for item in cases(parts,cap):
                if item['kind']=='full':
                    full = item
                    check(full['bins']==ref['bins'] and full['windows']==ref['windows'])
                    if ref['status']=='unsupported':
                        check(full['current']=='unsupported')
                    else:
                        check((full['current']=='possible')==(ref['status']=='compatible'))
                        check(full['current_unchanged']==ref['unity'])
                        check('storageTest' in ref, 'Run sr436_gate_capacity.py first')
                        check((full['extra']=='possible')==ref['storageTest']['possible'])
                elif item['current']!='unsupported':
                    for k in ('current','extra'):
                        check(full[k]!='possible' or item[k]=='possible')
                        check(not full[k+'_unchanged'] or item[k+'_unchanged'])
                yield dict(site=site,direction=direction,mask=mask,capacity=cap/10,**item)


def flat(row):
    return {k:'' if v is None else str(v) for k,v in row.items()}


def attach_influence(base, prior):
    file = base/REPORT
    if not file.exists() or not (base/'nov-gate-capacity.csv').exists():
        return
    records = list(results(base,prior))
    with file.open(newline='') as f:
        check(list(csv.DictReader(f))==[flat(r) for r in records], 'Different omission evidence')
    for r in records:
        ref = prior[r['site'],r['direction']][r['mask']]['all']
        if ref['status']=='unsupported':
            continue
        if r['kind']=='full':
            ref['influence'] = dict(usable=0,unsupported=0,current=0,extra=0,periods={})
            continue
        item = ref['influence']
        if r['kind']=='bin':
            if r['current']=='unsupported':
                item['unsupported']+=1
                continue
            item['usable']+=1
            for k in ('current','extra'):
                item[k]+=int(r[k]=='conflict')
        elif r['kind']=='period':
            item['periods'][r['omitted']]=[r['current'],r['extra']]


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage','gate-proportion','gate-capacity','gate-influence'):
            f = stack.enter_context((base/(name+'.lock')).open('a'))
            fcntl.flock(f,(fcntl.LOCK_EX if name=='gate-influence' else fcntl.LOCK_SH)|fcntl.LOCK_NB)
        rows = [flat(r) for r in results(base)]
        with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
            temp = Path(f.name)
            stack.callback(temp.unlink)
            writer = csv.DictWriter(f,fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        target = base/REPORT
        if target.exists():
            check(target.read_bytes()==temp.read_bytes(), 'Existing influence report differs')
        else:
            os.link(temp,target)
        return len(rows)


if __name__=='__main__':
    print('Verified archived November comparison groups:',save())
