"""Signal gap reasons from decoder fixtures and optional local November checks."""
from collections import Counter
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import random
import sqlite3
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from build_florida_simulation import phase_clock
from build_plaza_gap_study import partial_channel
from sr436_phase_gaps import (ARCHIVE, AUDIT, NOV, OUT, PAGE, PHASES, REPORT, build, dashboard,
                              decode, explain, gaps, tally)


def sample(t, state='GREEN', at=0, ready=True, session='s'):
    values={'2':{'status':state,'received_at':at}} if state else {}
    return t,session,dict(initialized=ready,phases=values)


class GapReasons(unittest.TestCase):
    def test_strict_and_partial_match_locked_decoders_with_varied_reports(self):
        rng=random.Random(671)
        for _ in range(50):
            t,session,rows=-4,0,[]
            while t<400:
                session+=rng.random()<0.03
                age=rng.choice([-0.01,0,0.25,3,10,179,180,180.01,500])
                state=rng.choice(['RED','GREEN','YELLOW',None])
                rows.append(sample(t,state,t-age,rng.choice([True,False]),str(session)))
                t+=rng.choice([0.2,1,2.7,4.8,10,10.04,15])
            raw=[(t,k,json.dumps(x)) for t,k,x in rows]
            a,b,reason,_=decode(rows,2,0,400)
            self.assertEqual(a,phase_clock(raw,0,400)[2])
            self.assertEqual(b,partial_channel(rows,0,400,2))
            self.assertEqual(a.count('?'),sum(map(bool,reason)))

    def test_cutoffs_and_cache_reset_after_long_interval(self):
        data=[sample(t,ready=False) for t in (0,10,20.4,23,29)]
        data.extend([sample(31,'YELLOW',30,False),sample(34,'YELLOW',30,False)])
        a,b,prior,trial=decode(data,2,0,34)
        self.assertEqual(a,'?'*34)
        self.assertEqual(b,'G'*10+'?'*21+'Y'*3)
        self.assertEqual(Counter(prior),{'init':23,'spacing':11})
        result=explain(data,2,0,a,b)
        self.assertEqual(tally(a,b,result,0,34)['residual'],{'spacing':11,'restart':10})
        self.assertEqual(trial[25],'restart')

    def test_event_location_and_time_limits(self):
        for age,flag in [(180,''),(180.01,'expired'),(-0.001,'ahead')]:
            a,b,c,d=decode([sample(0),sample(5,at=5-age)],2,0,5)
            self.assertEqual(set(c),{flag})
        a,_,c,_=decode([sample(0,at=-182),sample(6,'YELLOW',3.1)],2,0,6)
        self.assertEqual(a,'????YY')
        self.assertEqual(c,['expired']*4+['']*2)
        a,_,c,_=decode([sample(0),sample(5,'YELLOW',0)],2,0,5)
        self.assertEqual((a,c),('?????',['change']*5))

    def test_edge_session_channel_and_switch(self):
        rows=[sample(2),sample(6,session='b'),sample(9,None,session='b'),
              sample(14,at=14,ready=False,session='b'),sample(16,at=14,session='b')]
        prior,trial=explain(rows,2,0,'?'*18,'?'*18)
        self.assertEqual(Counter(trial),{'edge':4,'session':4,'missing':3,'switch':7})
        self.assertEqual(Counter(prior),{'edge':4,'session':4,'missing':3,'init':7})
        with self.assertRaises(ValueError):
            decode([sample(1),sample(1)],2,0,10)

    def test_bad_input_does_not_replace_known_or_unknown_indications(self):
        polls=[sample(0),sample(4)]
        with self.assertRaises(ValueError):
            explain(polls,2,0,'GGGG','GGGR')
        with self.assertRaises(ValueError):
            explain([],2,0,'????','G???')
        with self.assertRaises(ValueError):
            explain(polls,2,0,'????','????')

    def test_boundary_colors_and_opposing_coverage(self):
        clock={2:'?RG???GR?',4:'?RRY?RGR?',8:'?RRGR?RRR'}
        rows=gaps(clock,2,['edge']*9)
        self.assertEqual(len(rows),3)
        self.assertIsNone(rows[0]['left'])
        self.assertIsNone(rows[-1]['right'])
        self.assertEqual((rows[1]['left'],rows[1]['right']),('G','G'))
        self.assertEqual((rows[1]['opposed'],rows[1]['incomplete']),(1,2))

    @unittest.skipUnless(REPORT.exists(),'local development hour')
    def test_report_and_local_export(self):
        report=json.loads(REPORT.read_bytes())
        self.assertEqual(build(),report)
        export=json.loads(OUT.read_bytes())
        self.assertEqual(export,dashboard(report))
        for key in ('recordHash','payload','received_at','sessionId','tracks','source_key'):
            self.assertNotIn('"'+key+'":',json.dumps(export))
        for path,digest in json.loads((AUDIT/'candidate-lock.json').read_bytes())['files'].items():
            self.assertEqual(sha256((ROOT/path).read_bytes()).hexdigest(),digest)
        self.assertEqual(sum(report['through']['strict'].values()),2022)
        self.assertEqual(sum(report['through']['recovered'].values()),754)
        self.assertEqual(sum(report['through']['residual'].values()),1268)

    @unittest.skipUnless(REPORT.exists(),'local development hour')
    def test_all_672_bins_against_direct_clock_and_opposing_colors(self):
        sites=json.loads(REPORT.read_bytes())['sites']
        page=json.loads(PAGE.read_bytes())['periods']['nov']
        total=flanked=side_missing=side_known=all_known=0
        for site,source in zip(sites,page['evidence'],strict=True):
            after=[s for n,s in source['trial'] for _ in range(n)]
            before=[s for n,s in source['prior'] for _ in range(n)]
            for p in PHASES:
                channel=site['phases'][str(p)]
                for j,row in enumerate(channel['bins']):
                    span=slice(300*j,300*(j+1))
                    self.assertEqual(sum(row['strict'].values()),sum(s[p-1]=='?' for s in before[span]))
                    self.assertEqual(sum(row['residual'].values()),sum(s[p-1]=='?' for s in after[span]))
                    self.assertEqual(row['recovered'],Counter(y[p-1] for x,y in zip(before[span],after[span])
                                                           if x[p-1]=='?' and y[p-1]!='?'))
                for g in channel['gaps']:
                    a,b=g['a'],g['b']
                    self.assertEqual(b-a,sum(g['reasons'].values()))
                    self.assertTrue(all(s[p-1]=='?' for s in after[a:b]))
                    if p in (2,6):
                        total+=1
                        flanked+=a>0 and b<3600
                        side_missing+=sum('?' in (s[3],s[7]) for s in after[a:b])
                        side_known+=all(s[3]==s[7]=='R' for s in after[a:b])
                        all_known+=all(s.count('?')==1 for s in after[a:b])
        self.assertEqual((total,flanked,side_missing,side_known,all_known),(99,71,1202,13,0))

    @unittest.skipUnless(REPORT.exists(),'local development hour')
    def test_renaissance_object_frames_and_signal_clock_are_distinct(self):
        item=json.loads(OUT.read_bytes())['journal']
        self.assertEqual((item['a'],item['b'],item['frames'],item['coveredSeconds']),(121,287,1660,166))
        self.assertEqual((item['repeated'],item['framesBetweenPolls']),(30,104))
        self.assertLess(item['maxFrameGap'],1)
        self.assertEqual(item['laterFrames'],350)
        self.assertAlmostEqual(item['receiptGap'],17.32,places=2)
        self.assertAlmostEqual(item['sensorStep'],0.101075)
        self.assertGreater(item['minStep'],0.089)
        self.assertLess(item['maxStep'],0.113)
        snapshot=json.loads((NOV/'snapshot.json').read_bytes())
        site=snapshot['sites'][item['siteIndex']]
        self.assertEqual(site['coverage_basis'],'receipt_debursted')
        self.assertTrue(any(a<602 and b>618 for a,b in site['observation_gaps']))

    @unittest.skipUnless(REPORT.exists(),'local development hour')
    def test_first_renaissance_gap_is_not_166_seconds_without_polls(self):
        source=json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
        s=source['network']['sites'][2]
        start=source['start']
        with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
            data=[(t-start,k,json.loads(r)['phases']) for t,k,r in db.execute(
                'SELECT received,session,payload FROM phase_samples WHERE site=? AND received>=? AND received<? ORDER BY received',
                (s['id'],start+120,start+287))]
        self.assertEqual(len(data),32)
        self.assertEqual(len({k for _,k,_ in data}),1)
        self.assertAlmostEqual(data[1][0]-data[0][0],10.40149,places=4)
        self.assertTrue(all('4' not in row for _,_,row in data[1:]))
        for p in ('2','6'):
            prior=data[0][2][p]
            self.assertEqual(prior['status'],'GREEN')
            self.assertTrue(all(row[p]==prior for _,_,row in data[1:-1]))
            self.assertEqual(data[-1][2][p]['status'],'YELLOW')
            self.assertAlmostEqual(data[-1][2][p]['received_at']-start,285.567,places=3)
            item=json.loads(REPORT.read_bytes())['sites'][2]['phases'][p]
            self.assertTrue(any(g['a']==121 and g['b']==287 for g in item['gaps']))


if __name__=='__main__':
    unittest.main()
