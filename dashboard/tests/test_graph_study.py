"""Independent arithmetic on local graph replay outputs. No optimizer or simulator is re-run."""
from hashlib import sha256
from math import fsum, hypot, sqrt
from statistics import fmean
import unittest

from dashboard.tests.test_discharge_study import ROOT, DASH, load, sha, arm, included, TOL
from dashboard.tests.test_shared_turn import RUN, FINAL
from dashboard.tests.test_plaza_vehicle_time import GEOMETRY, cells

CHAIN = {s: RUN/f'graph-{s}.json' for s in ('freeze', 'train', 'validate', 'diagnostic')}
BLOCKS = {'train': (1, 4), 'validate': (5, 6), 'diagnostic': (7, 12), 'full': (1, 12)}
METRICS = ['east', 'west', 'delay']
START = [.2, .25, -.25, -.25, .25, .4]


def clamp(v):
    return min(1.5, max(-1.5, v))


def passes(changes):
    return changes['delay'] < -TOL and max(changes[k] for k in ('east', 'west')) <= TOL


def eligible(record, field):
    return included(record, field) and record['timed'][field] is not None


def comparison(rows, data, name, lo, hi):
    """Signed error, observation, and optional immediately preceding observation."""
    field = 'count' if name in ('east', 'west') else 'delay'
    references = {(arm(r), r['bin']): r for r in rows}
    output = {}
    for r in rows:
        site, j = arm(r), r['bin']
        if not (lo <= j <= hi and included(r, field)):
            continue
        if name.startswith('east') and site[1] != 'W' or name.startswith('west') and site[1] != 'E':
            continue
        if name == 'plaza' and site != '4E' or name == 'renaissance' and site != '2E':
            continue
        x = r['timed'][field]
        new = data[site][j-1]
        y = (new['count'] if field == 'count' else
             new['delaySeconds']/new['trips'] if new['trips'] >= 1 else None)
        if (x is None) != (y is None):
            raise AssertionError('Coverage changed')
        if x is None:
            continue
        observed = r['ref'][field]
        prev = references.get((site, j-1))
        last = prev['ref'][field] if prev and eligible(prev, field) else None
        output[f'{site}/{j}'] = (x-observed, y-observed, last-observed if last is not None else None)
    return output


@unittest.skipUnless(all(f.is_file() for f in [DASH, GEOMETRY, FINAL, *CHAIN.values()]),
                     'Sealed November graph pilot unavailable')
class GraphAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = load(DASH)['periods']['nov']['rows']
        cls.sealed = {name: load(f) for name, f in CHAIN.items()}
        cls.sample = cls.sealed['diagnostic']['result']
        cls.fit = cls.sealed['train']['result']['learned']
        cls.original = load(FINAL)['before']
        cls.mesh = list(cells(load(GEOMETRY)))

    def test_sources_and_chain(self):
        parents = {}
        for name, p in CHAIN.items():
            x = self.sealed[name]
            # Hash the original serialization, retaining the exact representation of each double.
            raw = p.read_bytes().split(b',"result":', 1)[1][:-1]
            self.assertEqual(sha256(raw).hexdigest(), x['hash'])
            self.assertEqual(x['result']['stage'], name)
            self.assertEqual(x['result']['parents'], parents)
            parents[name] = x['hash']
        frozen = self.sealed['freeze']['result']
        for f, expected in frozen['source']['files'].items():
            self.assertEqual(sha(ROOT/f), expected, f)
        self.assertEqual(self.sample['start'], frozen['start'])
        self.assertEqual(self.sealed['train']['result']['selected']['control'], frozen['control'])
        self.assertEqual(self.sample['blocks']['train'], self.sealed['train']['result']['selected']['comparison'])
        self.assertEqual(self.sample['blocks']['validate'], self.sealed['validate']['result']['validation']['comparison'])
        self.assertEqual(self.sample['retained'], 'timed')

    def test_optimizer_trajectory_and_frozen_selection(self):
        records = self.fit['centers']
        probes = self.fit['probes']
        self.assertEqual(len(records), 9)
        self.assertEqual(len(probes), 48)
        self.assertEqual(self.fit['evaluations'], 105)
        ref = self.sealed['freeze']['result']['reference']
        self.assertEqual([ref[k]['n'] for k in METRICS], [12, 15, 35])
        self.assertEqual(self.fit['reference'], [[ref[k]['before'], *ref[k]['mask']] for k in METRICS])
        for k in METRICS:
            self.assertTrue(all(1 <= int(v.split('/')[1]) <= 4 for v in ref[k]['mask']))

        def check_point(point, expected):
            self.assertEqual(len(point['weights']), 6)
            for a, b in zip(point['weights'], expected, strict=True):
                self.assertAlmostEqual(a, b, places=10)
                self.assertTrue(-1.5 <= a <= 1.5)
            signed = {k: point['scores'][k]-ref[k]['before'] for k in METRICS}
            change = {k: signed[k]/ref[k]['before'] for k in METRICS}
            penalty = 4*sum(max(0., change[k]) for k in ('east', 'west'))
            regularizer = .001*fsum(w*w for w in point['weights'])
            self.assertAlmostEqual(point['cost'], change['delay']+penalty+regularizer, places=12)
            self.assertEqual(point['pass'], passes(signed))

        check_point(records[0], START)
        for step in range(1, 9):
            w = records[step-1]['weights']
            gradient = []
            for k in range(6):
                pair = probes[6*(step-1)+k]
                self.assertEqual((pair['step'], pair['k']), (step, k))
                left, right = w.copy(), w.copy()
                left[k], right[k] = clamp(w[k]-.02), clamp(w[k]+.02)
                check_point(pair['left'], left)
                check_point(pair['right'], right)
                gradient.append((pair['right']['cost']-pair['left']['cost'])/(right[k]-left[k]))
            length = hypot(*gradient)
            self.assertGreaterEqual(length, 1e-10)
            center = [clamp(a-.15*b/length/sqrt(step)) for a, b in zip(w, gradient, strict=True)]
            check_point(records[step], center)
        eligible = [i for i, r in enumerate(records) if r['pass']]
        best = (min(eligible, key=lambda i: records[i]['scores']['delay']) if eligible else
                min(range(len(records)), key=lambda i: records[i]['cost']))
        self.assertEqual(self.fit['eligible'], bool(eligible))
        self.assertEqual(self.fit['selected'], best)
        self.assertEqual(self.fit['weights'], records[best]['weights'])
        for k in METRICS:
            self.assertEqual(self.sample['blocks']['train']['metrics'][k]['after'], records[best]['scores'][k])

    def test_every_error_and_persistence_mask(self):
        approved = []
        for stage, (lo, hi) in BLOCKS.items():
            q = self.sample['blocks'][stage]
            self.assertEqual((q['lo'], q['hi']), (lo, hi))
            deltas = {}
            for k in [*METRICS, 'eastDelay', 'westDelay', 'plaza', 'renaissance']:
                scores = q['metrics'][k]
                data = comparison(self.rows, self.sample['after']['bins'], k, lo, hi)
                self.assertEqual(scores['mask'], list(data))
                self.assertEqual(scores['n'], len(data))
                self.assertEqual((scores['lost'], scores['gained']), (0, 0))
                if not data:
                    self.assertIsNone(scores['before'])
                    self.assertIsNone(scores['after'])
                    continue
                before, after, _ = zip(*data.values(), strict=True)
                for field, values in [('before', before), ('after', after)]:
                    self.assertAlmostEqual(scores[field], fmean(map(abs, values)), places=8)
                    self.assertAlmostEqual(scores['signed'+field.capitalize()], fmean(values), places=8)
                change = fmean(abs(y)-abs(x) for x, y, _ in data.values())
                self.assertAlmostEqual(scores['change'], change, places=8)
                if k not in METRICS:
                    continue
                deltas[k] = change
                common = {idx: triple for idx, triple in data.items() if triple[-1] is not None}
                base = q['common'][k]
                self.assertEqual(base['mask'], list(common))
                self.assertEqual((base['eligible'], base['n']), (len(data), len(common)))
                for j, field in enumerate(['before', 'after', 'persistence']):
                    if common:
                        self.assertAlmostEqual(base[field], fmean(abs(x[j]) for x in common.values()), places=8)
                    else:
                        self.assertIsNone(base[field])
            approved.append(passes(deltas))
            self.assertEqual(approved[-1], q['metrics']['pass'])
        self.assertEqual(self.sample['qualified'], all(approved))
        self.assertEqual(approved, [False]*4)

    def test_controls_queues_and_movement_ledger(self):
        base = self.sample['before']
        self.assertEqual(base['bins'], self.original['bins'])
        self.assertEqual(base['density'], self.original['density'])
        self.assertEqual(base['audit']['ordering']['mass'], 0)
        self.assertEqual(len(self.mesh), 217)
        for run in (base, self.sample['after']):
            audit = run['audit']
            for field in ('initial', 'entered', 'originInitial', 'phaseHash', 'seconds'):
                self.assertEqual(audit[field], base['audit'][field])
            self.assertLess(abs(audit['initial']+audit['entered']-audit['exited']-audit['final']), 1e-6)
            self.assertLess(max(audit[k] for k in ('maxMass', 'maxTags', 'maxClass')), 1e-6)
            self.assertLess(audit['maxAge'], 1e-5)
            self.assertLess(audit['maxLink'], 1e-8)
            self.assertLessEqual(audit['maxStock'], 1+1e-7)
            self.assertEqual(len(run['bins']), 27)
            self.assertEqual(set(run['ledger']), set(run['bins']))
            for name, bins in run['bins'].items():
                history = run['ledger'][name]
                self.assertEqual(len(bins), 12)
                self.assertEqual(len(history), 12)
                for j, b in enumerate(bins):
                    ref = base['bins'][name][j]
                    for k in ('known', 'green'):
                        self.assertEqual(b[k], ref[k])
                    self.assertTrue(0 <= b['queueMean'] <= b['queueMax'] <= 60+1e-7)
                    integral = fsum(run['density'][j][i]*size*.3
                                    for i, (k, _, size, _) in enumerate(self.mesh) if k == name)
                    self.assertAlmostEqual(b['vehicleSeconds'], integral, places=6)
                    self.assertEqual(len(history[j]), 3)
                    for m, row in enumerate(history[j]):
                        flow = b['moves'][m]
                        self.assertEqual(flow['arrivals'], ref['moves'][m]['arrivals'])
                        if j:
                            self.assertEqual(row['initial'], history[j-1][m]['final'])
                            self.assertEqual(row['initialTags'], history[j-1][m]['finalTags'])
                        else:
                            self.assertEqual(row['initialTags'], 0)
                        self.assertAlmostEqual(row['initial']+flow['entered']-flow['served'], row['final'], places=7)
                        self.assertAlmostEqual(row['initialTags']+flow['entered']-flow['trips'], row['finalTags'], places=7)
                        self.assertLessEqual(flow['served'], flow['greenStockS']+1e-7)

    def test_only_internal_links_and_pooled_burden(self):
        for j, run in enumerate([self.sample['before'], self.sample['after']]):
            q = run['audit']['ordering']
            groups = run['transfers']
            self.assertEqual(len(groups), 16)
            self.assertEqual({g['owner'] for g in groups},
                             {'0W', '1W', '1E', '2W', '3E', '4W', '4E', '5W'})
            self.assertLessEqual(q['maxFraction'], .25)
            mass = []
            for g in groups:
                for idx in (g['from'], g['to']):
                    self.assertEqual(self.mesh[idx][:2], (g['owner'], True))
                self.assertEqual(g['to'], g['from']+1)
                self.assertEqual(len(g['windows']), 12)
                for w in g['windows']:
                    self.assertLess(abs(fsum(w['net'])), 1e-7)
                    self.assertLessEqual(fsum(max(0, v) for v in w['net']), w['mass']+1e-7)
                    self.assertTrue(0 <= w['seconds'] <= 300)
                    mass.append(w['mass'])
            self.assertAlmostEqual(fsum(mass), q['mass'], places=7)
            self.assertEqual(q['mass'] > 0, j == 1)
            for stage, (lo, hi) in BLOCKS.items():
                for key, arms in [('side', 'NS'), ('main', 'EW')]:
                    summary = self.sample['blocks'][stage][key][j]
                    selected = [v for a, v in run['bins'].items() if a[1] in arms]
                    rr = [b for v in selected for b in v[lo-1:hi]]
                    self.assertEqual(summary['approaches'], len(selected))
                    self.assertAlmostEqual(summary['finalBacklog'], fsum(v[hi-1]['backlog'] for v in selected))
                    self.assertAlmostEqual(summary['boundaryWait'], fsum(b['outsideS'] for b in rr))
                    self.assertAlmostEqual(summary['meanThroughQueue'], fmean(b['queueMean'] for b in rr))
                    self.assertAlmostEqual(summary['delayPerCompletion'],
                                           fsum(b['delaySeconds'] for b in rr)/fsum(b['trips'] for b in rr))
