"""Explain channel receipts later than an archived November poll label.

All reconstructed seconds are diagnostics. No observed colors, templates, CTM
inputs or reported scores are modified. Reads only the development archive.
"""
from bisect import bisect_right
from collections import Counter
from contextlib import closing
from hashlib import sha256
from math import ceil
from statistics import median
import fcntl
import json
import os
import sqlite3

from sr436_phase_gaps import (ARCHIVE, AUDIT, NOV, PHASES, HOUR, PAIR, NEXT, STATIC,
                              MAX_POLL, FRESH, check, explain, readings, write_result)

REPORT=AUDIT/'nov-receipt-order.json'
OUT=STATIC/'florida-simulation-phase-receipts.local.json'


def clusters(samples):
    """One block of consecutive leading polls shares its bordering samples."""
    i=0
    while i<len(samples):
        if samples[i].invalid!='ahead':
            i+=1
            continue
        j=i+1
        while j<len(samples) and samples[j].invalid=='ahead':
            j+=1
        yield i,j
        i=j


def following(row,other):
    if other is None or other.session!=row.session or other.color is None:
        return 'unavailable'
    if other.updated is None:
        return 'unavailable'
    if (row.color,row.updated)==(other.color,other.updated):
        return 'repeat' if other.updated<=other.stamp else 'stillAhead'
    if other.updated<=row.updated:
        return 'unordered'
    if row.color==other.color:
        return 'refreshed'
    return 'successor' if NEXT[row.color]==other.color else 'jump'


def next_loop(stamps,t):
    i=bisect_right(stamps,t)
    return stamps[i] if i<len(stamps) else None


def order_tests(samples,stamps,start):
    records=[]
    for j,row in enumerate(samples):
        if row.invalid!='ahead':
            continue
        later=next_loop(stamps,row.stamp)
        right=samples[j+1] if j+1<len(samples) else None
        records.append(dict(offset=round(row.stamp-start,6),lead=round(row.updated-row.stamp,6),
                            color=row.color,initialized=row.initialized,
                            beforeNextLoop=later is not None and row.updated<later,
                            next=following(row,right),
                            nextWithinLimit=right is not None and 0<right.stamp-row.stamp<=MAX_POLL))
    return records


def sequence(left,inside,right,stamps,start,end):
    """Test a sequence of reported changes at their recorded receipt times.

    At most ten seconds total between the bracketing polls. Every leading
    update must precede the next saved loop label and follow the previous
    channel update in legal order. No time correction, rounding or tuning.
    """
    if not left or not right:
        return 'boundary',None
    block=[left,*inside,right]
    if len({v.session for v in block})!=1 or not all(v.initialized for v in block):
        return 'sessionOrReadiness',None
    if not 0<right.stamp-left.stamp<=MAX_POLL:
        return 'wide',None
    if left.invalid or right.invalid:
        return 'badAnchor',None
    if any(not a.stamp<b.stamp for a,b in zip(block,block[1:])):
        return 'order',None
    for v in inside:
        limit=next_loop(stamps,v.stamp)
        if limit is None or v.updated>=limit:
            return 'loopOrder',None
    changes=[left]
    for v in [*inside,right]:
        prev=changes[-1]
        if (v.updated,v.color)==(prev.updated,prev.color):
            continue
        if v.updated<=max(prev.updated,left.stamp) or v.updated>right.stamp:
            return 'order',None
        if NEXT.get(prev.color)!=v.color:
            return 'skippedOrRefreshed',None
        changes.append(v)
    updates=[v.updated for v in changes]
    grid={}
    for j in range(max(0,ceil(left.stamp-start)),min(end,ceil(right.stamp-start))):
        state=changes[bisect_right(updates,start+j)-1]
        if not 0<=start+j-state.updated<=FRESH:
            return 'expired',None
        grid[j]=state.color
    if not grid:
        return 'empty',None
    return ('repeat' if len(inside)==1 and following(inside[0],right)=='repeat' else 'sequence'),grid


def flank_check(grid,clock,positions):
    """Require agreement with all known colors and the two exterior ticks."""
    if not positions:
        return 'noMissing'
    if any(clock[j]!='?' and c!=clock[j] for j,c in grid.items()):
        return 'knownConflict'
    if any(clock[j]=='?' and j not in positions for j in grid):
        return 'mixedGap'
    a,b=min(positions),max(positions)+1
    if a==0 or b>=len(clock) or '?' in (clock[a-1],clock[b]):
        return 'unbounded'
    proposed=clock[a-1]+''.join(grid[t] for t in range(a,b))+clock[b]
    if any(x!=y and NEXT.get(x)!=y for x,y in zip(proposed,proposed[1:])):
        return 'illegalFlank'
    return None


def audit_channel(rows,start,p,stamps,prior,trial):
    old=prior[p]
    retained=trial[p]
    _,reasons=explain(rows,p,start,old,retained)
    target={j for j,reason in enumerate(reasons) if reason=='ahead'}
    samples=list(readings(rows,p))
    checked=set()
    windows=[]
    for i,j in clusters(samples):
        left=samples[i-1] if i else None
        right=samples[j] if j<len(samples) else None
        lo=max(0,ceil(left.stamp-start)) if left else 0
        hi=min(len(old),ceil(right.stamp-start)) if right else len(old)
        positions={t for t in target if lo<=t<hi}
        check(not checked & positions,'Repeated attribution')
        checked.update(positions)
        result,grid=sequence(left,samples[i:j],right,stamps,start,len(old))
        if grid:
            issue=flank_check(grid,retained,positions)
            if issue:
                result,grid=issue,None
        item=dict(a=lo,b=hi,nLeads=j-i,unknown=len(positions),result=result,
                  span=round(right.stamp-left.stamp,6) if left and right else None)
        if grid:
            colors=Counter(grid[t] for t in positions)
            item['colors']=dict(colors)
            other=(4,8) if p in PAIR else PAIR if p in (4,8) else ()
            if other:
                states=[tuple(trial[q][t] for q in other) for t in positions]
                item['sideUnknown']=sum('?' in x for x in states)
                item['sideConflict']=sum(grid[t]=='G' and any(trial[q][t] in 'GY' for q in other)
                                         for t in positions)
                item['greenMissingSide']=sum(grid[t]=='G' and any(trial[q][t]=='?' for q in other)
                                            for t in positions)
                item['otherRed']=sum(x==('R','R') for x in states)
            item['otherIDsComplete']=sum(all(trial[q][t]!='?' for q in PHASES if q!=p)
                                         for t in positions)
            item['before']=retained[min(positions)-1]
            item['after']=retained[max(positions)+1]
        windows.append(item)
    check(checked==target,'Unattributed later receipt')
    return dict(events=order_tests(samples,stamps,start),windows=windows)


def aggregate(groups):
    events=[v for r in groups for v in r['events']]
    windows=[v for r in groups for v in r['windows']]
    reasons=Counter()
    for w in windows:
        reasons[w['result']]+=w['unknown']
    def support(key):
        selected=[w for w in windows if w['result']==key]
        counts=Counter()
        for w in selected:
            counts.update(w['colors'])
        check(sum(counts.values())==reasons[key],'Unsupported seconds')
        info={k:sum(w.get(k,0) for w in selected)
              for k in ('sideUnknown','sideConflict','greenMissingSide','otherRed','otherIDsComplete')}
        return info | dict(windows=len(selected),colors=dict(counts))
    leads=[v['lead'] for v in events]
    return dict(events=len(events),windows=len(windows),seconds=sum(reasons.values()),
                next=dict(Counter(v['next'] for v in events)),
                afterLoop=sum(not v['beforeNextLoop'] for v in events),
                timelyRepeats=sum(v['next']=='repeat' and v['nextWithinLimit'] for v in events),
                initialized=sum(v['initialized'] for v in events),minLead=min(leads,default=None),
                medianLead=median(leads) if leads else None,maxLead=max(leads,default=None),
                reasons=dict(reasons),repeat=support('repeat'),sequence=support('sequence'))


def build():
    source=(ARCHIVE/'nov24-ctm.json').read_bytes()
    reference=json.loads((AUDIT/'nov-signals.json').read_bytes())
    gaps=json.loads((AUDIT/'nov-gaps.json').read_bytes())
    check(sha256(source).hexdigest()==gaps['recordHash']==reference['recordHash'],'Archive changed')
    record=json.loads(source)
    start=record['start']
    check(start==gaps['start']==reference['start'] and record['end']-start==HOUR,'Wrong hour')
    archive=record['network']['sites']
    records=[]
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for s in archive:
            rows=[(t,k,json.loads(data)) for t,k,data in db.execute(
                'SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                (s['id'],start-10,start+HOUR+10))]
            check(len(rows)==s['polls'] and len({k for _,k,_ in rows})==s['sessions']==1,
                  'Different polling sessions')
            records.append(rows)
    stamps=sorted({v[0] for rows in records for v in rows})
    check(len(records)==7,'Expected all sites')
    sites=[]
    for s,ref,counts,rows in zip(archive,reference['sites'],gaps['sites'],records,strict=True):
        check(s['name']==ref['name']==counts['name'],'Site mismatch')
        def expand(site):
            return {p:''.join(state[p-1]*n for n,state in site['replay']) for p in PHASES}
        prior,trial=expand(s),expand(ref)
        channels={}
        for p in PHASES:
            evidence=audit_channel(rows,start,p,stamps,prior,trial)
            n=counts['phases'][str(p)]['hour']['residual'].get('ahead',0)
            check(sum(v['unknown'] for v in evidence['windows'])==n,'Attribution changed')
            channels[str(p)]=evidence
        sites.append(dict(name=s['name'],phases=channels))
    result=dict(version=1,start=start,sites=sites,loopLabels=len(stamps))
    for phases,key in [(PHASES,'allChannels'),(PAIR,'through')]:
        result[key]=aggregate([s['phases'][str(p)] for s in sites for p in phases])
        check(result[key]['seconds']==gaps[key]['residual']['ahead'],'Aggregate changed')
    return result


def dashboard(data):
    """Expose whole-hour counts only. Never expose individual receipt stamps."""
    sites=[]
    for s in data['sites']:
        phases={}
        for p in PAIR:
            summary=aggregate([s['phases'][str(p)]])
            row=dict(n=summary['seconds'],events=summary['events'],next=summary['next'].get('repeat',0))
            for key in ('repeat','sequence'):
                values=summary[key]
                row[key]=dict(seconds=sum(values['colors'].values()),green=values['colors'].get('G',0),
                              sideUnknown=values['greenMissingSide'])
            phases[str(p)]=row
        sites.append(dict(name=s['name'],phases=phases))
    return dict(start=data['start'],sites=sites,version=1)


def main():
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        data=build()
        if REPORT.exists():
            check(json.loads(REPORT.read_bytes())==data,'Existing study differs')
        else:
            write_result(data,REPORT)
        write_result(dashboard(data),OUT)
        print(data['loopLabels'], 'loop labels')
        for group in ('through','allChannels'):
            print(group,data[group])
        for site in data['sites']:
            v=aggregate([site['phases'][str(p)] for p in PAIR])
            print(site['name'],v['events'],v['seconds'],v['reasons'])


if __name__=='__main__':
    main()
