"""Recompute movement clocks and service from local, sealed November inputs."""
from collections import Counter
from itertools import pairwise
from math import fsum
import unittest

from dashboard.tests.test_graph_study import CHAIN, load
from dashboard.tests.test_sandbox_study import ROOT, PHASES, path_of, load_chain

MODEL = ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-ctm.json'
REPORTS = ROOT/'data/mgctm/phase-study-20261214/nov-signals.json'
WEB = ROOT/'dashboard/static/florida-simulation-service-coverage.local.json'
STEPS = ['all', 'eligible', 'green', 'complete', 'seam']


def ticks(site):
    return [state for n, state in site['replay'] for _ in range(n)]


def windows(states, required):
    """Independently enumerate and check nested reporting tests."""
    ranges = set()
    for p in (1, 5):
        rises = [i for i in range(1, 3600) if states[i][p] == 'G' and states[i-1][p] in 'RY']
        ranges.update((a, b) for a, b in pairwise(rises) if 40 <= b-a <= 360)
    for a, b in sorted(ranges):
        block = states[a:b]
        first, end = states[a], states[b]
        group = ('train' if b <= 1200 else 'validation' if 1200 <= a and b <= 1800
                 else 'later' if a >= 1800 else 'straddling')
        channels = [''.join(c) for c in zip(*block)]
        main = all('?' not in channels[p]+end[p] and
                   (channels[p]+first[p]).count('RG') == 1 for p in (1, 5))
        stable = all(x == y or '?' in x+y for x, y in zip(first, end))
        valid = all(x == y or '?' in x+y or x+y in ('RG', 'GY', 'YR')
                    for c in channels for x, y in pairwise(c+c[0]))
        conflict = any('G' in s[1]+s[5] and 'G' in s[3]+s[7] for s in block)
        level = 0
        if main and stable and valid and not conflict:
            level = 1
            if all('G' in channels[p] for p in required):
                level = 2
                if all('?' not in channels[p] for p in required):
                    level = 3 + int(all(end[p] != '?' for p in required))
        yield (a, b, group, level)


def optimum(pairs):
    # Dynamic programming by end second, independent of the JS greedy order.
    best = [0] * 3601
    for lo, hi in pairs:
        best[hi] = max(best[hi], best[lo]+1)
        for j in range(hi+1, 3601):
            best[j] = max(best[j], best[hi])
    return best[-1]


@unittest.skipUnless(all(x.exists() for x in (WEB, MODEL, REPORTS, CHAIN['diagnostic'],
                                              *(path_of(s) for s in PHASES))),
                     'Private November clocks or service packets unavailable')
class ServiceChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load(WEB)
        cls.record = load(MODEL)
        cls.updated = load(REPORTS)
        stages = load_chain('diagnostic')
        cls.frozen = stages['freeze']['info']['rows']
        timed = stages['diagnostic']['timed']
        cls.runs = {'retained': load(CHAIN['diagnostic'])['result']['before'],
                    'repeated': timed['rows'][timed['refs']['reference']]['run']}

    def test_assigned_movements_and_three_hour_clocks(self):
        self.assertEqual(self.data['start'], self.record['start'])
        gaps, shared, n = Counter(), 0, 0
        for i, site in enumerate(self.data['sites']):
            original = self.record['network']['sites'][i]
            duration = self.frozen[i]['template']['cycle']
            anchor = self.frozen[i]['template']['anchor']
            constant = next(a for a in self.frozen[i]['actions'] if a['code'] == 'hold')
            inputs = {'recorded': ticks(original), 'retained': ticks(self.updated['sites'][i]),
                      'repeated': ticks(constant)}
            pattern = inputs['recorded'][anchor:anchor+duration]
            self.assertEqual(inputs['repeated'], [pattern[(j-anchor) % duration] for j in range(3600)])
            assignments = Counter()
            for arm in site['arms']:
                x = arm['code']
                sample = self.record['movementCounts'][str(i)+x]
                self.assertEqual(arm['counts'], sample)
                self.assertEqual(arm['modeled'], sum(sample) > 0)
                if arm['modeled']:
                    phases = original['approaches'][x]['phases']
                    self.assertEqual(arm['phases'], phases)
                    assignments.update(p for p, k in zip(phases, sample) if k)
            self.assertEqual(sorted(assignments), site['active'])
            n += len(assignments)
            shared += sum(k for k in assignments.values() if k > 1)
            for label, clock in inputs.items():
                self.assertEqual(len(clock), 3600)
                for p, col in enumerate(zip(*clock), 1):
                    expected = dict(zip(('green', 'yellow', 'red', 'unknown'), map(col.count, 'GYR?')))
                    expected['id'] = p
                    self.assertEqual(expected, site['clocks'][label][p-1])
                    if p in assignments:
                        gaps[label] += expected['unknown']
            for x, y in zip(inputs['recorded'], inputs['retained']):
                self.assertTrue(all(a == '?' or a == b for a, b in zip(x, y)))
        self.assertEqual((n, shared), (46, 51))
        self.assertEqual(gaps, {'recorded': 23622, 'retained': 21900, 'repeated': 5152})

    def test_windows_without_reusing_a_second_within_site(self):
        for i, site in enumerate(self.data['sites']):
            required = [p-1 for p in site['active']]
            data = list(windows(ticks(self.record['network']['sites'][i]), required))
            groups = {**site['review']['parts'], 'any': site['review']['counts']}
            self.assertEqual(set(groups), {'any', 'train', 'validation', 'later', 'straddling'})
            for group, counts in groups.items():
                for j, label in enumerate(STEPS):
                    rows = sorted([(a, b) for a, b, g, k in data if k >= j and group in ('any', g)],
                                  key=lambda ab: ab[1])
                    self.assertEqual(counts[label], dict(count=len(rows), disjoint=optimum(rows)))

    def test_ledgers_and_completed_travel(self):
        for i, site in enumerate(self.data['sites']):
            for arm in site['arms']:
                key = str(i)+arm['code']
                for label, run in self.runs.items():
                    if not arm['modeled']:
                        self.assertNotIn(key, run['bins'])
                        continue
                    original = run['bins'][key]
                    data = arm[label]
                    for field, totals in data['measures'].items():
                        for k in range(3):
                            bins = [b['moves'][k][field] for b in original]
                            expect = bins[-1] if field == 'backlog' else fsum(bins)
                            self.assertAlmostEqual(expect, totals[k], places=7)
                    self.assertAlmostEqual(fsum(b['vehicleSeconds'] for b in original)/3600,
                                           data['meanStock'])
                    self.assertAlmostEqual(fsum(b['queueMean'] for b in original)/12, data['queue'])
                    n = fsum(b['trips'] for b in original)
                    if n > 1e-6:
                        self.assertAlmostEqual(fsum(b['delaySeconds'] for b in original)/n, data['delay'])
                    else:
                        self.assertIn((label, key), [('repeated', '6N'), ('repeated', '6S')])
                        self.assertIsNone(data['delay'])
