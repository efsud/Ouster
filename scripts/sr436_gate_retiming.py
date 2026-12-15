"""Would free reassignment within intact November blocks reconcile gate totals?"""
from contextlib import ExitStack
import csv
import fcntl
from fractions import Fraction
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_capacity import (BASE, LANE, PERIODS, attach_capacity, check,
                                      flat, map_proportion, runs, series, threshold, windows)
else:
    from sr436_gate_capacity import (BASE, LANE, PERIODS, attach_capacity, check,
                                    flat, map_proportion, runs, series, threshold, windows)

REPORT = 'nov-gate-retiming.csv'


def coarse(groups):
    """Keep every run separate. Remove internal cuts without editing a source row."""
    packed,ends = {},{}
    for period,blocks in groups.items():
        packed[period] = []
        # Validate each input row and the original run boundaries before summing.
        singles = [i for i,j,_,_ in windows(blocks) if i==j]
        check(len(singles)==sum(map(len,blocks)))
        for block in blocks:
            first = block[0]['bin']
            ends[period,first] = block[-1]['bin']
            packed[period].append([dict(bin=first,pe=sum(r['pe'] for r in block),
                                        px=sum(r['px'] for r in block))])
    row = threshold(packed)
    if row is None:
        return None
    for key in ('left','right'):
        if row[key] is not None:
            period,i,_,e,x = row[key]
            row[key] = period,i,ends[period,i],e,x
    return row


def results(base=BASE):
    previous = map_proportion(base)
    attach_capacity(base,previous)
    by_site = {}
    for period,site,d,cap,rows in series(base):
        group = by_site.setdefault((site,d),{})
        check(period in PERIODS and period not in group)
        group[period] = cap,rows
    check(len(by_site)==14 and by_site.keys()==previous.keys())
    for (site,d),group in by_site.items():
        check(set(group)==set(PERIODS))
        cap, = {v for v,_ in group.values()}
        for mask in ('timing','guard'):
            parts = {p:runs(group[p][1],p,mask=='guard') for p in PERIODS}
            for archive in (*PERIODS,'all'):
                selection = parts if archive=='all' else {archive:parts[archive]}
                prior = previous[site,d][mask][archive]
                row = coarse(selection)
                check((row is None)==(prior['status']=='unsupported'))
                if row is None:
                    continue
                check('storageTest' in prior,'Missing prior capacity report')
                value = prior['storageTest']
                exact = Fraction(*value['minimum'])
                check(row['minimum']<=exact and row['unchanged']<=value['unchanged'])
                blocks = row.pop('windows')
                bins = sum(len(block) for v in selection.values() for block in v)
                check(bins==prior['bins'] and blocks<=bins)
                yield dict(site=site,direction=d,mask=mask,archive=archive,bins=bins,blocks=blocks,
                           capacity=cap/10,extra_capacity=(cap+LANE)/10,
                           fine_minimum=exact,fine_unchanged=value['unchanged'],
                           current=10*row['minimum']<=cap,extra=10*row['minimum']<=cap+LANE,
                           current_unscaled=10*row['unchanged']<=cap,
                           extra_unscaled=10*row['unchanged']<=cap+LANE,**row)


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage',
                     'gate-proportion','gate-capacity','gate-retiming'):
            lock = stack.enter_context((base/(name+'.lock')).open('a'))
            mode = fcntl.LOCK_EX if name=='gate-retiming' else fcntl.LOCK_SH
            fcntl.flock(lock,mode|fcntl.LOCK_NB)
        rows = [flat(r) for r in results(base)]
        check(rows,'No supported November rows')
        with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
            temp = Path(f.name)
            stack.callback(temp.unlink)
            writer = csv.DictWriter(f,fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        target = base/REPORT
        if target.exists():
            check(target.read_bytes()==temp.read_bytes(),'Existing timing sensitivity evidence differs')
        else:
            os.link(temp,target)
        return len(rows)


if __name__=='__main__':
    print('Verified November block comparisons:',save())
