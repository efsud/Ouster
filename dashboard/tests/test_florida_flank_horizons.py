import unittest

from scripts.audit_florida_flank_horizons import HorizonComparison


def observations(*, side='departure', gap=26, skip=None, enter_strip_after=None):
    departure = side == 'departure'
    start = 100
    t = 10 if departure else 10 + gap
    step = 1 if departure else -1
    end = dict(hour=0, block='A|B', direction='westbound', side=side, clock=start+t,
               curve=[[10, 0], [10+gap, -gap]], flank=[[t, 10-t], [t-step, 10-t+2*step]])
    raw = []
    for i in range(43):
        if i == skip:
            continue
        elapsed = step*i/4
        station = 10-t-2*elapsed
        lateral = 18 if enter_strip_after is not None and abs(elapsed) >= enter_strip_after else 20
        raw.append((start+t+elapsed, 200+t+elapsed, 100+step*i, station, lateral, None))
    result = HorizonComparison()
    result.observe(end, sorted(raw), start, 0)
    return {k[-1]: v for k,v in result.rows.items()}, list(result.paired.values())


class HorizonTest(unittest.TestCase):
    def test_same_reference_on_both_sides_and_at_three_horizons(self):
        for side in ('departure', 'arrival'):
            rows, paired = observations(side=side)
            for horizon, row in rows.items():
                outside = row['outsideStrip']
                self.assertEqual((row['longEnough'], row['rawAnchor'], outside['n']), (1, 1, 1))
                self.assertEqual(outside['originalSumM'], horizon)
                self.assertEqual(outside['candidateSumM'], 0)
                self.assertEqual(outside['absoluteDisplacementSumM'], 2*horizon)
            self.assertEqual(paired, [dict(n=1, displayed2SumM=2, speed2SumM=0,
                                           displayed5SumM=5, speed5SumM=0)])

    def test_gaps_must_be_long_enough_for_disjoint_reference_measurements(self):
        rows, paired = observations(gap=11)
        self.assertEqual(rows[2]['measured'], 1)
        self.assertEqual(rows[5]['longEnough'], 0)
        self.assertEqual(rows[10]['longEnough'], 0)
        self.assertEqual(paired, [])

    def test_missing_frame_breaks_continuity_even_if_id_reappears(self):
        rows, paired = observations(skip=10)
        self.assertEqual(rows[2]['measured'], 1)
        self.assertEqual(rows[5]['measured'], 0)
        self.assertEqual(rows[10]['measured'], 0)
        self.assertEqual(paired, [])

    def test_paired_analysis_needs_outside_strip_at_both_times(self):
        rows, paired = observations(enter_strip_after=4)
        self.assertEqual(rows[2]['outsideStrip']['n'], 1)
        self.assertEqual(rows[5]['insideStrip']['n'], 1)
        self.assertEqual(paired, [])
