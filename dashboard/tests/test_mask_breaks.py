"""Synthetic negative controls and local checks for the Nov 24 poll experiment."""
from contextlib import closing
from hashlib import sha256
import sqlite3
from pathlib import Path
import json
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from sr436_mask_breaks import (ARCHIVE,AUDIT,MODES,NOV,OUTPUT,PAIR,TRAIN_END,build,
                               experiment,load_polls,plan,predict,
                               score,triggers)


def poll(t,color='GREEN',at=2400,session='a',ready=True,cross=None):
    values={'2':dict(status=color,received_at=at)}
    if cross:
        values['4']=dict(status=cross,received_at=t)
    return (t,session,dict(initialized=ready,phases=values))


class PollBreak(unittest.TestCase):
    def test_unseen_receipts_do_not_decide_a_hypothesis(self):
        rows=[poll(2400),poll(2403),poll(2406),poll(2411),poll(2416)]
        def decide(data):
            status,j,k,stop=next(plan(data,2,'fixed'))
            self.assertEqual((status,j,k),('test',0,3))
            return predict(data[j],data[k:],2,stop)
        first=decide(rows)
        rows[1]=poll(2403,'YELLOW',2402,cross='GREEN')
        rows[2]=poll(2406,'RED',2406,ready=False)
        self.assertEqual(decide(rows),first)
        # A stale cache can return to the old reading after actual changes.
        clock={2:'G'*2402+'Y'*4+'R'*5+'G'*1189,4:'R'*3600,8:'?'*3600}
        case=experiment(rows,clock,2,'fixed')['tests'][0]
        self.assertTrue(case['hiddenDifferent'])
        self.assertTrue(case['hiddenInvalid'])
        self.assertEqual(case['scores']['exact']['falseGreen'],9)
        self.assertEqual(case['scores']['exact']['sideUnknown'],11)

    def test_plan_ignores_missing_or_out_of_range_brackets(self):
        self.assertEqual(next(plan([poll(2400),poll(2412)],2,'fixed'))[0],'nothingToHide')
        self.assertEqual(next(plan([poll(2400),poll(2410),poll(2415.1)],2,'fixed'))[0],'over15')
        self.assertEqual(next(plan([poll(2400),poll(2410),poll(2415)],2,'fixed'))[0],'test')
        self.assertEqual(next(plan([poll(3592),poll(3601)],2,'fixed'))[0],'censored')

    def test_tail_requires_continuity_and_stops_before_the_first_change(self):
        post=[poll(2411),poll(2416),poll(2420,'YELLOW',2418.2),poll(2424,'RED',2423)]
        r=predict(poll(2400),post,2,2424)
        self.assertEqual(r['guesses']['exact'],'G'*11)
        self.assertEqual(r['tail'],'G'*8+'?'*5)
        self.assertEqual(r['reset'],'?'*9+'YYYR')
        for replacement in (poll(2422),poll(2416,ready=False),poll(2416,session='b'),
                            poll(2416,at=2416),poll(2416,cross='YELLOW'),poll(2416,'RED',2416)):
            r=predict(poll(2400),[poll(2411),replacement],2,2424)
            self.assertEqual(r['tail'],'?'*13)

    def test_changes_and_timestamp_refreshes(self):
        for x,expected in [(poll(2411,session='b'),'invalid'),(poll(2411,ready=False),'invalid'),
                           (poll(2411,at=2412),'invalid'),(poll(2411,at=2220),'invalid'),
                           (poll(2411,at=2409),'refreshed'),(poll(2411,'RED',2409),'colorChange'),
                           (poll(2411,cross='GREEN'),'opposed')]:
            r=predict(poll(2400),[x],2,2420)
            self.assertEqual(r['reason'],expected)
            self.assertEqual(r['guesses']['exact'],'?'*11)
            self.assertEqual(r['guesses']['same']=='G'*11,expected=='refreshed')
        r=predict(poll(2400,at=2230),[poll(2412,at=2411)],2,2420)
        self.assertEqual(r['guesses']['hold'],'G'*11+'?')

    def test_trigger_uses_only_a_fresh_observed_green_after_red(self):
        rows=[poll(2399,'RED',2398),poll(2400),poll(2420,'RED',2418),
              poll(2422,at=2421),poll(2426,'RED',2425),poll(2428,at=2427)]
        self.assertEqual(list(triggers(rows,2,'onset')),[(3,2602)])
        self.assertEqual(list(triggers(rows,2,'onset')),list(triggers(rows[:4],2,'onset')))

    def test_no_coverage_and_no_evidence_differ(self):
        actual={2:'GGR??',4:'GRR??',8:'?RR??'}
        result=score(actual,2,0,'G?GGR')
        self.assertEqual((result['green'],result['falseGreen'],result['unknown']),(2,1,2))
        self.assertEqual((result['sideConflict'],result['abstainGreen']),(1,1))

    @unittest.skipUnless(OUTPUT.exists(),'private November archive')
    def test_renaissance_target_would_be_rejected(self):
        source=json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
        site=source['network']['sites'][2]
        with closing(sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)) as db:
            rows=load_polls(db,site,source['start'])
        left,right=[(x,y) for x,y in zip(rows,rows[1:]) if x[0]<130 and y[0]-x[0]>10][0]
        for p in PAIR:
            self.assertEqual(left[2]['phases'][str(p)],right[2]['phases'][str(p)])
            self.assertFalse(left[2]['initialized'])
            self.assertFalse(right[2]['initialized'])
            r=predict(left,[z for z in rows if right[0]<=z[0]<=300],p,300)
            self.assertEqual(r['reason'],'invalid')
            self.assertNotIn('G',r['guesses']['exact']+r['tail'])

    @unittest.skipUnless(OUTPUT.exists(),'private November archive')
    def test_reproduce_scores_and_preserve_sources(self):
        r=json.loads(OUTPUT.read_bytes())
        self.assertEqual(r,build())
        f=r['summary']['fixed']
        self.assertEqual((f['tests'],f['unique'],f['byReason']['exact']),(54,27,50))
        self.assertEqual((f['totals']['hold']['falseGreen'],f['totals']['hold']['missedGreen']),(18,7))
        self.assertEqual((f['totals']['exact']['agree'],f['totals']['exact']['known']),(556,608))
        self.assertEqual((f['totals']['reset']['compared'],f['totals']['trial']['compared']),(5636,8923))
        onset=r['summary']['onset']
        self.assertEqual((onset['tests'],onset['comparable']),(76,11))
        for site in r['sites']:
            for phase in site['channels'].values():
                for mode in MODES:
                    times=set()
                    for case in phase[mode]['tests']:
                        t=set(range(case['a'],case['stop']))
                        self.assertFalse(t & times)
                        self.assertGreaterEqual(min(t),TRAIN_END)
                        self.assertLess(max(t),3600)
                        times.update(t)
                        for v in case['scores'].values():
                            self.assertLessEqual(v['agree'],v['compared'])
                            self.assertEqual(v['green']-v['falseGreen']+v['missedGreen']+v['abstainGreen'],
                                             v['realGreen'])
        for path,digest in json.loads((AUDIT/'candidate-lock.json').read_bytes())['files'].items():
            self.assertEqual(sha256((ROOT/path).read_bytes()).hexdigest(),digest)

    @unittest.skipUnless(OUTPUT.exists(),'private November archive')
    def test_published_controls_and_privacy(self):
        from publish_sr436_mask_breaks import OUT,export
        data=json.loads(OUT.read_bytes())
        self.assertEqual(data,export())
        boston=data['sites'][6]['phases']['6']['cuts'][-1]
        self.assertEqual((boston['a'],boston['b'],boston['falseGreen']),(3304,3318,13))
        self.assertFalse(boston['accepted'])
        for key in ('received_at','session','tracks','source_key','recordHash','payload'):
            self.assertNotIn('"'+key+'":',json.dumps(data))


if __name__=='__main__':
    unittest.main()
