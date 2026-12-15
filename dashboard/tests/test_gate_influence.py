"""Reconstruct deleted blocks explicitly and solve each bounded-stock program."""
import csv
from itertools import accumulate
import unittest

from dashboard.tests.test_gate_proportion import linprog, part, solve
from sr436_gate_influence import BASE, REPORT, attach_influence, cases, results, series
from sr436_gate_proportion import map_proportion
from sr436_gate_capacity import attach_capacity


class Influence(unittest.TestCase):
    def test_cut_resets_stock_but_does_not_join_counts(self):
        data = {'am':[part((0,2),(0,0),(0,2))], 'pm':[part((1,1))], 'nov':[part((0,0))]}
        checks = {(r['kind'],r['omitted'],r['bin']):r for r in cases(data,20)}
        self.assertEqual(checks['full',None,None]['current'],'conflict')
        cut = checks['bin','am',2]
        self.assertEqual((cut['bins'],cut['windows']),(4,4))
        self.assertTrue(cut['current_unchanged'])
        self.assertEqual(checks['bin','pm',1]['extra'],'unsupported')
        self.assertIsNone(checks['bin','nov',1]['current_unchanged'])
        self.assertEqual(checks['period','pm',None]['current'],'conflict')
        self.assertEqual(checks['period','am',None]['current'],'possible')

    def test_keeps_one_factor_across_all_surviving_runs(self):
        data = {'am':[part((10,20)),part((10,1),start=3)],
                'pm':[part((0,0))], 'nov':[part((0,0))]}
        checks = list(cases(data,10))
        self.assertEqual(checks[0]['current'],'conflict')
        cuts = [r for r in checks if r['kind']=='bin' and r['omitted']=='am']
        self.assertEqual([r['bin'] for r in cuts],[1,3])
        for r in cuts:
            self.assertEqual(r['current'],'possible')
            self.assertFalse(r['current_unchanged'])

    @unittest.skipUnless((BASE/REPORT).exists(),'local November reports')
    def test_archived_map_evidence(self):
        view = map_proportion()
        attach_capacity(BASE,view)
        attach_influence(BASE,view)
        attach_influence(BASE,view)
        for mask,n in [('guard',38),('timing',43)]:
            summary = {k:r[mask]['all']['influence'] for k,r in view.items()}
            b = summary['Boston Ave','westbound']
            self.assertEqual((b['usable'],b['current'],b['extra']),(n,n,n))
            self.assertTrue(all(k==['conflict','conflict'] for k in b['periods'].values()))
            self.assertEqual(summary['Essex Ave','westbound']['periods']['nov'],['possible']*2)
            self.assertEqual([k for k,v in summary.items() if v['usable']!=v['current']],
                             [('Cranes Roost','westbound')])
            self.assertEqual(sum(v['unsupported'] for v in summary.values()),0)

    @unittest.skipUnless(linprog is not None and (BASE/REPORT).exists(),'SciPy and November reports')
    def test_every_omission_independently(self):
        with (BASE/'nov-peak-gate-storage.csv').open(newline='') as f:
            spans = {(r['archive'],r['site'],r['direction'],r['mask']):r['runs'] for r in csv.DictReader(f)}
        archives = {(a,s,d):(cap,rows) for a,s,d,cap,rows in series()}
        total = 0
        for r in results():
            parts = []
            for period in ('am','pm','nov'):
                if r['kind']=='period' and period==r['omitted']:
                    continue
                key = period,r['site'],r['direction']
                cap,rows = archives[key]
                self.assertEqual(cap,round(10*r['capacity']))
                for run in spans[(*key,r['mask'])].split(' | '):
                    first,last = map(int,run.split('-'))
                    i = r['bin'] if period==r['omitted'] else None
                    if i is not None and first<=i<=last:
                        parts.extend(p for p in [rows[first-1:i-1],rows[i:last]] if p)
                    else:
                        parts.append(rows[first-1:last])
            self.assertEqual(sum(map(len,parts)),r['bins'])
            self.assertEqual(sum(len(p)*(len(p)+1)//2 for p in parts),r['windows'])
            stocks = [list(accumulate((v['pe']-v['px'] for v in p),initial=0)) for p in parts]
            required = max(max(z)-min(z) for z in stocks)
            for key,capacity in [('current',cap),('extra',cap+87)]:
                test = solve(parts,capacity,1)
                self.assertIn(test.status,(0,2))
                self.assertEqual(r[key],'possible' if test.success else 'conflict')
                self.assertEqual(r[key+'_unchanged'],10*required<=capacity)
                total+=1
        self.assertEqual(total,2436)


if __name__=='__main__':
    unittest.main()
