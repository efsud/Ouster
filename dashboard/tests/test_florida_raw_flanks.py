import unittest
from scripts.audit_florida_raw_flanks import assess, flank_velocity, new_row


class RawFlankTest(unittest.TestCase):
    def test_forward_and_backward_predictions_use_the_visible_side(self):
        for dep in (True, False):
            t = 10 if dep else 15
            x = 0 if dep else 5
            sign = 1 if dep else -1
            endpoint = dict(clock=100+t, side='departure' if dep else 'arrival', direction='eastbound',
                            flank=[[t,x],[t-sign*.5,x-sign],[t-sign,x-2*sign]], curve=[[10,0],[15,5]])
            raw = [(100+t+sign*i/4, 200+t+sign*i/4, 30+sign*i, x+sign*i/2, 18+i/4, None) for i in range(7)]
            row = new_row()
            assess(endpoint,sorted(raw),100,0,row)
            row = row['outsideStrip']
            self.assertEqual((row['n'],row['candidateAvailable'],row['candidateWins']),(1,1,1))
            self.assertAlmostEqual(row['originalSumM'],1)
            self.assertAlmostEqual(row['candidateSumM'],0)

    def test_missing_frames_or_interior_points_cannot_support_an_outside_score(self):
        endpoint=dict(clock=110,side='departure',direction='eastbound',flank=[[10,0],[9,-1]],curve=[[10,0],[15,5]])
        samples=[(110+i/4,200+i/4,i,i/4,18,None) for i in range(7)]
        row=new_row()
        assess(endpoint,samples,100,0,row)
        self.assertEqual((row['measured'],row['outsideStrip']['n'],row['insideStrip']['n']),(1,0,1))
        row=new_row()
        assess(endpoint,samples[:1]+samples[2:],100,0,row)
        self.assertEqual((row['rawAnchor'],row['measured']),(1,0))

    def test_short_flank_cannot_supply_an_alternative_speed(self):
        self.assertIsNone(flank_velocity([[3,4],[2.1,2]]))
        self.assertIsNone(flank_velocity([[3,4],[1.4,2]]))
