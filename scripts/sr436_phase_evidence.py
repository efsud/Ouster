"""SR-436 phase evidence. Read archived snapshots only, never alter a source clock.

The strict replay is the immutable reference. Partial reports can fill an unknown
in a separate replay. Cycle relationships are descriptive and cannot create green.
"""
import argparse
from collections import Counter
from contextlib import closing
import fcntl
from hashlib import sha256
from itertools import combinations, groupby
import json
import os
from pathlib import Path
import sqlite3
from statistics import median
from tempfile import NamedTemporaryFile

from build_florida_simulation import phase_clock, runs
from build_plaza_gap_study import partial_channel, SUCCESSOR

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / 'data/mgctm/phase-study-20261214'
ARCHIVE = ROOT / 'data/mgctm/validation-20261124-20261208T200100'
NOV = ROOT / 'data/frozen/florida/20261124T194525Z'
SOURCES = {'nov': ('nov24-ctm.json', NOV/'snapshot.json', NOV/'raw.sqlite3'),
           'dec8': ('check-ctm.json', ARCHIVE/'check-snapshot.json', ARCHIVE/'check-phases.sqlite3')}
PHASES = range(1, 9)
TRAIN_END = 2400


def check(ok, reason):
    if not ok:
        raise ValueError(reason)


def expand(clock):
    return [''.join(row) for row in zip(*(clock[p] for p in PHASES), strict=True)]


def recover(strict, partial, main, side):
    """Original known indications always win. Suppress unsupported transitions.

    Main and side through groups come from that site's movement map. Explicit
    reports are evidence, not an inferred controller permission or a field plan.
    """
    accepted = {}
    rejected = Counter()
    for p in PHASES:
        channel = strict[p]
        new = [b if a == '?' else a for a,b in zip(channel,partial[p],strict=True)]
        reject = set()
        for i,(a,b) in enumerate(zip(new,new[1:])):
            if '?' in (a,b) or b == a or b == SUCCESSOR[a]:
                continue
            for t in (i,i+1):
                if channel[t] == '?':
                    reject.add(t)
        for t in reject:
            new[t] = '?'
        rejected['transition'] += len(reject)
        accepted[p] = new
    for t in range(len(strict[1])):
        if any(accepted[p][t]=='G' for p in main) and any(accepted[p][t]=='G' for p in side):
            for p in main|side:
                if strict[p][t]=='?' and accepted[p][t]=='G':
                    accepted[p][t]='?'
                    rejected['crossing_green']+=1
    return {p:''.join(v) for p,v in accepted.items()},dict(rejected)


def cycles(clock, ref=2):
    """Return complete cycles with observed reference green, yellow and red."""
    driver = clock[ref]
    onsets = [i for i in range(1,len(driver)) if driver[i-1:i+1]=='RG']
    return [(a,b) for a,b in zip(onsets,onsets[1:]) if 40<=b-a<=360
            and [k for k,_ in groupby(driver[a:b])]==['G','Y','R']]


def green_times(channel):
    """A green with a missing start or end is not a duration observation."""
    durations = []
    i = 0
    for color, seq in groupby(channel):
        n = sum(1 for _ in seq)
        if color=='G' and i>0 and i+n<len(channel) and channel[i-1]=='R' and channel[i+n]=='Y':
            durations.append(n)
        i += n
    return dict(n=len(durations), minimum=min(durations,default=None),
                median=median(durations) if durations else None,maximum=max(durations,default=None))


def relationship(clock, periods, p, q):
    """Separate concurrent service, equal green budgets and identical colors.

    Only joint support within a single complete reference cycle qualifies.
    A skipped phase never proves equality. Green budgets are measured inside
    the cycle and may include the end of a green that began in a prior cycle.
    """
    out = Counter(complete=0, inactive=0, both=0, overlap=0, equalGreen=0, identical=0)
    for a,b in periods:
        left,right = clock[p][a:b],clock[q][a:b]
        if '?' in left or '?' in right:
            continue
        out['complete']+=1
        if 'G' not in left or 'G' not in right:
            out['inactive']+=1
            continue
        out['both']+=1
        out['equalGreen']+=left.count('G')==right.count('G')
        out['identical']+=left==right
        out['overlap']+=any(x==y=='G' for x,y in zip(left,right))
    return dict(out)


def describe(clock):
    period=cycles(clock)
    return dict(cycles=len(period),lengths=[b-a for a,b in period],
                allChannels=sum(all('?' not in c[a:b] for c in clock.values()) for a,b in period),
                durations={p:green_times(clock[p]) for p in PHASES},
                pairs={f'{p}-{q}':relationship(clock,period,p,q) for p,q in combinations(PHASES,2)})


def validation(rows, start, strict):
    """Withhold initialization on four later 5-min windows separately.

    Available channel reports are retained. This tests partial message
    interpretation only, not prediction when no messages arrived.
    """
    out=[]
    for offset in range(TRAIN_END,3600,300):
        lo=start+offset
        block=[(t,s,dict(r,initialized=False)) for t,s,r in rows if lo<=t<lo+300 and r.get('initialized') is True]
        for p in PHASES:
            guess=partial_channel(block,lo,300,p)
            truth=strict[p][offset:offset+300]
            common=[(x,y) for x,y in zip(guess,truth,strict=True) if x!='?' and y!='?']
            out.append(dict(bin=offset//300+1,phase=p,known=300-truth.count('?'),
                emitted=300-guess.count('?'),scored=len(common),agree=sum(x==y for x,y in common),
                falseGreen=sum(x=='G' and y!='G' for x,y in common),
                missedGreen=sum(x!='G' and y=='G' for x,y in common),
                greenAbstain=sum(x=='?' and y=='G' for x,y in zip(guess,truth))))
    return out


def audit_site(conn, record, site, sessions):
    start,end=record['start'],record['end']
    polls=[row for row in conn.execute(
        'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
        (site['id'],start-10,end+10)) if row[1] in sessions]
    epochs=[sid for sid,_ in groupby(polls,key=lambda r:r[1])]
    check(set(epochs)==sessions and len(epochs)==len(sessions) and len(polls)==site['polls'],'Poll sessions differ')
    strict=phase_clock(polls,start,3600)
    check(runs(expand(strict))==site['replay'],'Published clock differs')
    decoded=[(t,s,json.loads(raw)) for t,s,raw in polls]
    partial={p:partial_channel(decoded,start,3600,p) for p in PHASES}
    arms=site['approaches']
    def through(keys):
        return {arms[k]['phases'][0] for k in keys if k in arms}
    revised,rejected=recover(strict,partial,through('WE'),through('NS'))
    bins=[]
    for p in PHASES:
        check(all(a=='?' or a==b for a,b in zip(strict[p],revised[p])),'Overwrote a known indication')
        for j in range(12):
            span=slice(j*300,j*300+300)
            old,new=strict[p][span],revised[p][span]
            added=Counter(y for x,y in zip(old,new) if x=='?' and y!='?')
            bins.append(dict(bin=j+1,phase=p,known=300-old.count('?'),addedGreen=added['G'],
                             addedYellow=added['Y'],addedRed=added['R'],unknown=new.count('?')))
    def part(a,b):
        return {p:strict[p][a:b] for p in PHASES}
    return dict(name=site['name'],polls=len(polls),epochs=len(epochs),rejected=rejected,
                incomplete=sum(raw.get('initialized') is False and start<=t<end for t,_,raw in decoded),
                replay=runs(expand(revised)),bins=bins,
                earlier=describe(part(0,TRAIN_END)),later=describe(part(TRAIN_END,3600)),
                observed=describe(strict),masked=validation(decoded,start,strict))


def prepare(day):
    net,trajectory,db=SOURCES[day]
    source=(ARCHIVE/net).read_bytes()
    record=json.loads(source)
    snapshot=json.loads(trajectory.read_bytes())
    check(record['end']-record['start']==3600 and record['start']==snapshot['start']
          and record['end']==snapshot['end'],'Different time windows')
    sessions={s['id']:{str(t['source_key'][0]) for t in s['tracks'] if t.get('source_key')} for s in snapshot['sites']}
    del snapshot
    sites=record['network']['sites']
    check(len(sites)==7 and set(sessions)=={s['id'] for s in sites},'Unexpected site inventory')
    with closing(sqlite3.connect(db.resolve().as_uri()+'?mode=ro',uri=True)) as conn:
        conn.execute('PRAGMA query_only=ON')
        conn.execute('BEGIN')
        evidence=[audit_site(conn,record,s,sessions[s['id']]) for s in sites]
    return dict(version=1,day=day,recordHash=sha256(source).hexdigest(),start=record['start'],
                end=record['end'],trainingSeconds=TRAIN_END,sites=evidence)


def write_result(data,path):
    with NamedTemporaryFile(dir=path.parent,mode='w',delete=False) as stream:
        json.dump(data,stream,separators=(',',':'),allow_nan=False)
        temp=Path(stream.name)
    temp.replace(path)


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('day',choices=SOURCES)
    args=parser.parse_args()
    os.umask(0o077)
    AUDIT.mkdir(parents=True,exist_ok=True)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        path=AUDIT/f'{args.day}-signals.json'
        data=prepare(args.day)
        if path.exists():
            check(json.loads(json.dumps(data))==json.loads(path.read_bytes()),
                  'Changed result, retain the earlier output and review inputs')
        else:
            write_result(data,path)
        for s in data['sites']:
            print(s['name'],s['polls'],'polls,',s['observed']['cycles'],'cycles,',
                'additional green s (2,6)',[sum(r['addedGreen'] for r in s['bins'] if r['phase']==p) for p in (2,6)],
                'rejected',s['rejected'])


if __name__=='__main__':
    main()
