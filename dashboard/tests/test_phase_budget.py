"""Rebuild the November clock selections independently of the editor."""
from pathlib import Path
import json
import unittest

from scripts.build_florida_simulation import template, runs

DATA = Path(__file__).resolve().parents[2]/'data/mgctm'
NET = DATA/'validation-20261124-20261208T200100/nov24-net.json'
REPORT = DATA/'phase-study-20261214/nov-template-checks.json'


def expand(parts):
    return [v for n, v in parts for _ in range(n)]


def signature(parts):
    """Compare cycle edges per channel along with every joint color state."""
    ticks = expand(parts)
    colors = [''.join(v) for v in zip(*ticks)]
    return dict(length=len(ticks), order=[v for _, v in runs(ticks)],
                changes=[[(a,b) for a,b in zip(t,t[1:]+t[:1]) if a != b] for t in colors],
                yellow=[[n for n,v in runs(t) if v == 'Y'] for t in colors],
                red=[n for n,v in runs(ticks) if v == 'RRRRRRRR'])


class Budgets(unittest.TestCase):
    def test_unreported_and_explicit_red_are_distinct(self):
        pattern = [(2, 'RRRRRRRR'), (4, 'RR?RRRRR'), (1, 'RRRRRRRR')]
        self.assertEqual(signature(pattern)['red'], [2,1])
        self.assertEqual(signature(pattern)['changes'][2], [('R','?'),('?','R')])

    @unittest.skipUnless(REPORT.exists() and NET.exists(), 'requires aggregate November timing evidence')
    def test_template_slice_and_edit_range(self):
        network = json.loads(NET.read_bytes())
        audit = json.loads(REPORT.read_bytes())
        self.assertEqual(network['start'], audit['start'])
        for site,row in zip(network['sites'],audit['rows'],strict=True):
            before = expand(site['replay'])
            clock = {p: ''.join(t[p-1] for t in before) for p in range(1,9)}
            p, replay = template(clock,site['approaches']['E']['phases'][0])
            self.assertEqual((p,replay),(site['template'],site['replay']))
            self.assertEqual(site['name'],row['name'])
            parts = p['runs']
            reference = signature(parts)
            total = changed = 0
            lo,hi = min(0,15-parts[p['main']][0]),max(0,parts[p['side']][0]-15)
            for shift in range(lo,hi+1):
                if not shift:
                    continue
                updated = list(parts)
                for k,delta in [(p['main'],shift),(p['side'],-shift)]:
                    length,value = parts[k]
                    updated[k] = [length+delta,value]
                self.assertEqual(signature(updated),reference)
                total += 1
                changed += any(a.count('?') != b.count('?')
                               for a,b in zip(zip(*expand(parts)),zip(*expand(updated))))
            self.assertEqual(total,row['splitChecks'])
            self.assertEqual(changed,row['changesUnknown'])
