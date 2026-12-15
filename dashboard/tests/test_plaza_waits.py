"""Tests for fixed-fragment accounting and the signal-share diagnostic."""
import json
from pathlib import Path
from statistics import fmean
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))

from sr436_plaza_traversals import SPEED, TARGET, green_period, label, observed_bins
from sr436_plaza_breakdown import PUBLISHED, combine, compare, parts


class TestPlazaWaits(unittest.TestCase):
    def test_only_visible_green_onset(self):
        clock = 'GG?GGRGGGGGGY'
        self.assertEqual(green_period(clock, 0), 'unknownOnset')
        self.assertEqual(green_period(clock, 4), 'unknownOnset')
        self.assertEqual(green_period(clock, 10), 'firstFive')
        self.assertEqual(green_period(clock, 11), 'later')
        self.assertIsNone(green_period(clock, 5))
        self.assertIsNone(green_period(clock, 12))
        self.assertEqual(label(clock, 12), 'redYellow')
        self.assertEqual(label(clock, -1), 'unknown')
        self.assertEqual(label(clock, 13), 'unknown')

    def test_selected_completion_crosses_bin_with_slow_middle_cell(self):
        tracks = [dict(source_key=['A', 1], points=[[286, 0, 12], [294, 0, 2.5], [300, 0, 12]],
                       movement=dict(movement='EW'))]
        selected = {str(g): {'events': [[0, t, 300, 2]]} for g, t in [(70, 286), (50, 287), (30, 299)]}
        bins, counts = observed_bins(tracks, selected, 'R'*287+'G'*3313)
        self.assertEqual(counts[60], 1)
        self.assertEqual(bins[0]['all']['n'], 0)
        v = bins[1]['byState']['redYellow']
        self.assertEqual(v['slowOver10'], 1)
        self.assertEqual(v['crossesBin'], 1)
        self.assertAlmostEqual(v['seconds'], 14-60/SPEED)
        self.assertAlmostEqual(v['cellSeconds'][1], 12-20/SPEED)
        self.assertEqual(bins[1]['later']['green']['n'], 1)
        self.assertEqual(bins[1]['exitStates']['green']['n'], 1)
        self.assertEqual(bins[1]['free'], 0)

    def test_decomposition_and_missing_state(self):
        a = parts(dict(n=2, seconds=20), dict(trips=3, delaySeconds=18), 10, 10)
        self.assertAlmostEqual(a['mix'], .6)
        self.assertAlmostEqual(a['wait'], -.8)
        self.assertAlmostEqual(a['signed'], -.2)
        self.assertAlmostEqual(a['standardized'], 1.2)
        b = parts(dict(n=2, seconds=20), dict(trips=0, delaySeconds=0), 10, 10)
        self.assertIsNone(b['standardized'])
        self.assertEqual(b['unmatched'], -2.)
        c = parts(dict(n=0, seconds=0), dict(trips=.25, delaySeconds=50), 10, 10)
        self.assertEqual(c['standardized'], 0.)
        self.assertEqual(c['unmatched'], 5.)
        with self.assertRaises(ValueError):
            parts(dict(n=0, seconds=1), dict(trips=2, delaySeconds=0), 10, 10)

    @unittest.skipUnless(TARGET.exists(), 'Local November observations unavailable')
    def test_reference_and_independent_reweighting(self):
        study = compare()
        if PUBLISHED.exists():
            self.assertEqual(json.loads(PUBLISHED.read_bytes()), study)
        rows = [r for r in study['rows'] if r['scored']]
        self.assertEqual([r['bin'] for r in rows], [3, 4, 5, 6, 7, 8, 9, 11])
        self.assertEqual(sum(r['all']['n'] for r in rows), 647)
        self.assertEqual(sum(r['red']['n'] for r in rows), 68)
        self.assertEqual(sum(r['red']['slowOver10'] for r in rows), 66)
        for r in rows:
            pooled = [x['modelSeconds']/x['modeled'] for x in r['states'].values()
                      for _ in range(x['observed'])]
            self.assertAlmostEqual(fmean(pooled), r['standardized'])
            self.assertAlmostEqual(sum(x['signed'] for x in r['states'].values()),
                                   r['modeled']-r['observed'])
        self.assertAlmostEqual(study['overall']['mae'], 3.12234651)
        self.assertAlmostEqual(study['overall']['mixMae'], 4.01865313)
        self.assertAlmostEqual(study['complete']['mixMae'], 2.43677771)
        rows[0]['standardized'] = None
        self.assertIsNone(combine(rows)['mixMae'])
