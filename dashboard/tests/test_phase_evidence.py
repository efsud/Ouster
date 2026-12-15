import json
import sys
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from sr436_phase_evidence import AUDIT, PHASES, cycles, describe, green_times, recover, relationship, validation
from build_plaza_gap_study import partial_channel


def clock(n):
    return {p:'?'*n for p in PHASES}


def poll(t,color,changed,session='local',initialized=False):
    return (t,session,dict(initialized=initialized,phases={'2':dict(status=color,received_at=changed)}))


class PhaseEvidence(unittest.TestCase):
    def test_no_copy_from_previous_session_or_stale_epoch(self):
        rows=[poll(0,'GREEN',-1),poll(5,'GREEN',-1),poll(7,'GREEN',6,'next'),
              poll(20,'GREEN',6,'next'),poll(24,'GREEN',6,'next')]
        self.assertEqual(partial_channel(rows,0,25,2),'?'*25)

    def test_supported_transition_preserves_yellow(self):
        rows=[poll(0,'GREEN',0),poll(5,'YELLOW',3),poll(10,'RED',8)]
        self.assertEqual(partial_channel(rows,0,10,2),'GGGYYYYYRR')

    def test_preserve_known_and_discard_conflicting_green(self):
        old,new=clock(8),clock(8)
        old[2]='GGYYRR??'
        new[2]='??????GG'
        new[4]='GGGYYRRR'
        repaired,rejected=recover(old,new,{2,6},{4,8})
        self.assertEqual(repaired[2],'GGYYRRGG')
        self.assertEqual(repaired[4],'??GYYRRR')
        self.assertEqual(rejected['crossing_green'],2)
        self.assertEqual(old[2],'GGYYRR??')

    def test_green_to_red_without_yellow_is_not_filled(self):
        old,new=clock(4),clock(4)
        old[2]='GG?R';new[2]='??RR'
        self.assertEqual(recover(old,new,{2,6},{4,8})[0][2],'GG?R')

    def test_equal_time_does_not_prove_synchronized_greens(self):
        left='G'*20+'Y'*4+'R'*36
        right='R'*29+'G'*20+'Y'*4+'R'*7
        t=clock(62)
        t[2]='R'+left+'G';t[4]='R'+right+'G'
        windows=cycles(t)
        self.assertEqual(windows,[(1,61)])
        stats=relationship(t,windows,2,4)
        self.assertEqual([stats[v] for v in ('both','equalGreen','overlap','identical')],[1,1,0,0])
        t[4]='?'*62
        self.assertEqual(relationship(t,windows,2,4)['complete'],0)
        self.assertEqual(describe(t)['allChannels'],0)
        t[2]=t[2][:7]+'?'+t[2][8:]
        self.assertEqual(cycles(t),[])

    def test_green_edges_must_be_visible(self):
        self.assertEqual(green_times('GGYRGGGYRRGG?RGG')['n'],1)
        self.assertEqual(green_times('GGYRGGGYRRGG?RGG')['median'],3)
        self.assertIsNone(green_times('?GG?')['median'])

    def test_no_poll_means_no_prediction(self):
        truth=clock(3600)
        truth[2]='G'*3600
        out=validation([],0,truth)
        self.assertEqual(sum(x['greenAbstain'] for x in out),1200)
        self.assertEqual(sum(x['emitted'] for x in out),0)

    @unittest.skipUnless((AUDIT/'nov-signals.json').exists(),'local archived clocks')
    def test_renaissance_and_coverage(self):
        sites=json.loads((AUDIT/'nov-signals.json').read_bytes())['sites']
        self.assertEqual(len(sites),7)
        self.assertEqual(sum(s['polls'] for s in sites),5261)
        for s in sites:
            for r in s['bins']:
                self.assertEqual(sum(r[k] for k in ('known','unknown','addedRed','addedGreen','addedYellow')),300)
        self.assertEqual(sum(s['observed']['pairs']['2-4']['both'] for s in sites),15)
        self.assertEqual(sum(s['observed']['pairs']['2-4']['overlap'] for s in sites),0)
        self.assertEqual(sites[2]['observed']['pairs']['2-4']['both'],0)
        first=''.join(state[1]*n for n,state in sites[2]['replay'])[:620]
        self.assertEqual((first.count('?'),first.count('G')),(226,225))


if __name__=='__main__':
    unittest.main()
