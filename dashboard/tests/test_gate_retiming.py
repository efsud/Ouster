"""Independently let the LP allocate each block's two totals across time."""
import csv
from fractions import Fraction
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_retiming import BASE, REPORT, coarse, flat, results, series, threshold
try:
    from scipy.optimize import linprog
except ImportError:
    linprog = None


def allocate(blocks, fixed):
    # S, m, then N+1 boundary stocks and N arrivals and departures per block.
    size = 2+sum(3*len(block)+1 for block in blocks)
    eq,rhs,limits = [],[],[]
    offset = 2
    for block in blocks:
        n = len(block)
        entry = offset+n+1
        exit_ = entry+n
        for j in range(n+1):
            row = [0]*size
            row[offset+j],row[0] = 1,-1
            limits.append(row)
        for j in range(n):
            row = [0]*size
            row[offset+j],row[offset+j+1] = 1,-1
            row[entry+j],row[exit_+j] = 1,-1
            eq.append(row)
            rhs.append(0)
        # No timing constraints other than aggregate flow preservation inside
        # each block. Keep the same multiplier across blocks and periods.
        e,x = [0]*size,[0]*size
        e[entry:exit_] = [1]*n
        x[exit_:exit_+n] = [1]*n
        e[1] = -sum(r['pe'] for r in block)
        eq.extend((e,x))
        rhs.extend((0,sum(r['px'] for r in block)))
        offset+=3*n+1
    bounds = [(0,None)]*size
    if fixed:
        bounds[1] = (1,1)
    lp = linprog([1]+[0]*(size-1),A_eq=eq,b_eq=rhs,A_ub=limits,
                 b_ub=[0]*len(limits),bounds=bounds,method='highs')
    if not lp.success:
        raise ValueError(lp.message)
    return lp.fun


class Retiming(unittest.TestCase):
    def test_unrestricted_internal_reassignment_preserves_totals(self):
        group = {'am':[[dict(bin=2,pe=6,px=0),dict(bin=3,pe=0,px=6)]]}
        self.assertEqual(threshold(group)['minimum'],6)
        self.assertEqual(coarse(group)['minimum'],0)
        self.assertEqual(coarse(group)['unchanged'],0)
        self.assertEqual(coarse(group)['windows'],1)
        self.assertIsNone(coarse({**group,'pm':[]}))

    def test_no_reassignment_between_runs_or_periods(self):
        a = [dict(bin=1,pe=9,px=0)]
        b = [dict(bin=3,pe=0,px=9)]
        for groups in [{'am':[a,b]},{'am':[a],'pm':[b]}]:
            v = coarse(groups)
            self.assertEqual(v['minimum'],9)
            self.assertEqual(v['unchanged'],9)
        with self.assertRaises(ValueError):
            coarse({'am':[a+b]})
        with self.assertRaises(ValueError):
            coarse({'am':[[dict(bin=1,pe=-2,px=1),dict(bin=2,pe=2,px=0)]]})

    def test_limiting_block_uses_its_original_end(self):
        group = {'pm':[[dict(bin=7,pe=3,px=8),dict(bin=8,pe=4,px=5)]],
                 'am':[[dict(bin=2,pe=5,px=1)]]}
        v = coarse(group)
        self.assertEqual(v['minimum'],Fraction(58,12))
        self.assertEqual(v['left'],('pm',7,8,7,13))
        self.assertEqual(v['right'],('am',2,2,5,1))

    @unittest.skipUnless((BASE/REPORT).exists(),'November local gate reports')
    def test_local_report_and_boston(self):
        rows = list(results())
        with (BASE/REPORT).open(newline='') as f:
            self.assertEqual(list(csv.DictReader(f)),[flat(r) for r in rows])
        self.assertEqual(len(rows),112)
        for mask,count in [('guard',148),('timing',168)]:
            chosen = [r for r in rows if r['mask']==mask and r['archive']=='all']
            self.assertEqual(len(chosen),14)
            self.assertEqual(sum(r['blocks'] for r in chosen),count)
            self.assertFalse(any(r['current'] or r['extra_unscaled'] for r in chosen))
            self.assertEqual([(r['site'],r['direction']) for r in chosen if r['extra']],
                             [('Cranes Roost','westbound')])
        b = {r['archive']:r for r in rows if r['site']=='Boston Ave' and
             r['direction']=='westbound' and r['mask']=='guard'}
        self.assertEqual(b['all']['minimum'],Fraction(11810,171))
        self.assertTrue(b['am']['current'])
        self.assertFalse(b['pm']['current'])
        self.assertFalse(b['am']['current_unscaled'])
        self.assertEqual(b['all']['left'],('pm',7,11,792,982))
        self.assertEqual(b['all']['right'],('am',4,8,747,792))

    @unittest.skipUnless(linprog is not None and (BASE/REPORT).exists(),'November evidence and SciPy')
    def test_redistribution_lp(self):
        with (BASE/'nov-peak-gate-storage.csv').open(newline='') as f:
            saved = {(r['archive'],r['site'],r['direction'],r['mask']):r for r in csv.DictReader(f)}
        sources = {(a,s,d):rows for a,s,d,_,rows in series()}
        checked = 0
        for r in results():
            blocks = []
            periods = ('nov','am','pm') if r['archive']=='all' else [r['archive']]
            for archive in periods:
                key = archive,r['site'],r['direction']
                source = saved[(*key,r['mask'])]
                rows = sources[key]
                residual = 0
                for run in source['runs'].split(' | '):
                    first,last = map(int,run.split('-'))
                    block = rows[first-1:last]
                    blocks.append(block)
                    residual += max(0,abs(sum(z['px']-z['pe'] for z in block))-r['capacity'])
                self.assertAlmostEqual(residual,float(source['block_net_bound']))
            self.assertEqual(len(blocks),r['blocks'])
            self.assertEqual(sum(map(len,blocks)),r['bins'])
            for fixed,k in [(True,'unchanged'),(False,'minimum')]:
                self.assertAlmostEqual(allocate(blocks,fixed),float(r[k]),places=6)
                checked+=1
        self.assertEqual(checked,224)


if __name__=='__main__':
    unittest.main()
