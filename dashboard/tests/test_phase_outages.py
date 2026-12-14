"""Fixtures for the SR-436 phase forecast stress test."""
from pathlib import Path
import json
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'scripts'))
from sr436_phase_outages import (AUDIT, GUARD, METHODS, PHASES, build, circular_events, forecast,
                                 linked_pulses, match_starts, relationships, score, train)


class Outages(unittest.TestCase):
    def test_representative_is_a_complete_recorded_pair(self):
        tiles = ['G'*g+'Y'*4+'R'*r for g,r in ((20,36),(22,36),(38,35))]
        seq = 'R'+''.join(tiles)+'G'
        model = train({p:seq for p in (2,6)})[1]
        self.assertEqual(model['representative'][2], {p:tiles[1] for p in (2,6)})
        self.assertEqual(model['latest'][2][2], tiles[2])

    def test_auxiliary_export(self):
        from publish_sr436_outages import OUT, export
        if not OUT.exists():
            self.skipTest('local forecast export')
        data = json.loads(OUT.read_bytes())
        self.assertEqual(data, export())
        for key in ('recordHash', 'session', 'source_key', 'payload', 'tracks'):
            self.assertNotIn('"'+key+'":', json.dumps(data))
        result = data['summary']['long']['representative']
        self.assertEqual((result['known'],result['scored'],result['agree']), (16640,11974,8865))
        self.assertEqual((result['falseGreen'],result['missedGreen']), (1340,1582))
        essex = data['sites'][3]
        self.assertEqual(essex['early']['pairs']['2-6']['endLag']['same'], 8)
        self.assertEqual(essex['late']['pairs']['2-6']['endLag']['same'], 5)
        self.assertEqual(essex['late']['pairs']['2-6']['greenDifference']['same'], 0)

    def setUp(self):
        tile = 'G'*24 + 'Y'*4 + 'R'*32
        self.clock = {2: 'R' + tile*14, 6: 'G' + (tile[6:]+tile[:6])*14}

    def test_cutoff_and_guard_are_hidden(self):
        t = 400
        normal = forecast(self.clock, t, 300)
        for bit in ('?', 'R', 'Y', 'G'):
            masked = {p:values[:t-GUARD]+bit*500 for p,values in self.clock.items()}
            self.assertEqual(normal, forecast(masked, t, 300))
        for method in METHODS:
            for p in self.clock:
                self.assertEqual(normal[1][method][p], self.clock[p][t:t+300])

    def test_sparse_and_stale_history_abstain(self):
        info, rings = train({p:s[:115] for p,s in self.clock.items()})
        self.assertEqual(info['n'], 1)
        self.assertEqual(rings, {})
        late = {p:s+'?'*380 for p,s in self.clock.items()}
        info, predictions = forecast(late, 1210, 10)
        self.assertIn('recent', info['reason'])
        self.assertEqual(predictions['representative'][6], '?'*10)

    def test_illegal_repeat_edges_are_rejected(self):
        for seq in ('GGGR', 'GRY', 'G?YRR', 'GYYG', 'RGYRGY'):
            self.assertIsNone(circular_events(seq))
        self.assertEqual(circular_events('GYYRRG'), {'GY':1,'YR':3,'RG':5})

    def test_ordered_matches_have_no_reuse(self):
        self.assertEqual(match_starts([10, 80], [66, 95]), ((10,66),(80,95)))
        self.assertEqual(match_starts([9,36], [35]), ((36,35),))
        self.assertEqual(match_starts([10], [71]), ())

    def test_censor_incomplete_pulses(self):
        result = score('RRGGYYR??RRGG', 'RGGGYYRRGYRRG')
        self.assertEqual(result['known'], 11)
        self.assertEqual(result['durations'], 1)
        self.assertEqual(result['durationAbs'], 1)
        self.assertEqual(result['unscorableStarts'], 1)
        self.assertEqual(result['matchedStarts'], 2)
        self.assertEqual(result['falseGreen'], 1)
        self.assertEqual(result['missedGreen'], 1)
        self.assertEqual(score('RRGGYYR', '?'*7)['abstainGreen'], 2)

    def test_linked_overlap_needs_clean_edges_and_no_ambiguity(self):
        self.assertEqual(linked_pulses('RRGGGGYYR','RGGGGGYYR'), [(-1,0,1)])
        self.assertEqual(linked_pulses('RRGGGGYYR','?GGGGGYYR'), [])
        self.assertEqual(linked_pulses('RGGGGGGGGGY','RGGYRRGGYRR'), [])

    def test_ring_order_and_true_lag_are_different(self):
        channels = {p:'?'*841 for p in PHASES} | self.clock
        pair = relationships(channels)['pairs']['2-6']
        self.assertEqual(pair['startLag']['median'], -6)
        self.assertEqual(pair['endLag']['median'], -6)
        self.assertEqual(pair['withinCycleOrder']['median'], 54)
        self.assertEqual(pair['greenDifference']['median'], 0)
        self.assertEqual(pair['identical'], 0)

    @unittest.skipUnless((AUDIT/'nov-outages.json').exists(), 'local November study')
    def test_archived_aggregate(self):
        report = json.loads((AUDIT/'nov-outages.json').read_bytes())
        self.assertEqual(build(), report)
        for site in report['sites']:
            self.assertEqual(len(site['early']['pairs']), 28)
            for row in [site['long'], *site['rolling']]:
                for method in METHODS:
                    if method in row['training']:
                        chosen = row['training'][method]
                        self.assertLess(chosen['sourceStart']+chosen['cycle'],row['cutoff']-GUARD)
                    for result in row['scores'][method].values():
                        self.assertLessEqual(result['scored'], result['known'])
                        self.assertEqual(result['green']-result['missedGreen'],
                                         result['predictedGreen']-result['falseGreen'])
                        self.assertLessEqual(result['matchedStarts'],result['actualStarts'])
                        self.assertLessEqual(result['matchedStarts'],result['predictedStarts'])
        self.assertEqual(report['summary']['long']['latest']['known'],
                         report['summary']['rolling']['latest']['known'])


if __name__ == '__main__':
    unittest.main()
