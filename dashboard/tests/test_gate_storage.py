"""Independent conservation checks on aggregate November counts."""
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_storage import (BASE, MASKS, METHODS, TARGET, blocks, inputs,
                                limits, map_rows, measure, required_capacity, solve)
try:
    from scipy.optimize import linprog
except ImportError:
    linprog = None


def lp(ranges, cap=None):
    """Independent LP on boundary stocks, nonnegative source/sink and net readings.

    With cap=None, require zero discrepancy and minimize peak stock instead.
    """
    n = len(ranges)
    size = 4*n+2
    objective = [0]*size
    bounds = [(0, cap)]*(n+1) + list(ranges) + [(0, 0 if cap is None else None)]*(2*n) + [(0,None)]
    equal, upper = [], []
    for j in range(n):
        eq = [0]*size
        eq[j], eq[j+1], eq[n+1+j] = -1, 1, 1
        eq[2*n+1+j], eq[3*n+1+j] = -1, 1
        equal.append(eq)
        if cap is not None:
            objective[2*n+1+j] = objective[3*n+1+j] = 1
    if cap is None:
        objective[-1] = 1
        for j in range(n+1):
            inequality = [0]*size
            inequality[j], inequality[-1] = 1, -1
            upper.append(inequality)
    result = linprog(objective, A_eq=equal, b_eq=[0]*n, A_ub=upper or None,
                     b_ub=[0]*len(upper) if upper else None, bounds=bounds, method='highs')
    if not result.success:
        raise AssertionError(result.message)
    return result.fun


class Storage(unittest.TestCase):
    def test_small_stock_paths(self):
        # Minimize over every discrete stock path. At fixed stock change a
        # residual is exactly the distance to the allowed discrepancy range.
        choices = [(-3,-3), (-2,0), (-1,2), (0,0), (1,3), (3,3)]
        for cap in range(3):
            for seq in product(choices, repeat=3):
                def cost(stock):
                    return sum(min(abs(stock[j+1]-stock[j]+d) for d in range(lo,hi+1))
                               for j,(lo,hi) in enumerate(seq))
                optimum = min(map(cost, product(range(cap+1),repeat=4)))
                self.assertEqual(solve(seq,cap)[0], optimum)

    def test_sign_reversal_and_free_endpoints(self):
        amount, cert = solve([(80,80),(-90,-90),(70,70)], 40)
        self.assertEqual(amount,120)
        self.assertEqual(cert, ((0,1,'+',40),(1,2,'-',50),(2,3,'+',30)))
        self.assertEqual(solve([(40,40),(-40,-40)],40), (0,()))
        self.assertEqual(solve([],40), (0,()))
        for data,cap in [([(3,2)],2), ([(3,4)],-1), ([(0.,1)],2)]:
            with self.assertRaises(ValueError):
                solve(data,cap)

    def test_reset_excluded_bins_and_preserve_empty(self):
        rows = [dict(bin=i,screened=i!=2,x=4,px=4,e=0,pe=0) for i in range(1,4)]
        parts = blocks(rows,'screened')
        self.assertEqual(measure(parts,'envelope',40)['minimum'],0)
        self.assertEqual(measure([[rows[0],rows[2]]],'envelope',40)['minimum'],4)
        self.assertIsNone(measure([],'sampled',40)['minimum'])
        self.assertIsNone(required_capacity([]))
        self.assertEqual(required_capacity(parts),4)

    @unittest.skipUnless(TARGET.exists(),'private November aggregates')
    def test_boston_and_unsupported_directions(self):
        cases = map_rows()
        self.assertEqual(len(cases),14)
        wb = cases['Boston Ave','westbound']
        self.assertEqual(wb['strict']['kept'],[1,4,7,8])
        self.assertEqual(wb['bins'][6],[158,221,175,222])
        self.assertEqual(wb['strict']['envelope'],2.5)
        self.assertEqual(wb['strict']['required'],46)
        self.assertEqual(wb['all']['envelope'],312.5)
        self.assertEqual(cases['Hattaway Dr','eastbound']['strict']['required'],70)
        self.assertIsNone(cases['Hattaway Dr','westbound']['strict']['envelope'])
        self.assertEqual(cases['Cranes Roost','eastbound']['strict']['envelope'],0)
        for mask, kept, positive in [('all',168,12), ('screened',69,7), ('strict',48,7)]:
            self.assertEqual(sum(len(r[mask]['kept']) for r in cases.values()),kept)
            self.assertEqual(sum((r[mask]['envelope'] or 0)>0 for r in cases.values()),positive)

    @unittest.skipUnless(TARGET.exists() and linprog, 'local November aggregates and SciPy')
    def test_linear_programs_match_all_supported_blocks(self):
        for site,direction,capacity,rows in inputs(BASE):
            for mask in MASKS:
                parts = blocks(rows,mask)
                if not parts:
                    continue
                with self.subTest(site=site,direction=direction,mask=mask):
                    capacities = []
                    for method in METHODS:
                        total = 0
                        for part in parts:
                            ranges = [limits(r,method) for r in part]
                            total += lp(ranges,capacity)
                            if method=='envelope':
                                capacities.append(lp(ranges))
                        self.assertAlmostEqual(total/10,measure(parts,method,capacity)['minimum'])
                    self.assertAlmostEqual(max(capacities)/10,required_capacity(parts))


if __name__ == '__main__':
    unittest.main()
