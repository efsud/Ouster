"""Check the fixed-fragment comparison against independent totals and fixtures."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from sr436_hattaway_cohorts import DEST, OUTPUT, contrast, fixed_crossings, summarize


def fixture():
    tracks = [{'source_key': ['a', x], 'movement': {'movement': 'EW'}} for x in range(4)]
    # Two complete on the final 20 m, one of which spans the full approach.
    # The third and fourth pass only the downstream gate, across a bin boundary.
    selected = {}
    for g in [30, 50, 70]:
        events = [[0, 300-(g-10)/17.8816, 300, 0], [1, 298 if g == 30 else None, 300, 0],
                  [2, None, 299, 0], [3, None, 301, 0]]
        rows = [dict(n=0, stop=0, seconds=0) for _ in range(12)]
        rows[0]['stop'] = 1
        rows[1].update(n=2 if g == 30 else 1, stop=3, seconds=2-20/17.8816 if g == 30 else 0)
        selected[str(g)] = dict(events=events, rows=rows)
    return tracks, selected


class HattawayCohorts(unittest.TestCase):
    def test_fixed_distance_and_downstream_time(self):
        tracks, selected = fixture()
        result = summarize(tracks, selected)
        self.assertEqual(result['30']['bins'][0]['long']['n'], 0)
        self.assertAlmostEqual(result['30']['bins'][1]['long']['mean'], 0)
        self.assertAlmostEqual(result['30']['bins'][1]['added']['mean'], 2-20/17.8816)
        self.assertIsNone(result['50']['overall']['added']['mean'])
        self.assertIsNone(result['30']['contrast']['addedMinusLong'])

    def test_bad_fragments_and_gate_order_are_rejected(self):
        for entry in [[4, 299, 300, 0], [0, 299, 301, 0], [0, None, 300, 0], [0, 290, 300, 0]]:
            tracks, selected = fixture()
            tracks.append(tracks[0])
            selected['30']['events'][0] = entry
            with self.assertRaises(ValueError):
                list(fixed_crossings(selected, tracks))
        tracks, selected = fixture()
        tracks[1]['source_key'] = tracks[0]['source_key']
        with self.assertRaises(ValueError):
            list(fixed_crossings(selected, tracks))

    def test_weighting_uses_equal_time_mix_and_leaves_out_one_bin(self):
        def record(b, a, n, d):
            return dict(bin=b, long=dict(n=a, mean=1), added=dict(n=n, mean=d+1))
        bins = [record(1, 15, 150, 1), record(2, 90, 30, -2), record(3, 2, 30, 100)]
        c = contrast(bins)
        self.assertEqual(c['bins'], [1, 2])
        self.assertEqual(c['weight'], 45)
        self.assertEqual(c['addedMinusLong'], -1)
        self.assertEqual(c['omitOneRange'], [-2, 1])
        self.assertIsNone(contrast(bins[:1])['omitOneRange'])

    def compare(self, day):
        path = OUTPUT / f'{day}-hattaway-cohorts.json'
        if not path.exists():
            self.skipTest('Local aggregate unavailable')
        data = json.loads(path.read_bytes())
        archive = json.loads((DEST / f'{day}-1.json').read_bytes())
        self.assertEqual(archive['start'], data['start'])
        for g, report in data['gates'].items():
            self.assertEqual(len(report['bins']), 12)
            for j, item in enumerate(report['bins']):
                reference = archive['gates'][g][j]
                self.assertEqual(item['long']['n'], archive['gates']['70'][j]['n'])
                self.assertEqual(item['long']['n']+item['added']['n'], reference['n'])
                self.assertEqual(item['downstream'], reference['stop'])
                self.assertAlmostEqual(item['long']['seconds']+item['added']['seconds'], reference['seconds'])
            for label, t in report['overall'].items():
                self.assertEqual(sum(b[label]['n'] for b in report['bins']), t['n'])
                self.assertAlmostEqual(sum(b[label]['seconds'] for b in report['bins']) / t['n'], t['mean'])
                self.assertEqual(sum(b[label]['through'] for b in report['bins']), t['through'])
            # Direct standardization of the two means, independent of contrast().
            support = [b for b in report['bins'] if b['long']['n'] >= 15 and b['added']['n'] >= 15]
            weights = [min(b['added']['n'], b['long']['n']) for b in support]
            def avg(label):
                return sum(w*b[label]['seconds']/b[label]['n'] for w,b in zip(weights, support))/sum(weights)
            self.assertAlmostEqual(avg('added')-avg('long'), report['contrast']['addedMinusLong'])

    def test_november(self):
        self.compare('nov')

    def test_december(self):
        self.compare('dec')
