"""Masked single-phase study. The tests never change any recording or replay."""
from hashlib import sha256
import json
import re
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'scripts'))
from sr436_phase_edges import (ARCHIVE, AUDIT, EDGES, GUARD, OUT, PAIR, REPORT,
                               TRAIN_END, blinded, build, dashboard, evaluate,
                               metrics, propose, train_rule)


class PhaseEdges(unittest.TestCase):
    def setUp(self):
        self.tile = 'G'*24+'Y'*4+'R'*32
        self.early = 'R'+self.tile*5+'G'
        self.shifted = 'R'+('R'*5+self.tile[5:])*5+'R'
        self.cutoff = len(self.early)+GUARD
        self.clock = {2:self.early+'?'*GUARD+'RGGYYRRGGYR',
                      6:self.shifted+'?'*GUARD+'RRGYYRRRGYR',
                      4:'R'*(self.cutoff+11), 8:'?'*(self.cutoff+11)}

    def test_end_is_not_a_start_or_duration(self):
        for p in PAIR:
            rule,markers = blinded(self.clock, p, 'GY', self.cutoff)
            self.assertEqual((rule['support'], rule['joint']), (5,5))
            self.assertTrue(rule['eligible'])
            self.assertEqual([m['t'] for m in markers if m['outcome']=='marked'], [3,9])
            rule,markers = blinded(self.clock, p, 'RG', self.cutoff)
            self.assertFalse(rule['eligible'])
            self.assertTrue(all(m['outcome']=='conflict' for m in markers))

    def test_hidden_target_and_guard_cannot_change_estimates(self):
        for p in PAIR:
            for kind in EDGES:
                expected = blinded(self.clock,p,kind,self.cutoff)
                for fill in ('?','G','Y','R','RGYR'):
                    muted = self.clock | {p:self.clock[p][:self.cutoff-GUARD]+fill*35}
                    self.assertEqual(blinded(muted,p,kind,self.cutoff),expected)
                    muted[8-p] = self.clock[8-p][:self.cutoff-GUARD]+fill[0]*GUARD+self.clock[8-p][self.cutoff:]
                    self.assertEqual(blinded(muted,p,kind,self.cutoff),expected)

    def test_missing_partner_and_crossing_traffic(self):
        for kind in EDGES:
            rule = dict(eligible=True, conflicts=0, event=kind)
            self.assertEqual(propose(rule,'????',['????','????']),[])
            for color in 'GY':
                row, = propose(rule,'RGYR',['R'+color+'RR','????'])
                self.assertEqual(row['outcome'],'opposed')
            row, = propose(rule,'RGYR',['RRRR','????'])
            self.assertEqual((row['outcome'],row['sideUnknown']),('marked',True))
        with self.assertRaises(ValueError):
            propose(rule,'RGYR',['RRRR'])

    def test_earlier_exception_anywhere_blocks_copying(self):
        c = {2:self.early+'GRR',6:self.early+'GYR'}
        rule = train_rule(c,2,'GY')
        self.assertEqual((rule['support'],rule['conflicts'],rule['eligible']),(5,1,False))
        c[2] = self.early+'G?R'
        rule = train_rule(c,2,'GY')
        self.assertEqual((rule['unknown'],rule['conflicts'],rule['eligible']),(1,0,True))

    def test_too_few_cycles_but_many_observable_edges(self):
        seq = 'R'+self.tile*2+'G'+'?RGYR'*5
        r = train_rule({2:seq,6:seq},6,'GY')
        self.assertEqual((r['support'],r['exact'],r['eligible']),(2,7,False))

    def test_unknown_outcomes_and_misses_are_separate(self):
        markers = [dict(t=t, outcome='marked',sideUnknown=False) for t in (2,4,6)]
        result = metrics(evaluate(markers,'RGYR?GGRGY','GY'))
        self.assertEqual((result['exact'], result['unknown'], result['false']), (1,1,1))
        self.assertEqual((result['observed'], result['markers'], result['missed']), (2,3,1))
        with self.assertRaises(ValueError):
            evaluate(markers+markers,'RGYR?GGRGY','GY')

    @unittest.skipUnless(REPORT.exists(), 'private November test')
    def test_local_reproduction_and_privacy(self):
        report = json.loads(REPORT.read_bytes())
        self.assertEqual(build(),report)
        export = json.loads(OUT.read_bytes())
        self.assertEqual(export,dashboard(report))
        for k in ('session','received_at','payload','source_key','tracks','recordHash','replay','metadata'):
            self.assertNotIn('"'+k+'":',json.dumps(export))
        self.assertEqual(report['metadata']['polls'],5261)
        for path, digest in json.loads((AUDIT/'candidate-lock.json').read_bytes())['files'].items():
            self.assertEqual(sha256((ROOT/path).read_bytes()).hexdigest(),digest,path)

    @unittest.skipUnless(REPORT.exists(), 'private November test')
    def test_revealed_durations_and_plaza_counterexample(self):
        sites = json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())['network']['sites']

        def clock(i,p):
            return ''.join(s[p-1]*n for n,s in sites[i]['replay'])

        for p, expected in ((2,[118,124,141,148,129]), (6,[137,169,154,157,178])):
            pulses = re.findall(r'(?<=R)G+(?=Y)', clock(3,p)[TRAIN_END:])
            self.assertEqual([len(x) for x in pulses],expected)
        self.assertEqual(clock(4,6)[2775:2777],'GY')
        self.assertEqual(clock(4,2)[2775:2812],'G'*31+'?'*5+'R')

    @unittest.skipUnless(REPORT.exists(), 'private November test')
    def test_all_fourteen_by_direct_transition_enumeration(self):
        report = json.loads(REPORT.read_bytes())
        raw = json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())
        times = set()
        for i,site in enumerate(raw['network']['sites']):
            records = [s for n,s in site['replay'] for _ in range(n)][TRAIN_END:]
            for p in PAIR:
                for kind in EDGES:
                    actual = {j for j in range(1,len(records))
                              if records[j-1][p-1]+records[j][p-1]==kind}
                    partner = {j for j in range(1,len(records))
                               if records[j-1][7-p]+records[j][7-p]==kind}
                    row = report['sites'][i]['phases'][str(p)][kind]
                    score = row['scores']
                    self.assertEqual({e['t'] for e in row['events']},actual|partner)
                    self.assertEqual(score['observed'],len(actual))
                    self.assertEqual(score['blindExact'],len(actual & partner))
                    self.assertEqual(row['rule']['eligible'],i==3 and kind=='GY')
                    if row['rule']['eligible']:
                        self.assertEqual((score['exact'],score['sideUnknown']),(5,5))
                        self.assertEqual(actual,partner)
                        times.update(actual)
        self.assertEqual(len(times),5)
        self.assertEqual(report['summary']['RG']['blindFalse'],81)
        end = report['summary']['GY']
        self.assertEqual((end['exact'],end['observed'],end['missed']),(10,63,53))
        self.assertEqual((end['blindExact'],end['blindFalse'],end['blindUnknown']),(16,42,5))


if __name__=='__main__':
    unittest.main()
