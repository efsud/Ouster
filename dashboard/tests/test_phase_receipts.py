"""Timestamp-order tests. No access to live data or simulation inputs."""
from bisect import bisect_right
from collections import Counter
from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path
import sqlite3
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from sr436_phase_receipts import (ARCHIVE,AUDIT,NOV,OUT,REPORT,aggregate,build,clusters,
    dashboard,flank_check,following,order_tests,readings,sequence)
from sr436_receipt_control import OUTPUT,build as control,perturb,single


def packet(t,color,at,ready=True,key='s'):
    data=dict(status=color,received_at=at)
    return (t,key,dict(initialized=ready,phases={'2':data}))


def parse(rows):
    return list(readings(rows,2))


class ReceiptOrder(unittest.TestCase):
    def setUp(self):
        self.rows=[packet(2,'GREEN',0),packet(4,'YELLOW',5.2),packet(8,'YELLOW',5.2)]
        self.stamps=[2,4,6,8]

    def classify(self,rows,stamps=None):
        left,*inside,right=parse(rows)
        return sequence(left,inside,right,stamps or self.stamps,0,15)

    def test_repeat_uses_the_reported_time_and_preserves_earlier_green(self):
        status,grid=self.classify(self.rows)
        self.assertEqual(status,'repeat')
        self.assertEqual(''.join(grid.values()),'GGGGYY')
        samples=parse(self.rows)
        self.assertEqual(list(clusters(samples)),[(1,2)])
        self.assertEqual(following(samples[1],samples[2]),'repeat')
        event,=order_tests(samples,self.stamps,0)
        self.assertEqual(event['lead'],1.2)
        self.assertTrue(event['beforeNextLoop'])

    def test_group_two_leads_once_and_keep_yellow(self):
        rows=self.rows[:2]+[packet(6,'RED',7.5),packet(9,'RED',7.5)]
        self.assertEqual(list(clusters(parse(rows))),[(1,3)])
        status,grid=self.classify(rows,[2,4,6,8,9])
        self.assertEqual(status,'sequence')
        self.assertEqual(''.join(grid.values()),'GGGGYYR')

    def test_reject_poor_anchors_and_disordered_events(self):
        for replacement,reason in [(packet(8,'GREEN',6),'skippedOrRefreshed'),
            (packet(8,'RED',4),'order'),(packet(8,'YELLOW',7),'skippedOrRefreshed'),
            (packet(8,'YELLOW',5.2,False),'sessionOrReadiness'),
            (packet(8,'YELLOW',5.2,key='other'),'sessionOrReadiness'),
            (packet(8,'YELLOW',-190),'badAnchor'),(packet(13,'YELLOW',5.2),'wide')]:
            self.assertEqual(self.classify(self.rows[:2]+[replacement]),(reason,None))
        self.assertEqual(self.classify(self.rows,[2,4,5.2,8]),('loopOrder',None))
        self.assertEqual(self.classify([packet(2,'GREEN',-177)]+self.rows[1:]),('expired',None))

    def test_conflicting_known_indication_missing_tick_and_unknown_neighbor(self):
        grid={1:'G',2:'Y',3:'Y'}
        self.assertIsNone(flank_check(grid,'G??YR',{1,2}))
        self.assertEqual(flank_check(grid,'G??RR',{1,2}),'knownConflict')
        self.assertEqual(flank_check(grid,'G???R',{1,2}),'mixedGap')
        self.assertEqual(flank_check(grid,'???YR',{1,2}),'unbounded')
        self.assertEqual(flank_check(grid,'Y??YR',{1,2}),'illegalFlank')

    def test_control_withholds_the_middle_and_never_mutates_reports(self):
        triple=[packet(2401,'GREEN',2385),packet(2405,'YELLOW',2404.6),packet(2408,'YELLOW',2404.6)]
        source=deepcopy(triple)
        moved=perturb(triple,2,0)
        self.assertEqual(triple,source)
        self.assertAlmostEqual(moved[1][0],2404.1)
        self.assertEqual(moved[1][2],triple[1][2])
        eligible='G'*2405+'Y'*5+'R'*1190
        one=single(moved,2,0,[2401,2406,2408],eligible)
        changed=eligible[:2401]+'R'*7+eligible[2408:]
        two=single(moved,2,0,[2401,2406,2408],changed)
        self.assertEqual(one['decision'],two['decision'])
        self.assertEqual(one['decision'],'repeat')
        self.assertGreater(one['agree'],two['agree'])
        self.assertGreater(two['falseGreen'],0)
        self.assertEqual(perturb([packet(2404.3,'GREEN',2385),*triple[1:]],2,0),[])
        self.assertIsNone(perturb(self.rows,2,0))

    @unittest.skipUnless(REPORT.exists(),'private November recording')
    def test_actual_diagnostics_and_immutable_inputs(self):
        info=json.loads(REPORT.read_bytes())
        self.assertEqual(info,build())
        self.assertEqual(dashboard(info),json.loads(OUT.read_bytes()))
        for key in ('payload','received_at','recordHash','session','tracks','eventsAt','offset'):
            self.assertNotIn('"'+key+'":',OUT.read_text())
        self.assertEqual(info['allChannels']['seconds'],401)
        group=info['through']
        self.assertEqual((group['events'],group['windows'],group['seconds']),(34,32,166))
        self.assertEqual(group['next'],dict(repeat=23,successor=9,refreshed=2))
        self.assertEqual(group['repeat']['colors'],dict(G=3,R=21,Y=30))
        self.assertEqual(group['sequence']['colors'],dict(G=6,Y=14))
        self.assertEqual(group['repeat']['greenMissingSide'],3)
        self.assertEqual(group['sequence']['greenMissingSide'],2)
        for p,expected in ((2,82),(6,84)):
            g=aggregate([v['phases'][str(p)] for v in info['sites']])
            self.assertEqual(g['seconds'],expected)
            for label in ('sequence','repeat'):
                self.assertEqual(g[label]['otherIDsComplete'],0)
        for path,digest in json.loads((AUDIT/'candidate-lock.json').read_bytes())['files'].items():
            self.assertEqual(sha256((ROOT/path).read_bytes()).hexdigest(),digest)

    @unittest.skipUnless(REPORT.exists(),'private November recording')
    def test_independent_sql_tally_against_next_recorded_loop(self):
        data=json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
        names=[s['id'] for s in data['network']['sites']]
        db=sqlite3.connect((NOV/'raw.sqlite3').resolve().as_uri()+'?mode=ro',uri=True)
        try:
            query='''SELECT site,received,payload FROM phase_samples
                WHERE received BETWEEN ? AND ? ORDER BY received'''
            samples=[(site,t,json.loads(raw)) for site,t,raw in db.execute(query,
                    (data['start']-10,data['end']+10)) if site in names]
        finally:
            db.close()
        loops=sorted(set(t for _,t,_ in samples))
        self.assertEqual((len(loops),len(samples)),(3337,5261))
        count=Counter()
        for _,t,row in samples:
            for p,reading in row['phases'].items():
                v=reading.get('received_at')
                if v is None or v<=t or int(p) not in range(1,9):
                    continue
                self.assertLess(v,loops[bisect_right(loops,t)])
                count['all']+=1
                count['through']+=p in ('2','6')
        self.assertEqual(count,dict(all=94,through=34))

    @unittest.skipUnless(OUTPUT.exists(),'private lead experiment')
    def test_control_reproduction_and_nonindependent_overlap(self):
        evidence=json.loads(OUTPUT.read_bytes())
        self.assertEqual(evidence,control())
        s=evidence['summary']
        self.assertEqual((s['tested'],s['order'],s['unique']),(205,9,441))
        self.assertEqual((s['scores']['all']['compared'],s['scores']['all']['agree']),(507,507))
        self.assertGreater(s['scores']['all']['compared'],s['unique'])
        self.assertEqual(s['scores']['all']['lost'],959)


if __name__=='__main__':
    unittest.main()
