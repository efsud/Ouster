"""Independent checks on November peak comparisons, with optional local LP verification."""
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_peak_storage import (TARGET, peak_rows, runs, series, side_minimum, summarize)
from dashboard.tests.test_gate_storage import lp, linprog


def row(j, d, gap=False, broken=False):
    return dict(bin=j, pe=6, e=6, px=6+d, x=6+d, gap=gap, broken=broken)


class PeakStorage(unittest.TestCase):
    def test_two_one_sided_minima_over_all_paths(self):
        for deltas in product((-3, -1, 0, 2, 4), repeat=3):
            part = [row(j, d) for j, d in enumerate(deltas, 1)]
            for cap in (0, 1, 2):
                for sign in (-1, 1):
                    def paid(stocks):
                        return sum(max(0, sign*(b-a+d)) for a,b,d in zip(stocks,stocks[1:],deltas))
                    expected = min(map(paid, product(range(cap+1), repeat=4)))
                    self.assertEqual(side_minimum(part, 10*cap, sign), expected*10)
                summarize([part], cap*10)

    def test_reset_after_breaks_and_remove_edges(self):
        values = [row(1,0), row(2,4), row(3,3,broken=True), row(4,4), row(5,2,gap=True), row(6,2)]
        timing = summarize(runs(values,'am',False),40)
        self.assertEqual(timing['runs'], '1-2 | 4-4 | 6-6')
        self.assertEqual(timing['minimum'], 0)
        self.assertEqual(summarize(runs(values,'pm',True),40)['runs'], '4-4')
        self.assertEqual(summarize(runs(values,'nov',True),40)['runs'], '2-2 | 4-4')
        for k in ('per_bin','minimum','net','entries','entry_excess','required_storage'):
            self.assertIsNone(summarize([],40)[k])
        with self.assertRaises(ValueError):
            runs(values[1:], 'am', False)

    @unittest.skipUnless(TARGET.exists(), 'private archived counts')
    def test_replay_local_aggregate(self):
        result = peak_rows()
        self.assertEqual(len(result), 14)
        for mask, expected, repeat in [('timing', [238,256,98], 12), ('guard', [204,228,82], 11)]:
            rows = [r[mask] for r in result.values()]
            self.assertEqual([sum(r[k]['bins'] for r in rows) for k in ('am','pm','nov')], expected)
            self.assertEqual(sum(all(v['downstream_excess']>0 for v in r.values()) for r in rows), repeat)
        boston = result['Boston Ave','westbound']
        for mask, costs in [('timing',[176.5,321.0,3.5]), ('guard',[152.5,250.5,3.5])]:
            self.assertEqual([boston[mask][p]['downstream_excess'] for p in ('am','pm','nov')], costs)
        self.assertEqual(result['Hattaway Dr','eastbound']['guard']['am']['downstream_excess'], 0)
        self.assertEqual(result['Palm Springs Dr','westbound']['guard']['pm']['entry_excess'], 23.5)

    @unittest.skipUnless(TARGET.exists() and linprog, 'local November aggregates and SciPy')
    def test_independent_stock_optimization(self):
        for peak,site,direction,cap,rows in series():
            for guard in (True,False):
                with self.subTest(peak=peak,site=site,direction=direction,guard=guard):
                    parts = runs(rows,peak,guard)
                    estimates = summarize(parts, cap)
                    net = [[(10*(r['px']-r['pe']),)*2 for r in part] for part in parts]
                    self.assertAlmostEqual(sum(lp(g,cap) for g in net)/10,estimates['minimum'])
                    self.assertAlmostEqual(max(lp(g) for g in net)/10,estimates['required_storage'])


if __name__ == '__main__':
    unittest.main()
