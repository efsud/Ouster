"""Verify minimum November storage without using the window-pair formula."""
import csv
from fractions import Fraction
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_capacity import BASE, REPORT, attach_capacity, map_proportion, results, series, threshold
from sr436_gate_proportion import bounds
try:
    from scipy.optimize import linprog
except ImportError:
    linprog = None


def part(*pairs, start=1):
    return [dict(bin=j,pe=e,px=x) for j,(e,x) in enumerate(pairs,start)]


def stock_lp(blocks, fixed):
    # S, common m, then one independent stock sequence per intact run.
    size = 2+sum(len(block)+1 for block in blocks)
    eq, rhs, ub, col = [], [], [], 2
    for block in blocks:
        for row in block:
            a = [0]*size
            a[1],a[col],a[col+1] = row['pe'],1,-1
            eq.append(a)
            rhs.append(row['px'])
            col += 1
        col += 1
    for j in range(2,size):
        a = [0]*size
        a[0],a[j] = -1,1
        ub.append(a)
    limits = [(0,None)]*size
    if fixed:
        limits[1] = (1,1)
    v = linprog([1]+[0]*(size-1),A_eq=eq,b_eq=rhs,A_ub=ub,b_ub=[0]*len(ub),
                bounds=limits,method='highs')
    if not v.success:
        raise ValueError(v.message)
    return v.fun


class Capacity(unittest.TestCase):
    def test_no_support_zero_entries_and_no_variation(self):
        self.assertIsNone(threshold({'am':[part((1,1))],'pm':[]}))
        r = threshold({'am':[part((0,3),(0,2))],'pm':[part((1,2))]})
        self.assertEqual(r['minimum'],5)
        self.assertEqual(r['left'],('am',1,2,0,5))
        self.assertIsNone(r['right'])
        self.assertEqual(threshold({'am':[part((0,0))]})['minimum'],0)
        self.assertEqual(threshold({'am':[part((3,9),(2,6))]})['minimum'],0)
        with self.assertRaises(ValueError):
            threshold({'am':[part((1,2),(1,-1))]})

    def test_common_factor_across_resets_but_no_carrying_stock(self):
        a,b = part((3,9)),part((5,2),start=3)
        self.assertEqual(threshold({'am':[a]})['minimum'],0)
        self.assertEqual(threshold({'pm':[b]})['minimum'],0)
        across = threshold({'am':[a],'pm':[b]})
        self.assertEqual(across['minimum'],Fraction(39,8))
        self.assertEqual(across['unchanged'],6)
        self.assertEqual(threshold({'am':[a,b]})['minimum'],across['minimum'])
        self.assertEqual(threshold({'am':[part((0,2)),part((0,2),start=3)]})['minimum'],2)
        self.assertEqual(threshold({'am':[part((0,2),(0,2))]})['minimum'],4)

    def test_small_instances_against_interval_intersection(self):
        for values in product(range(3),repeat=6):
            groups = {'nov':[part(*zip(values[::2],values[1::2]))]}
            r = threshold(groups)
            for cap in (0,5,10,15,20,30,50):
                v = bounds(groups,cap)
                self.assertEqual(v['status']=='compatible',10*r['minimum']<=cap)
                self.assertEqual(v['unity'],10*r['unchanged']<=cap)

    @unittest.skipUnless((BASE/REPORT).exists(),'November gate summaries')
    def test_local_table_and_extra_lane(self):
        factors = map_proportion()
        attach_capacity(BASE,factors)
        for mask in ('guard','timing'):
            rows = {k:r[mask]['all']['storageTest'] for k,r in factors.items()}
            self.assertEqual({k for k,v in rows.items() if v['possible']},{('Cranes Roost','westbound')})
            self.assertTrue(all(r['unchanged']>r['extra'] for r in rows.values()))
            boston = rows['Boston Ave','westbound']
            self.assertEqual(boston['minimum'],[24746,347])
            self.assertEqual(boston['extra'],52.2)
            self.assertEqual(boston['unchanged'],190)

    @unittest.skipUnless(linprog is not None and (BASE/REPORT).exists(),'SciPy and local November summaries')
    def test_all_periods_against_stock_linear_program(self):
        with (BASE/'nov-peak-gate-storage.csv').open(newline='') as f:
            refs = {(r['archive'],r['site'],r['direction'],r['mask']):r for r in csv.DictReader(f)}
        data = {(a,s,d):rows for a,s,d,_,rows in series()}
        checked = 0
        for r in results():
            parts = []
            archives = ('nov','am','pm') if r['archive']=='all' else (r['archive'],)
            required = []
            for p in archives:
                key = p,r['site'],r['direction']
                rec = refs[(*key,r['mask'])]
                required.append(float(rec['required_storage']))
                for run in rec['runs'].split(' | '):
                    start,end = map(int,run.split('-'))
                    parts.append(data[key][start-1:end])
            self.assertEqual(max(required),r['unchanged'])
            self.assertEqual(sum(map(len,parts)),r['bins'])
            for fixed,col in [(False,'minimum'),(True,'unchanged')]:
                self.assertAlmostEqual(stock_lp(parts,fixed),float(r[col]),delta=1e-6)
                checked += 1
        self.assertEqual(checked,224)


if __name__=='__main__':
    unittest.main()
