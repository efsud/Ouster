"""Independent arithmetic on private November replay outputs, without running a solver."""
import hashlib
import json
import math
from pathlib import Path
from statistics import fmean
import unittest

ROOT = Path(__file__).resolve().parents[2]
FOLDER = ROOT / 'data/mgctm/ctm-followup-20261214'
BASE = FOLDER / 'nov-plaza-discharge-base.json'
CHOICE = FOLDER / 'nov-plaza-discharge-selection.json'
RESULT = FOLDER / 'nov-plaza-discharge-results.json'
WEB = ROOT / 'dashboard/static'
DASH = WEB / 'florida-simulation-westbound.local.json'
LOCAL = WEB / 'florida-simulation-local-approaches.local.json'
TOL = 1e-8


def load(path):
    return json.loads(path.read_bytes())


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def arm(row):
    return str(row['i'])+('E' if row['direction'] == 'westbound' else 'W')


def included(r, metric):
    v = r['ref']
    if v['covered'] < 240 or r['known'] < 240:
        return False
    pair = v if metric == 'delay' else v['countGate']
    if not pair['stop'] or pair['n']*2 < pair['stop']:
        return False
    if metric == 'count':
        return not r['boundary'] and v['count'] > 0
    return v['n'] >= 15 and v['delay'] is not None


def calculate(rows, bins, label):
    field = 'count' if label in ('west', 'east') else 'delay'
    diffs = {}
    for r in rows:
        name, j = arm(r), r['bin']
        if label == 'plaza' and name != '4E':
            continue
        if field == 'count' and r['direction'] != label+'bound':
            continue
        if not included(r, field):
            continue
        original = r['timed'][field]
        model = bins[name][j-1]
        current = model['count'] if field == 'count' else (
            model['delaySeconds']/model['trips'] if model['trips'] >= 1 else None)
        if original is None and current is None:
            continue
        if original is None or current is None:
            raise AssertionError('Support changed')
        ref = r['ref'][field]
        k = f'{name}/{j}'
        if k in diffs:
            raise AssertionError('Duplicate forecast')
        diffs[k] = (original-ref, current-ref)
    before, after = zip(*diffs.values(), strict=True)
    return dict(n=len(diffs), mask=list(diffs), signedBefore=fmean(before), signedAfter=fmean(after),
                before=fmean(map(abs, before)), after=fmean(map(abs, after)),
                change=fmean(abs(y)-abs(x) for x, y in diffs.values()))


@unittest.skipUnless(all(f.exists() for f in (BASE, CHOICE, RESULT, DASH, LOCAL)),
                     'Private discharge comparison unavailable')
class DischargeAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.base = load(BASE)
        cls.choice = load(CHOICE)
        cls.result = load(RESULT)
        cls.dash = load(DASH)['periods']['nov']
        cls.local = load(LOCAL)['periods']['nov']

    def test_source_fingerprints_and_lock(self):
        self.assertEqual(sha(CHOICE), self.result['lockedHash'])
        for item in (self.base, self.choice, self.result, self.local):
            self.assertEqual(item['start'], self.dash['start'])
        for filename, expected in self.choice['source'].items():
            self.assertEqual(sha(ROOT / filename), expected)

    def check_cut(self, bins, scores, ids):
        rows = [r for r in self.dash['rows'] if r['bin'] in ids]
        self.assertEqual(len(rows), 14*len(ids))
        ok = True
        for k in ('west', 'east', 'delay', 'plaza'):
            estimate = calculate(rows, bins, k)
            saved = scores[k]
            self.assertEqual((saved['lost'], saved['gained']), (0, 0))
            self.assertEqual(set(estimate['mask']), set(saved['mask']))
            for field in ('before', 'after', 'change', 'signedBefore', 'signedAfter', 'n'):
                self.assertAlmostEqual(estimate[field], saved[field], places=10)
            ok &= estimate['change'] < -TOL if k == 'plaza' else estimate['change'] <= TOL
        self.assertEqual(ok, scores['pass'])
        return ok

    def test_every_pair_and_omitted_block(self):
        planned = self.choice['planned']
        admissible = []
        for first, case in zip(planned['early'], self.result['late'], strict=True):
            self.assertEqual(first['periods'], case['periods'])
            bins = case['run']['bins']
            if self.check_cut(bins, first['scores'], range(1, 7)):
                admissible.append((first['scores']['delay']['after'], first['scores']['plaza']['after'],
                                   case['periods']))
            self.assertFalse(self.check_cut(bins, case['later'], range(7, 13)))
            self.assertFalse(self.check_cut(bins, case['hour'], range(1, 13)))
            self.assertEqual(case['hour']['fails'], ['west error rose'])
            self.assertEqual(len(case['omissions']), 10)
            for i, omit in enumerate(case['omissions'], 1):
                self.assertEqual((omit['first'], omit['last']), (i, i+2))
                self.check_cut(bins, omit['scores'], set(range(1, 13))-set(range(i, i+3)))
        self.assertEqual(min(admissible)[2], planned['choice']['selected'])
        self.assertIsNone(self.result['decision']['eligible'])

    def test_essex_count_shift_and_physical_balance(self):
        ref = [r for r in self.dash['rows'] if arm(r) == '3E']
        self.assertEqual(len(ref), 12)
        self.assertFalse(included(ref[5], 'count'))
        self.assertTrue(included(ref[6], 'count'))
        for case in self.result['late']:
            a = case['run']['audit']
            self.assertEqual(a['phaseHash'], self.base['run']['audit']['phaseHash'])
            self.assertAlmostEqual(a['initial']+a['entered'], a['exited']+a['final'], places=6)
            self.assertAlmostEqual(a['entered'], self.base['run']['audit']['entered'], places=6)
            self.assertLessEqual(a['maxUtilization'], 1+TOL)
            entries = case['run']['bins']['3E']
            shift = [entries[i]['count']-row['timed']['count'] for i, row in enumerate(ref)]
            self.assertGreater(shift[6], 0)
            self.assertAlmostEqual(shift[5]+shift[6], 0, places=7)
            self.assertAlmostEqual(sum(shift), 0, places=7)
            west = case['hour']['west']
            self.assertAlmostEqual(shift[6], west['change']*west['n'], places=7)
            self.assertTrue(all(abs(v) < TOL for v in shift[:5]+shift[7:]))

    def test_previous_adjustment_remains_a_separate_benchmark(self):
        archive = {(arm(r), r['bin']): r for r in self.local['rows']}
        for label in ('plaza', 'delay'):
            errors = []
            for row in self.dash['rows']:
                name = arm(row)
                local = archive[name, row['bin']]
                self.assertEqual(row['timed']['count'], local['timed']['count'])
                self.assertEqual(row['timed']['delay'], local['phase']['delay'])
                if label == 'plaza' and name != '4E':
                    continue
                if included(row, 'delay') and local['timed']['delay'] is not None:
                    errors.append(abs(local['timed']['delay']-row['ref']['delay']))
            expected = self.local['scores'][label]
            self.assertEqual(len(errors), expected['n'])
            self.assertTrue(math.isclose(fmean(errors), expected['after'], abs_tol=TOL))


if __name__ == '__main__':
    unittest.main()
