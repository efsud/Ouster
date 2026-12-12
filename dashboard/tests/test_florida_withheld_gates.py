import unittest

from scripts.audit_florida_withheld_gates import GateAudit, model_knots, observed_gate, predicted_gate, score, travel_bracket


def point(t, station, frame, lateral=25):
    return (100+t, 200+t, frame, station, lateral, None)


class WithheldGateTests(unittest.TestCase):
    def test_both_directions_and_both_halves_use_only_future_or_prior_heldout_frames(self):
        for departure in (True, False):
            for eastbound in (True, False):
                with self.subTest(departure=departure, eastbound=eastbound):
                    sign = 1 if eastbound else -1
                    center = 0 if departure else 20
                    gate_time = 3 if departure else 17
                    raw = [point(i/10, sign*(-10 + 10*(i/10 - gate_time)), i) for i in range(201)]
                    end = dict(hour=0, direction='eastbound' if eastbound else 'westbound',
                               side='departure' if departure else 'arrival', block='A|B',
                               clock=100+center, curve=[[0,raw[0][3]],[20,raw[-1][3]]],
                               flank=[[center,raw[center*10][3]]], accessRanges=[])
                    audit = GateAudit()
                    audit.observe(end, raw, 100, 0, (1 if departure else 19,10,0))
                    row = next(iter(audit.rows.values()))
                    self.assertEqual(row['stop']['references'], 1)
                    self.assertEqual(row['stop']['baselineInside'], 1)
                    self.assertEqual(row['stop']['candidateInside'], 1)
                    if not departure:
                        self.assertEqual(row['traversal']['baselineInside'],1)

    def test_first_second_and_reappearing_id_are_excluded(self):
        end = dict(hour=0, direction='eastbound', side='departure', block='A|B',
                   clock=100, curve=[[0,-80],[20,120]], flank=[[0,-80]], accessRanges=[])
        raw = [point(i/10, -80+i, i) for i in range(201) if i != 40]
        audit = GateAudit()
        audit.observe(end, raw, 100, 0, None)
        row = next(iter(audit.rows.values()))
        self.assertEqual(row['entryScreen'], {'unseen':1})
        self.assertEqual(row['stopScreen'], {'unseen':1})
        self.assertNotIn('traversal',row)

    def test_raw_reference_survives_when_modeled_crossing_falls_before_heldout_window(self):
        raw = [point(i/10, -80+i/2, i) for i in range(70)]
        end = dict(hour=0, direction='eastbound', side='departure', block='A|B',
                   clock=100, curve=[[0,-80],[20,320]], flank=[[0,-80]], accessRanges=[])
        audit = GateAudit()
        audit.observe(end, raw, 100, 0, None)
        row = next(iter(audit.rows.values()))
        self.assertEqual(row['entryScreen'], {'heldOut':1})
        self.assertEqual(row['entryBaselineMiss'], {'beforeScoredWindow':1})
        self.assertEqual(row['entry']['candidateMissing'], 1)

    def test_brackets_require_unique_forward_passage_and_outside_strip_geometry(self):
        raw = [point(2,-71,20), point(2.1,-70,21)]
        status, bracket = observed_gate(raw,100,0,1,-70,[])
        self.assertEqual(status,'heldOut')
        self.assertAlmostEqual(bracket[0],2)
        self.assertAlmostEqual(bracket[1],2.1)
        self.assertEqual(observed_gate(raw+[point(2.2,-72,22)],100,0,1,-70,[])[0],'nonuniqueOrReverse')
        self.assertEqual(observed_gate(raw,100,0,1,-70,[[-70,-60]])[0],'mappedAccess')
        for lateral in (-25,18,61):
            changed = [raw[0],point(2.1,-70,21,lateral)]
            self.assertIsNone(observed_gate(changed,100,0,1,-70,[])[1])

    def test_predictor_clips_at_midpoint_and_scores_missing_times_separately(self):
        curve = [[0,0],[4,16],[10,40]]
        base = model_knots(curve,(1,5),None)
        altered = model_knots(curve,(1,5),(1,5,4))
        self.assertEqual(base[-1],altered[-1])
        self.assertEqual(predicted_gate(base,0,1,16),4)
        self.assertAlmostEqual(predicted_gate(altered,0,1,16),11/3)
        self.assertIsNone(predicted_gate(altered,0,1,7))
        row = {}
        score(row,'stop',(3.6,3.7),4,11/3)
        score(row,'stop',(3.6,3.7),3.5,None)
        self.assertEqual(row['stop']['better'],1)
        self.assertEqual(row['stop']['candidateMissing'],1)
        self.assertAlmostEqual(row['stop']['pairedBaselineErrorSumS'],.3)
        self.assertEqual(row['stop']['pairedCandidateErrorSumS'],0)
        self.assertAlmostEqual(row['stop']['baselineErrorSumS'],.4)
        self.assertEqual(travel_bracket((2,2.2),(8,8.3)),(8-2.2,8.3-2))
        self.assertIsNone(travel_bracket((2,2.2),(2.1,2.3)))
