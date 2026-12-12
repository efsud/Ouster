import unittest
from scripts.recheck_palm_boston import anchored, near_gate, close_motion


class MouthEvidenceTest(unittest.TestCase):
    gate = (100, 0, -90)
    mouth = {'outflow': True, 'inflow': True}

    def track(self, points, speed=None):
        return [(10+i*.1, 500+i*.1, i+1, x, y, speed) for i,(x,y) in enumerate(points)]

    def test_through_requires_measured_motion_on_both_sides(self):
        run=self.track([(85+i, 0) for i in range(31)],10)
        full=near_gate(run,self.gate,True,self.mouth)
        self.assertEqual(full['state'],'through')
        self.assertAlmostEqual(full['speed'],10)
        self.assertEqual(full['heading'],0)
        self.assertNotEqual(near_gate(run[:14],self.gate,True,self.mouth)['state'],'through')
        self.assertEqual(near_gate(run[:1],self.gate,True,self.mouth)['sdk'],10)
        self.assertEqual(near_gate([],self.gate,True,self.mouth)['state'],'unseen')
        self.assertNotEqual(near_gate(self.track([(115-i,0) for i in range(31)]),self.gate,True,self.mouth)['state'],'through')

    def test_measured_turn_requires_compatible_direction_and_role(self):
        run=self.track([(100,10-i) for i in range(21)],10)
        self.assertEqual(near_gate(run,self.gate,True,self.mouth)['state'],'turn_like')
        self.assertNotEqual(near_gate(run,self.gate,False,self.mouth)['state'],'turn_like')
        self.assertNotEqual(near_gate(run,self.gate,True,{'outflow':False,'inflow':True})['state'],'turn_like')

    def test_anchor_stops_at_missing_or_reversed_frames(self):
        raw=self.track([(90+i,0) for i in range(10)])
        tr={'original_receipt_end':raw[7][0],'points':[[.7,97,10]]}
        run=raw[:4]+raw[5:]
        self.assertEqual(anchored(tr,run,True,0,20),raw[5:])
        self.assertEqual(anchored(tr,run,True,0,20,2),run)
        self.assertFalse(anchored(dict(tr,points=[[.7,99,10]]),run,True,0,20))
        self.assertFalse(close_motion(raw[:4],[(p[0],p[1],p[2],p[3]+50,p[4],p[5]) for p in raw[5:]]))
