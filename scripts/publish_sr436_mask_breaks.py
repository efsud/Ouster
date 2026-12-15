"""Local-only summaries for the November short-break panel. No CTM inputs."""
from contextlib import closing
import fcntl
from hashlib import sha256
import json
import os
import sqlite3

from sr436_mask_breaks import (ARCHIVE, AUDIT, HOUR, NOV, OUTPUT, PAIR, SIDE, TRAIN_END,
                               channel, check, load_polls, plan, score, summarize, write_result)
from sr436_phase_evidence import ROOT

STATIC=ROOT/'dashboard/static'
PAGE=STATIC/'florida-simulation-phase-study.local.json'
OUT=STATIC/'florida-simulation-phase-breaks.local.json'


def summary(sites,mode):
    stats=summarize(sites,mode)
    result={k:v for k,v in stats.items() if k!='totals'}
    totals=stats['totals']
    for k in ('hold','exact','tail','reset','trial'):
        result[k]={field:totals[k][field] for field in (
            'known','compared','agree','falseGreen','missedGreen','abstainGreen','green','sideUnknown')}
    return result


def export():
    page=json.loads(PAGE.read_bytes())['periods']['nov']
    tests=json.loads(OUTPUT.read_bytes())
    raw=(ARCHIVE/'nov24-ctm.json').read_bytes()
    ref=json.loads((AUDIT/'nov-signals.json').read_bytes())
    check(sha256(raw).hexdigest()==ref['recordHash'],'Changed November input')
    source=json.loads(raw)
    check(tests['version']==1 and tests['start']==page['start']==source['start'],'Incorrect test')
    result=dict(version=1,start=tests['start'],sites=[])
    for mode in ('fixed','onset'):
        check(tests['summary'][mode]==summarize(tests['sites'],mode),'Changed totals')
        result[mode]=summary(tests['sites'],mode)
    with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for test,site,evidence in zip(tests['sites'],source['network']['sites'],page['evidence'],strict=True):
            check(test['name']==site['name'] and site['replay']==evidence['prior'],'Wrong source')
            clock={p:''.join(s[p-1]*n for n,s in site['replay']) for p in PAIR+SIDE}
            polls=load_polls(db,site,source['start'])
            view=dict(name=test['name'],phases={})
            for p in PAIR:
                sample=dict(name=test['name'],channels={str(p):test['channels'][str(p)]})
                onsets=summary([sample],'onset')
                cuts=[]
                selected=[polls[j] for reason,j,_,_ in plan(polls,p,'fixed') if reason=='test']
                for row,left in zip(test['channels'][str(p)]['fixed']['tests'],selected,strict=True):
                    a,b=row['a'],row['b']
                    check(TRAIN_END<=a<b<=HOUR,'Out of bounds')
                    hold=row['scores']['hold']
                    # Plot a single value only for complete bracket controls.
                    value=channel(left,p)[0] if hold['emitted']==b-a else '?'
                    check(score(clock,p,a,value*(b-a))==hold,'Different last-color control')
                    strict=value if row['reason']=='exact' else '?'
                    check(score(clock,p,a,strict*(b-a))==row['scores']['exact'],'Different matched bracket')
                    cuts.append(dict(a=a,b=b,left=value,accepted=row['reason']=='exact',
                                     falseGreen=hold['falseGreen'],missedGreen=hold['missedGreen'],
                                     known=hold['known']))
                view['phases'][str(p)]=dict(cuts=cuts,onsets=onsets)
            result['sites'].append(view)
    check(len(result['sites'])==7,'Site count')
    return result


if __name__=='__main__':
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        report=export()
        write_result(report,OUT)
        print('Verified short-break summaries for',len(report['sites']),'sites')
