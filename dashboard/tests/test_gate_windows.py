"""Independent checks of SR-436 equal-duration storage comparisons."""
from functools import lru_cache
from itertools import product
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'scripts'))
from sr436_gate_windows import (BASE, SUMMARY, DETAILS, describe, pack, results, windows, verified)
from sr436_gate_peak_storage import series


def bound(net, capacity, sign):
    """Enumerate every disjoint set of signed subwindows, in tenths."""
    if not net:
        return 0
    return max([bound(net[1:], capacity, sign)]+[
        sign*sum(net[:i])*10-capacity+bound(net[i:], capacity, sign)
        for i in range(1,len(net)+1)])


def largest(starts,width):
    """Take or skip each eligible start. Do not use the production greedy pack."""
    @lru_cache(None)
    def best(k):
        if k>=len(starts):
            return 0
        j=k+1
        while j<len(starts) and starts[j]<starts[k]+width:
            j+=1
        return max(1+best(j),best(k+1))
    return best(0)


def row(j,d):
    return dict(bin=j,e=5,x=5+d,pe=5,px=5+d)


class GateWindows(unittest.TestCase):
    def test_one_short_block_is_unavailable(self):
        parts=[[row(1,4)],[row(3,4)]]
        v=describe(list(windows(parts,2,40)))
        self.assertEqual(v['starts'],0)
        for key in ('downstream_excess_positive','minimum_max','entry_excess_disjoint','required_storage_max'):
            self.assertIsNone(v[key])
        with self.assertRaises(ValueError):
            list(windows([[row(1,4),row(3,4)]],2,40))
        with self.assertRaises(ValueError):
            list(windows(parts,4,40))

    def test_short_peaks_and_reversals_do_not_cancel(self):
        rows=list(windows([[row(1,5),row(2,-5)]],2,40))
        self.assertEqual(rows[0]['net'],0)
        self.assertEqual(rows[0]['downstream_excess'],1)
        self.assertEqual(rows[0]['entry_excess'],1)
        self.assertEqual(rows[0]['required_storage'],5)
        self.assertEqual(describe(rows)['minimum_median'],2)

    def test_greedy_is_maximal_for_every_short_mask(self):
        for width in (1,2,3):
            for pattern in product((0,1),repeat=8):
                rows=[dict(first=i,last=i+width-1,minimum=x) for i,x in enumerate(pattern,1)]
                starts=[v['first'] for v in rows if v['minimum']>0]
                chosen=pack(rows[::-1],'minimum')
                self.assertEqual(len(chosen),largest(starts,width))
                self.assertTrue(all(b-a>=width for a,b in zip(chosen,chosen[1:])))

    @unittest.skipUnless((BASE/SUMMARY).exists(),'local November aggregate evidence')
    def test_all_archived_starts_and_costs(self):
        checked=verified()
        self.assertEqual(len(checked),252)
        data=results()[DETAILS]
        self.assertEqual(len(data),2446)
        source={(a,s,d):(cap,rows) for a,s,d,cap,rows in series()}
        for group in checked:
            key=tuple(group[k] for k in ('archive','site','direction'))
            cap,rows=source[key]
            width=group['minutes']//5
            blocked={r['bin'] for r in rows if r['gap'] or r['broken']}
            if group['mask']=='guard':
                blocked.update([1,len(rows)])
                if key[0]!='nov':
                    blocked.update(r['bin']-1 for r in rows if r['broken'])
            starts=[i for i in range(1,len(rows)-width+2) if not blocked.intersection(range(i,i+width))]
            detail=[r for r in data if all(r[k]==group[k] for k in ('archive','site','direction','mask','minutes'))]
            self.assertEqual(starts,[r['first'] for r in detail])
            self.assertEqual(largest(starts,width),group['disjoint'])
            for r in detail:
                net=[x['px']-x['pe'] for x in rows[r['first']-1:r['last']]]
                self.assertEqual(sum(net),r['net'])
                self.assertEqual(max(abs(sum(net[a:b])) for a in range(width)
                                     for b in range(a+1,width+1)),r['required_storage'])
                self.assertEqual(bound(net,cap,1)/10,r['downstream_excess'])
                self.assertEqual(bound(net,cap,-1)/10,r['entry_excess'])
            for k in ('entry_excess','downstream_excess','minimum'):
                if starts:
                    eligible=[r['first'] for r in detail if r[k]>0]
                    self.assertEqual(largest(eligible,width),group[k+'_disjoint'])
                else:
                    self.assertIsNone(group[k+'_disjoint'])


if __name__=='__main__':
    unittest.main()
