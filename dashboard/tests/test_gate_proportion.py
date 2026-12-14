"""Check the relative-count hypothesis independently using bounded gate stocks."""
import csv
from fractions import Fraction
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_proportion import BASE, REPORT, bounds, flat, map_proportion, results, series
try:
    from scipy.optimize import linprog
except ImportError:
    linprog = None


def part(*counts, start=1):
    return [dict(bin=j, pe=e, px=x) for j,(e,x) in enumerate(counts,start)]


def solve(parts, storage, sign):
    # One independent starting stock per block, one common entry factor.
    size = 1+sum(len(p)+1 for p in parts)
    a, y, col = [], [], 1
    for p in parts:
        for row in p:
            eq = [0]*size
            eq[0], eq[col], eq[col+1] = row['pe'], 1, -1
            a.append(eq)
            y.append(row['px'])
            col += 1
        col += 1
    return linprog([sign]+[0]*(size-1), A_eq=a, b_eq=y,
                   bounds=[(0,None)]+[(0,storage/10)]*(size-1), method='highs')


class Proportion(unittest.TestCase):
    def test_empty_and_zero_counts_are_different(self):
        self.assertEqual(bounds({'am':[], 'pm':[part((9,0))]},10)['status'],'unsupported')
        free = bounds({'am':[part((0,2),(0,1))]},30)
        self.assertIsNone(free['upper'])
        self.assertTrue(free['unity'])
        clash = bounds({'am':[part((0,2),(0,1))]},29)
        self.assertEqual(clash['status'],'zero-entry conflict')
        self.assertEqual(clash['zero']['last'],2)
        self.assertFalse(clash['unity'])
        point = bounds({'am':[part((5,0))]},0)
        self.assertEqual((point['lower'],point['upper']),(0,0))
        self.assertFalse(point['unity'])

    def test_only_stock_resets_at_breaks(self):
        joined = bounds({'am':[part((2,3),(2,3))]},10)
        split = bounds({'am':[part((2,3)),part((2,3),start=3)]},10)
        self.assertEqual(joined['lower'],Fraction(5,4))
        self.assertFalse(joined['unity'])
        self.assertTrue(split['unity'])
        self.assertEqual(split['windows'],2)
        conflict = bounds({'am':[part((10,20))], 'pm':[part((10,1))]},10)
        self.assertEqual(conflict['status'],'incompatible')
        self.assertEqual((conflict['left']['period'],conflict['right']['period']),('am','pm'))
        self.assertEqual(flat(conflict)['lower'],'19/10')
        boundary = bounds({'am':[part((10,20))], 'pm':[part((10,18))]},10)
        self.assertEqual(boundary['lower'],boundary['upper'])
        self.assertEqual(boundary['status'],'compatible')

    def test_reject_gaps_duplicates_and_bad_counts(self):
        for rows in [[part((1,1)),part((1,1))], [part((0,-1))], [part((1.3,1))],
                     [part((1,2))+part((0,1),start=3)]]:
            with self.assertRaises(ValueError):
                bounds({'nov':rows},10)

    def test_direct_stock_enumeration(self):
        for values in product(range(3),repeat=6):
            p = part(*zip(values[::2],values[1::2]))
            for cap in [0,5,20]:
                b = bounds({'am':[p]},cap)
                for k in range(7):
                    m = Fraction(k,2)
                    states = set(range(cap+1))
                    for row in p:
                        delta = 5*k*row['pe']-10*row['px']
                        states = {z+delta for z in states if 0 <= z+delta <= cap}
                    ok = b['status']=='compatible' and b['lower']<=m and (b['upper'] is None or m<=b['upper'])
                    self.assertEqual(bool(states),ok)

    @unittest.skipUnless((BASE/REPORT).exists(),'local November aggregates')
    def test_local_export_and_conflict(self):
        view = map_proportion()
        self.assertEqual(len(view),14)
        for record in view.values():
            for mask in ('timing','guard'):
                self.assertEqual(record[mask]['all']['status'],'incompatible')
        b = view['Boston Ave','westbound']['guard']
        self.assertEqual(b['all']['windows'],106)
        self.assertEqual(b['nov']['status'],'compatible')
        self.assertFalse(b['nov']['unity'])
        self.assertEqual(b['pm']['left']['entries'],331)
        self.assertEqual(b['pm']['right']['downstream'],521)
        self.assertEqual(b['pm']['lower'],[791,662])
        self.assertEqual(b['pm']['upper'],[1129,1010])

    @unittest.skipUnless(linprog is not None and (BASE/REPORT).exists(),'SciPy and November evidence')
    def test_all_archived_intervals_against_direct_balance_program(self):
        with (BASE/'nov-peak-gate-storage.csv').open(newline='') as f:
            runs = {(r['archive'],r['site'],r['direction'],r['mask']):r['runs'] for r in csv.DictReader(f)}
        archives = {(a,s,d):(cap,rows) for a,s,d,cap,rows in series()}
        checked = 0
        for r in results():
            periods = ('am','pm','nov') if r['archive']=='all' else [r['archive']]
            parts = []
            for a in periods:
                key = a,r['site'],r['direction']
                cap,rows = archives[key]
                span = runs[(*key,r['mask'])]
                self.assertTrue(span)
                for run in span.split(' | '):
                    start,end = map(int,run.split('-'))
                    parts.append(rows[start-1:end])
            low = solve(parts,cap,1)
            if r['status']=='compatible':
                self.assertTrue(low.success)
                self.assertAlmostEqual(low.fun,float(r['lower']))
                high = solve(parts,cap,-1)
                self.assertTrue(high.success)
                self.assertAlmostEqual(-high.fun,float(r['upper']))
            else:
                self.assertEqual(low.status,2)
            checked += 1
        self.assertEqual(checked,112)


if __name__=='__main__':
    unittest.main()
