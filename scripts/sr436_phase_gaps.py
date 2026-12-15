"""Attribute retained and trial signal gaps on the November development recording.

No clock is extended. Reproduce the archived decoders with explicit reason
codes, then reconcile every second with the map before publishing aggregates.
"""
from collections import Counter
from contextlib import closing
from dataclasses import dataclass
from datetime import datetime
import fcntl
from hashlib import sha256
import json
from math import ceil, isfinite
import os
import re
import sqlite3

from sr436_phase_evidence import ARCHIVE, AUDIT, NOV, PHASES, ROOT, check, write_result

STATIC = ROOT/'dashboard/static'
PAGE = STATIC/'florida-simulation-phase-study.local.json'
OUT = STATIC/'florida-simulation-phase-gaps.local.json'
REPORT = AUDIT/'nov-gaps.json'
HOUR = 3600
PAIR = (2, 6)
FRESH = 180
MAX_POLL = 10
COLORS = {'RED':'R', 'YELLOW':'Y', 'GREEN':'G'}
NEXT = {'R':'G', 'G':'Y', 'Y':'R'}


@dataclass(frozen=True)
class Reading:
    stamp: float
    session: str
    initialized: bool
    color: str
    updated: float
    invalid: str
    partial: str


def separation(a, b):
    if a.session != b.session:
        return 'session'
    if b.stamp-a.stamp > MAX_POLL:
        return 'spacing'
    return ''


def readings(polls, p):
    """Track why a partial report can or cannot anchor a channel in its epoch."""
    previous = None
    epoch = None
    reason = ''
    for t,session,packet in polls:
        init = packet.get('initialized')
        check(init is True or init is False, 'Unexpected initialization flag')
        raw = packet.get('phases',{}).get(str(p),{})
        c = COLORS.get(raw.get('status'))
        change = raw.get('received_at')
        valid_time = isinstance(change,(int,float)) and isfinite(change)
        invalid = ('missing' if c is None else 'timestamp' if not valid_time
                   else 'ahead' if change > t else 'expired' if t-change > FRESH else '')
        if init:
            epoch = None
        elif previous is None or previous.initialized or previous.session != session:
            epoch,reason = t,'carry'
        elif t-previous.stamp > MAX_POLL:
            epoch,reason = t,'restart'
        if not init and c is None:
            epoch,reason = t,'reset'
        partial = invalid or (reason if epoch is not None and change < epoch else '')
        previous = Reading(t,session,init,c,change,invalid,partial)
        yield previous


def strict_reason(a,b):
    if separation(a,b):
        return separation(a,b)
    if not a.initialized or not b.initialized:
        return 'init'
    return a.invalid or b.invalid or 'change'


def partial_reason(a,b):
    if separation(a,b):
        return separation(a,b)
    if a.initialized != b.initialized:
        return 'switch'
    if a.initialized:
        return strict_reason(a,b)
    return a.partial or b.partial or 'change'


def decode(polls,p,start,n):
    """Produce original indications and possible partial reports separately.

    The primary reason belongs to the bracket. For two invalid endpoints the
    earlier endpoint wins. A whole-poll break wins over both endpoint flags.
    """
    check(n>0,'Invalid window')
    strict, explicit = ['?']*n, ['?']*n
    reason, residual = ['edge']*n, ['edge']*n
    samples = list(readings(polls,p))
    for a,b in zip(samples,samples[1:]):
        check(b.stamp>a.stamp, 'Non-increasing poll time')
        lo,hi = max(0,ceil(a.stamp-start)),min(n,ceil(b.stamp-start))
        if hi <= lo:
            continue
        old = a.color if a.initialized and not a.invalid else '?'
        new = b.color if b.initialized and not b.invalid else '?'
        located = isinstance(b.updated,(int,float)) and a.stamp < b.updated <= b.stamp
        stable = (a.color,a.updated) == (b.color,b.updated)
        valid_pair = (not a.initialized and not b.initialized and not a.partial and
                      not b.partial and (stable or (located and NEXT.get(a.color)==b.color)))
        continuous = not separation(a,b)
        for j in range(lo,hi):
            if continuous:
                if old == new:
                    strict[j] = old
                elif located:
                    strict[j] = new if b.updated <= start+j else old
                if valid_pair:
                    explicit[j] = a.color if stable or start+j < b.updated else b.color
            if strict[j] == '?':
                reason[j],residual[j] = strict_reason(a,b),partial_reason(a,b)
            else:
                reason[j],residual[j] = '',''
    return ''.join(strict),''.join(explicit),reason,residual


def explain(polls,p,start,prior,trial):
    check(len(prior)==len(trial),'Clock length mismatch')
    original,partial,old,new = decode(polls,p,start,len(prior))
    check(original==prior,'Strict indications do not reproduce')
    for j,(before,after,alternative) in enumerate(zip(prior,trial,partial)):
        if before!='?':
            check(before==after,'Trial replaced an observed color')
        elif after!='?':
            check(after==alternative,'Recovered indication lacks explicit support')
            new[j]=''
        elif alternative!='?':
            new[j]='rejected'
    check(sum(map(bool,old))==prior.count('?') and sum(map(bool,new))==trial.count('?'),
          'Incomplete attribution')
    return old,new


def tally(prior,trial,reasons,a,b):
    old,new = reasons
    def count(labels):
        out=Counter(labels[a:b])
        out.pop('',None)
        return dict(out)
    added=Counter(y for x,y in zip(prior[a:b],trial[a:b]) if x=='?' and y!='?')
    first,last = count(old),count(new)
    check(sum(first.values())==sum(added.values())+sum(last.values()),'Unbalanced gap')
    return dict(strict=first,residual=last,recovered=dict(added))


def gaps(trial,p,reasons):
    """Report only actual missing runs. Side evidence is a constraint on a
    hypothetical green spanning the full run, never an allocation of service.
    """
    s=trial[p]
    opposed = (4,8) if p in PAIR else PAIR if p in (4,8) else ()
    out=[]
    for match in re.finditer(r'\?+',s):
        a,b = match.span()
        row=dict(a=a,b=b,left=s[a-1] if a else None,right=s[b] if b<len(s) else None,
                 reasons=dict(Counter(reasons[a:b])))
        if opposed:
            other = list(zip(*(trial[q][a:b] for q in opposed)))
            row['opposed'] = sum(any(c in 'GY' for c in pair) for pair in other)
            row['incomplete'] = sum('?' in pair for pair in other)
        out.append(row)
    return out


def collapse(rows):
    out={}
    for key in ('strict','residual','recovered'):
        counts=Counter()
        for r in rows:
            counts.update(r[key])
        out[key]=dict(counts)
    return out


def site_result(site,saved,page,polls,start):
    check(len(polls)==site['polls'] and len({row[1] for row in polls})==site['sessions'],
          'Unexpected poll coverage')
    check(site['name']==saved['name'] and site['replay']==page['prior']
          and saved['replay']==page['trial'],'Dashboard source mismatch')
    check({arm:v['phases'][0] for arm,v in site['approaches'].items()}==
          dict(E=2,W=6,N=8,S=4),'Approach assumptions changed')
    def channels(key):
        result={p:''.join(s[p-1]*n for n,s in page[key]) for p in PHASES}
        check(all(len(x)==HOUR for x in result.values()),'Unsupported duration')
        return result
    prior,trial = channels('prior'),channels('trial')
    result={}
    for p in PHASES:
        reasons=explain(polls,p,start,prior[p],trial[p])
        def summarize(a,b):
            return tally(prior[p],trial[p],reasons,a,b)
        whole=summarize(0,HOUR)
        bins=[summarize(a,a+300) for a in range(0,HOUR,300)]
        check(collapse(bins)==whole,'Bin mismatch')
        runs=gaps(trial,p,reasons[1])
        check(sum(g['b']-g['a'] for g in runs)==trial[p].count('?'),'Gap mismatch')
        result[str(p)]=dict(hour=whole,bins=bins,gaps=runs,opening=summarize(0,620))
    return dict(name=site['name'],phases=result)


def build():
    raw=(ARCHIVE/'nov24-ctm.json').read_bytes()
    source=json.loads(raw)
    ref=json.loads((AUDIT/'nov-signals.json').read_bytes())
    page=json.loads(PAGE.read_bytes())['periods']['nov']
    check(sha256(raw).hexdigest()==ref['recordHash'],'November source changed')
    start=source['start']
    check(start==ref['start']==page['start'] and source['end']==start+HOUR,'Different hour')
    sites=[]
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for site,saved,view in zip(source['network']['sites'],ref['sites'],page['evidence'],strict=True):
            polls=[(t,session,json.loads(body)) for t,session,body in db.execute(
                'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                (site['id'],start-MAX_POLL,start+HOUR+MAX_POLL))]
            sites.append(site_result(site,saved,view,polls,start))
    check(len(sites)==7,'Unexpected inventory')
    through=collapse([s['phases'][str(p)]['hour'] for s in sites for p in PAIR])
    all_channels=collapse([v['hour'] for s in sites for v in s['phases'].values()])
    return dict(version=1,start=start,sites=sites,through=through,allChannels=all_channels,
                recordHash=ref['recordHash'])


def journal_check(report):
    """Separate the common through-phase gap from a later receipt interruption.

    Only the time fields of the same recording session are compared. Differences
    between consecutive sensor stamps do not require an absolute timezone.
    """
    raw=(ARCHIVE/'nov24-ctm.json').read_bytes()
    check(sha256(raw).hexdigest()==report['recordHash'],'Different journal window')
    source=json.loads(raw)
    index=2
    site=source['network']['sites'][index]
    check(site['name']==report['sites'][index]['name']=='Renaissance Dr'
          and site['sessions']==1 and source['clock']=='receipt_debursted',
          'Unexpected site or timing basis')
    start=source['start']
    def intervals(p):
        return {(g['a'],g['b']) for g in report['sites'][index]['phases'][p]['gaps'] if g['b']<=620}
    a,b=max(intervals('2') & intervals('6'),key=lambda pair:pair[1]-pair[0])
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        polls=[(t-start,k,json.loads(packet)['phases']) for t,k,packet in db.execute(
            'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
            (site['id'],start-10,start+630))]
        check(len({k for _,k,_ in polls})==1,'Multiple sessions in opening interval')
        session=polls[0][1]
        rows=[(t-start,datetime.fromisoformat(stamp)) for t,stamp in db.execute(
            "SELECT received,coalesce(json_extract(payload,'$.frame.timestamp'),json_extract(payload,'$.timestamp')) "
            "FROM frames WHERE site=? AND session=? AND received>=? AND received<? ORDER BY received",
            (site['id'],session,start,start+630))]
    spans=[(u,v) for u,v in zip(polls,polls[1:]) if ceil(u[0])==a and v[0]-u[0]>MAX_POLL]
    check(len(spans)==1,'No unique poll break')
    left,right=spans[0]
    same=[v for t,k,v in polls if a<=t<b]
    repeated=sum(all(packet.get(p)==left[2].get(p) for p in ('2','6')) for packet in same)
    check(all(left[2][p]['status']=='GREEN' and same[-1][p]['status']=='YELLOW'
              for p in ('2','6')),'Changed phase evidence')
    frames=[t for t,_ in rows if a<=t<b]
    later=[(t,stamp) for t,stamp in rows if 595<=t<630]
    deltas=[(v-u,(new-old).total_seconds(),u,v)
            for (u,old),(v,new) in zip(later,later[1:])]
    receipt,elapsed,lo,hi=max(deltas)
    check(all(d[1]>0 for d in deltas) and lo>b,'Unordered or overlapping receipt example')
    return dict(siteIndex=index,a=a,b=b,pollInterval=round(right[0]-left[0],4),
                repeated=repeated,frames=len(frames),coveredSeconds=len({int(x) for x in frames}),
                maxFrameGap=round(max(v-u for u,v in zip([a]+frames,frames+[b])),4),
                framesBetweenPolls=sum(left[0]<=t<right[0] for t,_ in rows),
                laterFrames=len(later),receiptGap=round(receipt,4),sensorStep=round(elapsed,6),
                minStep=round(min(d[1] for d in deltas),6),maxStep=round(max(d[1] for d in deltas),6),
                receiptFrom=round(lo,4),receiptTo=round(hi,4))


def dashboard(report):
    return {k:v for k,v in report.items() if k!='recordHash'} | {'journal':journal_check(report)}


def main():
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX | fcntl.LOCK_NB)
        report=build()
        if REPORT.exists():
            check(report==json.loads(REPORT.read_bytes()),'Prior report differs')
        else:
            write_result(report,REPORT)
        data=dashboard(report)
        write_result(data,OUT)
        print('Journal',data['journal'])
        print('All',report['allChannels'])
        print('Through',report['through'])
        for i,s in enumerate(report['sites']):
            for p in ('2','6'):
                row=s['phases'][p]
                print(s['name'],p,len(row['gaps']),row['hour']['residual'])
                if i==2:
                    print(row['opening'],[r for r in row['gaps'] if r['a']<620])


if __name__=='__main__':
    main()
