import unittest

from scripts.audit_florida_observed_edges import Comparison, correction


def example(departure=True, eastbound=True, access=(), size=35):
    side = 1 if departure else -1
    sign = 1 if eastbound else -1
    t = 10 if departure else 30
    x = sign*(t-10)*4
    curve = [[10,0],[20,40*sign],[30,80*sign]]
    end = dict(hour=0, block='A|B', direction='eastbound' if eastbound else 'westbound',
               side='departure' if departure else 'arrival', clock=100+t,
               curve=curve, flank=[[t,x]], accessRanges=access)
    raw = [(100+t+side*i/10, 200+t+side*i/10, 100+side*i, x+sign*side*.6*i,
            min(19,17.9+i/10), None) for i in range(size+1)]
    return end, raw


class ObservedEdgeTest(unittest.TestCase):
    def test_correction_respects_both_directions_and_the_original_midpoint(self):
        for departure in (True,False):
            for eastbound in (True,False):
                end, raw = example(departure,eastbound)
                reason, (t, middle, offset) = correction(end,raw[:11],100,0)
                self.assertEqual(reason,'used')
                self.assertEqual(middle,20)
                sign = 1 if eastbound else -1
                self.assertEqual((t-10)*4*sign+offset,raw[10][3])
                trial = Comparison()
                trial.observe(end,sorted(raw),100,0)
                row = next(iter(trial.rows.values()))
                self.assertEqual(row['decisions'],{'used':1})
                g = row['outside']
                self.assertEqual((g['n'],g['wins'],g['used']), (1,1,1))
                self.assertAlmostEqual(g['baselineSumM'],6)
                self.assertAlmostEqual(g['candidateSumM'],6-2*7/9)

    def test_access_or_an_infeasible_remaining_speed_keeps_the_original_curve(self):
        end, raw = example(access=[[3,4]])
        self.assertEqual(correction(end,raw[:11],100,0)[0],'mappedAccess')
        end['accessRanges'] = []
        end['curve'] = [[10,0],[11,4],[14,4],[30,80]]
        self.assertEqual(correction(end,raw[:11],100,0)[0],'infeasibleTail')

    def test_extension_can_be_verified_before_a_later_target_arrives(self):
        end, raw = example(size=10)
        trial = Comparison()
        trial.observe(end,raw,100,0)
        row = next(iter(trial.rows.values()))
        self.assertEqual(row['decisions'], {'used':1})
        self.assertEqual((row['eligible'],row['continuousTarget'],row['outside']['n']), (1,0,0))

    def test_missing_prefix_frame_prevents_updating_even_if_id_reappears(self):
        end, raw = example()
        trial = Comparison()
        trial.observe(end,raw[:6]+raw[7:],100,0)
        row = next(iter(trial.rows.values()))
        self.assertEqual(row['decisions'], {'shortPrefix':1})
        self.assertEqual(row['continuousTarget'],0)
