"""November receipt-order diagnostic: inject a lead in a copy of one poll.

This tests timestamp bookkeeping. It cannot confirm controller indications.
"""
from contextlib import closing
from collections import Counter
from hashlib import sha256
import fcntl
import json
from math import ceil
import os
import sqlite3

from sr436_phase_receipts import (ARCHIVE, AUDIT, NOV, REPORT, PAIR, NEXT, HOUR,
    check, readings, sequence, flank_check, write_result)
from sr436_phase_gaps import decode
from sr436_phase_evidence import TRAIN_END

OUTPUT=AUDIT/'nov-receipt-control.json'
LEAD=0.5


def perturb(triple,p,start):
    """Move the label only. The channel receipt inside the packet stays fixed."""
    left,mid,right=list(readings(triple,p))
    if (left.stamp<start+TRAIN_END or right.stamp>=start+HOUR or
            any(x.invalid or not x.initialized for x in (left,mid,right)) or
            len({x.session for x in (left,mid,right)})!=1 or
            NEXT[left.color]!=mid.color or mid.updated<=left.stamp):
        return None
    if mid.updated-LEAD<=left.stamp:
        return []
    return [triple[0],(mid.updated-LEAD,*triple[1][1:]),triple[2]]


def single(test,p,start,stamps,baseline):
    """The hidden reference inside [a,b) is not used to select the ordering."""
    left,mid,right=list(readings(test,p))
    a,b=ceil(left.stamp-start),ceil(right.stamp-start)
    check(mid.invalid=='ahead' and a>=TRAIN_END and b<=HOUR,'Not an admissible test')
    degraded,_,reasons,_=decode(test,p,start,HOUR)
    positions={k for k in range(a,b) if reasons[k]=='ahead'}
    # Copy only unchanged exterior samples from the archived reference.
    masked=baseline[:a]+degraded[a:b]+baseline[b:]
    key,grid=sequence(left,[mid],right,stamps,start,HOUR)
    if grid:
        key=flank_check(grid,masked,positions) or key
    # Reveal the interior for scoring only after edge acceptance.
    truth={j for j in positions if baseline[j]!='?'}
    picked=positions if key in ('repeat','sequence') else set()
    known=picked & truth
    return dict(a=a,b=b,decision=key,lost=len(truth),unknown=len(picked-truth),
                compared=len(known),agree=sum(grid[j]==baseline[j] for j in known),
                falseGreen=sum(grid[j]=='G' and baseline[j]!='G' for j in known),
                missedGreen=sum(grid[j]!='G' and baseline[j]=='G' for j in known),
                scored=sorted(known))


def experiments(rows,p,start,stamps,clock):
    tests=[]
    order=0
    for j in range(1,len(rows)-1):
        changed=perturb(rows[j-1:j+2],p,start)
        if changed is None:
            continue
        if not changed:
            order+=1
            continue
        old=rows[j][0]
        remaining=sorted(t for t,n in stamps.items() if t!=old or n>1)
        tests.append(single(changed,p,start,remaining,clock))
    times=set()
    for test in tests:
        times.update(test.pop('scored'))
    unique=len(times)
    return dict(order=order,unique=unique,tests=tests)


def build():
    raw=(ARCHIVE/'nov24-ctm.json').read_bytes()
    summary=json.loads(REPORT.read_bytes())
    check(sha256(raw).hexdigest()==json.loads((AUDIT/'nov-signals.json').read_bytes())['recordHash'],
          'Changed archive')
    source=json.loads(raw)
    start=source['start']
    check(summary['start']==start and len(source['network']['sites'])==7,'Different sites or hour')
    polls=[]
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for s in source['network']['sites']:
            rows=[(t,k,json.loads(data)) for t,k,data in db.execute(
                'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                (s['id'],start-10,start+3610))]
            check(len(rows)==s['polls'],'Changed coverage')
            polls.append(rows)
    # Retain other sites at the original label. Remove the original label if
    # only the perturbed poll used it. The synthetic label itself cannot be
    # the next loop after that same label.
    stamps=Counter(t for rows in polls for t,_,_ in rows)
    check(len(stamps)==summary['loopLabels'],'Loop count changed')
    sites=[]
    for s,rows in zip(source['network']['sites'],polls,strict=True):
        channels={}
        for p in PAIR:
            clock=''.join(state[p-1]*n for n,state in s['replay'])
            channels[str(p)]=experiments(rows,p,start,stamps,clock)
        sites.append(dict(name=s['name'],phases=channels))
    runs=[v for s in sites for v in s['phases'].values()]
    events=[t for v in runs for t in v['tests']]
    result={k:sum(v[k] for v in runs) for k in ('order','unique')}
    result['tested']=len(events)
    result['decisions']=dict(Counter(t['decision'] for t in events))
    result['scores']={}
    for decision in ('all','repeat','sequence'):
        group=[t for t in events if decision=='all' or t['decision']==decision]
        result['scores'][decision]={k:sum(t[k] for t in group)
            for k in ('lost','compared','agree','falseGreen','missedGreen','unknown')}
    return dict(version=1,start=start,lead=LEAD,sites=sites,summary=result)


if __name__=='__main__':
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        study=build()
        if OUTPUT.exists():
            check(study==json.loads(OUTPUT.read_bytes()),'Existing control differs')
        else:
            write_result(study,OUTPUT)
        print(study['summary'])
