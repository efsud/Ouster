"""Cross-check archived strip-specific continuity rates and overlap bounds."""
import csv
from fractions import Fraction
from itertools import product
from pathlib import Path
import sqlite3
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_retention import BASE, FIELDS, REPORT, KEYS, compare, flat, later_gap, results


def row(n,g,c,h):
    return dict(road=sum(n),clipped=n[0],gap_free=sum(g),gap_free_clipped=g[0],
                continuous=sum(c),continuous_clipped=c[0],clean=sum(h),clean_clipped=h[0])


class Retention(unittest.TestCase):
    def test_no_common_period_is_not_zero(self):
        a=row([3,0],[2,0],[1,0],[1,0])
        b=row([0,5],[0,3],[0,1],[0,0])
        x=compare([a,b])
        self.assertIsNone(x['difference'])
        self.assertIsNone(x['outside_standardized'])
        self.assertEqual((x['weight'],x['common_bins']),(0,0))
        self.assertEqual(x['inside_rate'],0)
        self.assertIsNone(compare([a])['inside_rate'])
        self.assertEqual(x['outside_rate'],Fraction(1,2))

    def test_compare_like_periods(self):
        # Outside has more events in the high-retention period. Within each
        # period both groups have the same rate, so the adjusted gap is zero.
        a=row([80,2],[80,2],[80,2],[80,2])
        b=row([4,70],[4,70],[0,0],[0,0])
        x=compare([a,b])
        self.assertGreater(x['outside_rate'],x['inside_rate'])
        self.assertEqual(x['weight'],6)
        self.assertEqual(x['outside_standardized'],Fraction(1,3))
        self.assertEqual(x['difference'],0)

    def test_reject_inconsistent_complements(self):
        # Totals alone would miss the impossible inner subset.
        with self.assertRaises(ValueError):
            compare([row([12,3],[10,1],[10,2],[1,2])])
        with self.assertRaises(ValueError):
            compare([row([1,2],[2,0],[1,0],[1,0])])

    def test_later_receipt_gap_limits_by_exhaustive_membership(self):
        # Each crossing belongs to neither group, one, both, or both plus clean.
        allowed=[(0,0,0),(1,0,0),(0,1,0),(1,1,0),(1,1,1)]
        for n in range(1,6):
            feasible={}
            for events in product(allowed,repeat=n):
                g,c,h=map(sum,zip(*events))
                feasible.setdefault((g,c,h),set()).add(events.count((1,1,0)))
            for key,x in feasible.items():
                self.assertEqual(later_gap(n,*key),(min(x),max(x)))

    @unittest.skipUnless((BASE/REPORT).exists(),'Local November gate records')
    def test_aggregate_rows_and_sql_weighting(self):
        records=list(results())
        with (BASE/REPORT).open(newline='') as f:
            self.assertEqual(list(csv.DictReader(f)),[flat(r) for r in records])
        self.assertEqual(len(records),56)
        self.assertEqual(sum(r['difference'] is None for r in records),27)
        with (BASE/'peak-continuity-bins.csv').open(newline='') as f:
            data=list(csv.DictReader(f))
        db=sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.execute('CREATE TABLE bins (peak, site, dir, gate, g, go, c, co)')
        db.executemany('INSERT INTO bins VALUES (?,?,?,?,?,?,?,?)',
                       [[r[k] for k in KEYS.split()]+[int(r[k]) for k in
                         ('gap_free','gap_free_clipped','clean','clean_clipped')] for r in data])
        query="""WITH r AS (
            SELECT MIN(go,g-go) AS w, go AS a, g-go AS b, co, c-co AS ci
            FROM bins WHERE peak=? AND site=? AND dir=? AND gate=?)
            SELECT COUNT(*), SUM(w), SUM(w*1.0*co/a)/SUM(w), SUM(w*1.0*ci/b)/SUM(w),
                   SUM(a), SUM(b) FROM r WHERE w>0"""
        for r in records:
            n,w,x,y,a,b=db.execute(query,[r[k] for k in KEYS.split()]).fetchone()
            self.assertEqual((n,w or 0,a or 0,b or 0),
                             (r['common_bins'],r['weight'],r['outside_common'],r['inside_common']))
            if n:
                self.assertAlmostEqual(x,float(r['outside_standardized']),places=12)
                self.assertAlmostEqual(y,float(r['inside_standardized']),places=12)
                self.assertAlmostEqual(x-y,float(r['difference']),places=12)
            else:
                self.assertIsNone(r['difference'])

    @unittest.skipUnless((BASE/REPORT).exists(),'Local November gate records')
    def test_boston_and_cranes_direction_with_sensor_break_exclusions(self):
        with (BASE/'peak-continuity-bins.csv').open(newline='') as f:
            data=list(csv.DictReader(f))
        for r in results():
            if r['gate_m']!='70':
                continue
            key=r['site'],r['direction']
            if key not in [('Boston Ave','westbound'),('Cranes Roost','eastbound')]:
                continue
            subset=[{k:int(b[k]) for k in FIELDS} for b in data if not int(b['sensor_breaks'])
                    and all(b[k]==r[k] for k in KEYS.split())]
            v=compare(subset)
            if key[0]=='Boston Ave':
                self.assertGreater(v['difference'],Fraction(8,100))
                self.assertEqual(r['common_bins'],20)
                self.assertEqual(r['outside_later_gap_low'],31 if r['peak']=='am' else 5)
                self.assertEqual(r['outside_later_gap_low'],r['outside_later_gap_high'])
            else:
                self.assertLess(v['difference'],-Fraction(65,100))
                self.assertEqual(r['outside_passed'],0 if r['peak']=='am' else 1)


if __name__=='__main__':
    unittest.main()
