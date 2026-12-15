"""Internal November stress test for a short interruption of phase polling.

Evaluate hypothetical colors against the same archive. No predictions leave
this module. No archive, observed phase layer, schedule or CTM is updated.
"""
from collections import Counter
from contextlib import closing
import fcntl
from hashlib import sha256
import json
from math import ceil, isfinite
import os
import sqlite3

from build_plaza_gap_study import COLORS, SUCCESSOR, partial_channel
from sr436_phase_evidence import ARCHIVE, AUDIT, NOV, TRAIN_END, check, write_result

HOUR = 3600
PAIR = (2, 6)
SIDE = (4, 8)
HORIZON = 180
MODES = ('fixed', 'onset')
METHODS = ('hold', 'same', 'exact')
OUTPUT = AUDIT/'nov-mask-breaks.json'


def channel(row, p):
    """Return a valid visible report. Times are relative to the hour start."""
    t, _, body = row
    data = body.get('phases',{}).get(str(p),{})
    color, at = COLORS.get(data.get('status')), data.get('received_at')
    if (body.get('initialized') is True and color and isinstance(at,(float,int))
            and isfinite(at) and 0 <= t-at <= 180):
        return color, at
    return None


def opposed(row):
    return any((channel(row,p) or ('?',))[0] in 'GY' for p in SIDE)


def triggers(rows, p, mode):
    """L is chosen in order without inspecting anything that follows it."""
    check(mode in MODES and p in PAIR,'Unexpected trigger type')
    stop = TRAIN_END
    for j,row in enumerate(rows):
        t = row[0]
        if not stop <= t < HOUR:
            continue
        if mode == 'fixed':
            stop = int(t//300+1)*300
            yield j, min(ceil(t)+HORIZON,stop)
        elif j:
            previous = rows[j-1]
            if (previous[0] < TRAIN_END or previous[1]!=row[1]
                    or not 0 < t-previous[0] <= 10):
                continue
            before, after = channel(previous,p),channel(row,p)
            if (before and after and before[0]=='R' and after[0]=='G'
                    and after[1]>previous[0]):
                stop = min(ceil(t)+HORIZON,HOUR)
                yield j, stop


def plan(rows, p, mode):
    """Bracket width is chosen by receipt times only. Expose no interior poll."""
    for j, stop in triggers(rows,p,mode):
        a = rows[j][0]
        k = next((i for i in range(j+1,len(rows)) if rows[i][0] > a+10),None)
        if k is None or rows[k][0] >= stop:
            yield 'censored',j,None,stop
        elif k==j+1:
            yield 'nothingToHide',j,None,stop
        elif rows[k][0] > a+15:
            yield 'over15',j,None,stop
        else:
            yield 'test',j,k,stop


def after_reset(post, p, first, stop):
    """Reference reset: no initialization and no state from before R."""
    stripped = [(t,s,dict(raw,initialized=False)) for t,s,raw in post]
    return partial_channel(stripped,first,stop-first,p)


def predict(left, post, p, stop):
    """Only L and reports at/after R enter. No scoring or hidden color here."""
    right = post[0]
    a,b = ceil(left[0]),ceil(right[0])
    check(10 < right[0]-left[0] <= 15 and b <= stop <= a+HORIZON,'Bad bracket')
    check(all(right[0] <= row[0] <= stop for row in post),'Poll outside mask limits')
    old,new = channel(left,p),channel(right,p)
    reset = after_reset(post,p,b,stop)
    result = dict(a=a,b=b,stop=stop,reset=reset,tail='?'*(stop-b),
                  guesses={k:'?'*(b-a) for k in METHODS})
    if left[1]!=right[1] or not old or not new:
        return result | {'reason':'invalid'}
    color, change = old
    if color=='G' and (opposed(left) or opposed(right)):
        return result | {'reason':'opposed'}
    # Last-color control also ends at the original 180-second freshness limit.
    hold = ''.join(color if t-change <= 180 else '?' for t in range(a,b))
    result['guesses']['hold'] = hold
    if new[0] != color:
        return result | {'reason':'colorChange'}
    result['guesses']['same'] = hold
    if old != new:
        return result | {'reason':'refreshed'}
    result['guesses']['exact'] = hold
    tail = list(result['tail'])
    for x,y in zip(post,post[1:]):
        if x[1]!=y[1] or not 0 < y[0]-x[0] <= 10 or channel(x,p)!=old:
            break
        other = channel(y,p)
        if not other or (color=='G' and (opposed(x) or opposed(y))):
            break
        stable = other==old
        if not stable and not (other[0]==SUCCESSOR[color] and x[0]<other[1]<=y[0]):
            break
        end = y[0] if stable else other[1]
        for t in range(ceil(x[0]),min(ceil(end),stop)):
            if t-change <= 180 and reset[t-b]=='?':
                tail[t-b]=color
        if not stable:
            break
    result['tail']=''.join(tail)
    return result | {'reason':'exact'}


def score(clock,p,start,guess):
    total=Counter(seconds=len(guess),known=0,emitted=0,compared=0,agree=0,
                  realGreen=0,green=0,falseGreen=0,missedGreen=0,
                  abstainGreen=0,unknown=0,sideUnknown=0,sideConflict=0)
    for j,value in enumerate(guess,start):
        actual=clock[p][j]
        total['known']+=actual!='?'
        total['realGreen']+=actual=='G'
        if value=='?':
            total['abstainGreen']+=actual=='G'
            continue
        total['emitted']+=1
        if value=='G':
            cross=[clock[q][j] for q in SIDE]
            total['sideUnknown']+='?' in cross
            total['sideConflict']+=any(c in 'GY' for c in cross)
        if actual=='?':
            total['unknown']+=1
            continue
        total['compared']+=1
        total['agree']+=value==actual
        total['green']+=value=='G'
        total['falseGreen']+=value=='G' and actual!='G'
        total['missedGreen']+=value!='G' and actual=='G'
    check(total['emitted']==total['unknown']+total['compared'] and
          total['green']-total['falseGreen']==total['realGreen']-total['missedGreen']-total['abstainGreen'],
          'Green balance failed')
    return dict(total)


def longest(seq):
    return max(map(len,seq.replace('R','?').replace('Y','?').split('?')))


def evaluate(result, clock, p, interior, left):
    """Only now may the interior poll contents and earlier strict clock be read."""
    a,b,stop=(result[k] for k in ('a','b','stop'))
    exact=result['guesses']['exact']
    added=exact+result['tail']
    baseline='?'*(b-a)+result['reset']
    check(all(a=='?' or b=='?' for a,b in zip(added,baseline,strict=True)),'Overlapping trial')
    trial=''.join(x if x!='?' else y for x,y in zip(baseline,added))
    scores={k:score(clock,p,a,s) for k,s in result['guesses'].items()}
    scores.update(tail=score(clock,p,b,result['tail']),reset=score(clock,p,a,baseline),
                  trial=score(clock,p,a,trial))
    for key in ('emitted','compared','agree','green','falseGreen','missedGreen'):
        check(scores['trial'][key]==sum(scores[k][key] for k in ('reset','exact','tail')),
              'Unbalanced comparison')
    before=channel(left,p)
    inside=[channel(row,p) for row in interior]
    return dict(a=a,b=b,stop=stop,reason=result['reason'],hidden=len(interior),
                hiddenDifferent=any(v and before and v[0]!=before[0] for v in inside),
                hiddenRefresh=any(v and before and v!=before for v in inside),
                hiddenInvalid=any(v is None for v in inside),
                greenRun=longest(added),scores=scores)


def experiment(rows,clock,p,mode):
    skipped=Counter()
    tests=[]
    for reason,j,k,stop in plan(rows,p,mode):
        if reason!='test':
            skipped[reason]+=1
            continue
        post=[r for r in rows[k:] if r[0]<=stop]
        prediction=predict(rows[j],post,p,stop)
        tests.append(evaluate(prediction,clock,p,rows[j+1:k],rows[j]))
    check(all(a['stop']<=b['a'] for a,b in zip(tests,tests[1:])),'Repeated target seconds')
    return dict(skipped=dict(skipped),tests=tests)


def summarize(sites,mode):
    cases=[(i,int(p),v) for i,s in enumerate(sites) for p,d in s['channels'].items()
           for v in d[mode]['tests']]
    exact=[(i,p,v) for i,p,v in cases if v['reason']=='exact']
    totals={}
    for k in (*METHODS,'tail','reset','trial'):
        counter=Counter()
        for _,_,v in cases:
            counter.update(v['scores'][k])
        totals[k]=dict(counter)
    dropped=Counter()
    for site in sites:
        for d in site['channels'].values():
            dropped.update(d[mode]['skipped'])
    return dict(tests=len(cases), byReason=dict(Counter(v['reason'] for _,_,v in cases)),
                skipped=dict(dropped), unique=len({(i,v['a'],v['b']) for i,p,v in cases}),
                exactUnique=len({(i,v['a'],v['b']) for i,p,v in exact}),
                hiddenDifferent=sum(v['hiddenDifferent'] for _,_,v in exact),
                hiddenRefresh=sum(v['hiddenRefresh'] for _,_,v in exact),
                hiddenInvalid=sum(v['hiddenInvalid'] for _,_,v in exact),
                greenTrials=sum(v['greenRun']>0 for _,_,v in exact),
                maxGreenRun=max((v['greenRun'] for _,_,v in exact),default=0),
                comparable=sum(v['greenRun']>=166 for _,_,v in exact), totals=totals)


def load_polls(db,site,start):
    rows=[]
    for t,k,text in db.execute(
            'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
            (site['id'],start-10,start+HOUR+10)):
        body=json.loads(text)
        for v in body['phases'].values():
            if isinstance(v.get('received_at'),(float,int)):
                v['received_at']-=start
        rows.append((t-start,k,body))
    check(len(rows)==site['polls'] and len({r[1] for r in rows})==site['sessions']==1,
          'Different coverage or session count')
    check(all(a[0]<b[0] for a,b in zip(rows,rows[1:])), 'Poll order changed')
    return rows


def build():
    raw=(ARCHIVE/'nov24-ctm.json').read_bytes()
    ref=json.loads((AUDIT/'nov-signals.json').read_bytes())
    check(sha256(raw).hexdigest()==ref['recordHash'],'Changed November recording')
    source=json.loads(raw)
    check(source['start']==ref['start'] and source['end']-source['start']==HOUR,'Wrong hour')
    sites=[]
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for site in source['network']['sites']:
            rows=load_polls(db,site,source['start'])
            clock={p:''.join(state[p-1]*n for n,state in site['replay']) for p in PAIR+SIDE}
            check(all(len(v)==HOUR for v in clock.values()),'Unexpected clock')
            runs={str(p):{mode:experiment(rows,clock,p,mode) for mode in MODES} for p in PAIR}
            sites.append(dict(name=site['name'],channels=runs))
    check(len(sites)==7 and [v['name'] for v in sites]==[v['name'] for v in ref['sites']],
          'Different sites')
    return dict(version=1,start=source['start'],sites=sites,
                summary={mode:summarize(sites,mode) for mode in MODES})


def main():
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        result=build()
        if OUTPUT.exists():
            check(result==json.loads(OUTPUT.read_bytes()),'Earlier mask test differs')
        else:
            write_result(result,OUTPUT)
        for name,summary in result['summary'].items():
            print(name,{k:v for k,v in summary.items() if k!='totals'})
            for k,v in summary['totals'].items():
                print(k, *(f'{f}={n}' for f,n in v.items() if n))


if __name__=='__main__':
    main()
