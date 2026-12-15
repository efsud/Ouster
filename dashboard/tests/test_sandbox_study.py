"""Independent checks on sealed offline timing packets. No traffic or training jobs."""
from hashlib import sha256
from itertools import product
from math import prod, fsum
from pathlib import Path
import json
import unittest

ROOT = Path(__file__).resolve().parents[2]
RUN = ROOT/'data/mgctm/ctm-delay-20261215'
PHASES = ('freeze', 'train', 'grid', 'validate', 'diagnostic')
EPS = 1e-6
WEIGHTS = {
    'main.delay': .30, 'main.time': .12, 'main.queue': .06, 'main.blocked': .04, 'final': .06,
    'east.served': .04, 'west.served': .04, 'side.delay': .10, 'side.queue': .08,
    'side.time': .08, 'side.backlog': .04, 'side.served': .04,
}
GUARDS = {**{k: ('served', 'throughExit', 'backlog') for k in ('east', 'west')},
          'side': ('served', 'trips', 'delay', 'queue', 'backlog', 'wait')}
HIGH = ('throughExit', 'trips', 'served')


def path_of(stage):
    return RUN/f'sandbox-{stage}.json'


def load_chain(last):
    out, parents = {}, {}
    for stage in PHASES:
        raw = path_of(stage).read_bytes()
        wrapper = json.loads(raw)
        checksum = sha256(raw.split(b',"result":', 1)[1][:-1]).hexdigest()
        if checksum != wrapper['hash']:
            raise AssertionError(f'{stage} payload changed')
        data = wrapper['result']
        if data['stage'] != stage or data['parents'] != parents:
            raise AssertionError(f'{stage} ancestry changed')
        parents[stage] = checksum
        out[stage] = data
        if stage == last:
            return out
    raise ValueError(last)


def uniform(seed):
    while True:
        seed ^= (seed << 13) & 0xffffffff
        seed ^= seed >> 17
        seed ^= (seed << 5) & 0xffffffff
        yield seed / 2**32


def choose(tree, options, rng, e, visits, prefix):
    fresh = [prefix+(a,) for a in options[len(prefix)]
             if visits.get(prefix+(a,), 0) < prod(map(len, options[len(prefix)+1:]))]
    if not e:
        return fresh[0]
    if next(rng) >= .65 - .55*e/383:
        top = max(tree.get(p, -7) for p in fresh)
        fresh = [p for p in fresh if tree.get(p, -7) == top]
    return fresh[int(next(rng)*len(fresh))]


def calc(reference, current):
    contributions = {}
    for name, w in WEIGHTS.items():
        b, x = reference, current
        for k in name.split('.'):
            b, x = b[k], x[k]
        contributions[name] = w * 2 * (x-b if k in HIGH else b-x) / (abs(b)+abs(x)+2)
    violations = [g+'.'+f for g, fields in GUARDS.items() for f in fields
                  if (current[g][f]-reference[g][f]) * (-1 if f in HIGH else 1) > EPS]
    if current['final'] - reference['final'] > EPS:
        violations.append('final')
    raw = fsum(contributions.values())
    yes = not violations and raw > 1e-10 and current['main']['delay'] < reference['main']['delay']-EPS
    return {'terms': contributions, 'failures': violations, 'value': raw-5*bool(violations),
            'qualifies': yes, 'raw': raw, 'feasible': not violations}


def compare_reward(test, before, after, score):
    check = calc(before, after)
    for k in ('raw', 'value'):
        test.assertAlmostEqual(check[k], score[k], places=12)
    for k in ('feasible', 'qualifies', 'failures'):
        test.assertEqual(check[k], score[k])
    for k, v in check['terms'].items():
        test.assertAlmostEqual(v, score['terms'][k], places=12)


def expand(runs):
    return [s for n, s in runs for _ in range(n)]


def options_for(chain):
    return [[x['code'] for x in r['actions']] for r in chain['freeze']['info']['rows']]


@unittest.skipUnless(path_of('freeze').exists(), 'No local timing archive')
class SignalStudy(unittest.TestCase):
    def test_source_clocks(self):
        first = load_chain('freeze')['freeze']
        for name, expected in first['source']['files'].items():
            self.assertEqual(sha256((ROOT/name).read_bytes()).hexdigest(), expected, name)
        original = json.loads((ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-net.json').read_bytes())
        self.assertEqual(first['info']['start'], original['start'])
        self.assertEqual(first['info']['plans'], 1458)
        self.assertEqual(len(first['info']['rows']), 7)
        for i, row in enumerate(first['info']['rows']):
            t = row['template']
            start, n = t['anchor'], t['cycle']
            recorded = expand(original['sites'][i]['replay'])
            base = recorded[start:start+n]
            self.assertEqual(base, expand(t['runs']))
            for p in [1, 5]:
                self.assertTrue(all(s[p] != '?' for s in base))
                self.assertEqual(sum(s[p] == 'G' and base[j-1][p] == 'R' for j, s in enumerate(base)), 1)
            for x in row['actions']:
                delta = x['split']
                if delta:
                    self.assertIn(i, (1, 3))
                    self.assertEqual(x['exchanges'], 16)
                runs = [[d + delta*((k == t['main'])-(k == t['side'])), s]
                        for k, (d, s) in enumerate(t['runs'])]
                changed = expand(runs)
                self.assertEqual(len(changed), n)
                self.assertEqual(expand(x['replay']), [changed[(k-start-x['offset']) % n] for k in range(3600)])
                for p in range(8):
                    self.assertEqual([s[p] == '?' for s in base], [s[p] == '?' for s in changed])
                for j, (d, s) in enumerate(runs):
                    d0 = t['runs'][j][0]
                    if d < d0:
                        self.assertGreaterEqual(d, 15)
                    if d != d0:
                        self.assertNotIn('Y', s)
                        self.assertNotIn('?', s)
                        self.assertIn('G', s)

    @unittest.skipUnless(path_of('train').exists(), 'No local training stage')
    def test_seeded_methods(self):
        chain = load_chain('train')
        train = chain['train']
        scores = {tuple(r['plan']): r['change']['value'] for r in [chain['freeze']['control'], *train['fresh']]}
        options = options_for(chain)
        self.assertEqual(len(scores), 1+len(train['fresh']))
        for name, seed in [('agent', 4361215), ('random', 4361216)]:
            tree, visits, rng = {}, {}, uniform(seed)
            pending = list(product(*options))
            method = train[name]
            self.assertEqual(len(method['episodes']), 384)
            self.assertEqual(method['seed'], seed)
            best = -7
            for e, trace in enumerate(method['episodes']):
                if name == 'agent':
                    point = ()
                    for _ in range(7):
                        point = choose(tree, options, rng, e, visits, point)
                    for j in range(1, 8):
                        u = point[:j]
                        visits[u] = visits.get(u, 0)+1
                        tree[u] = max(scores[point], tree.get(u, -7))
                    best = max(best, scores[point])
                    self.assertEqual(trace['best'], best)
                else:
                    point = pending.pop(int(next(rng)*len(pending)) if e else 0)
                self.assertEqual(point, tuple(trace['plan']))
                self.assertEqual(scores[point], trace['value'])
            winners = [r['value'] for r in method['episodes']]
            self.assertEqual(winners.index(max(winners)), method['best'])
            self.assertEqual(1+winners[1:].index(max(winners[1:])), method['alternative'])
            self.assertEqual(method['episodes'][method['best']]['plan'], method['policy'])

    @unittest.skipUnless(path_of('train').exists(), 'No local training stage')
    def test_scores(self):
        finished = path_of('grid').exists()
        chain = load_chain('grid' if finished else 'train')
        base = chain['freeze']['control']
        trials = [base, *chain['train']['fresh'], *chain.get('grid', {}).get('fresh', [])]
        options = options_for(chain)
        self.assertEqual(len(trials), len(set(tuple(r['plan']) for r in trials)))
        clocks = [{x['code']: expand(x['replay'])[:1200] for x in row['actions']}
                  for row in chain['freeze']['info']['rows']]
        for r in trials:
            a, x = r['audit'], r['outcome']
            self.assertEqual((x['first'], x['end'], a['seconds']), (1, 4, 1200))
            self.assertLess(a['maxMass'], EPS)
            self.assertLess(a['maxAge'], 1e-5)
            self.assertLess(a['maxTags'], EPS)
            self.assertLess(a['maxStock'], 1+EPS)
            self.assertAlmostEqual(a['initial']+a['entered']-a['exited'], a['final'], delta=EPS)
            self.assertEqual(a['originInitial'], base['audit']['originInitial'])
            used = [c[p] for c, p in zip(clocks, r['plan'], strict=True)]
            self.assertEqual(a['phaseHash'], sha256(''.join(map(''.join, zip(*used))).encode()).hexdigest())
            self.assertAlmostEqual(x['final'], a['final'])
            self.assertAlmostEqual(x['side']['backlog']+x['main']['backlog'], a['originBacklog'])
            self.assertAlmostEqual(x['side']['demand']+x['main']['demand'], a['entered'], delta=EPS)
            for group in ('main', 'side', 'east', 'west'):
                v = x[group]
                self.assertEqual(v['delay'], v['delaySeconds']/v['trips'])
                self.assertAlmostEqual(v['served'], fsum(v['byTurn']), delta=EPS)
                self.assertAlmostEqual(v['time'], v['road']+v['wait'])
                self.assertAlmostEqual(v['demand'], base['outcome'][group]['demand'], delta=EPS)
            compare_reward(self, base['outcome'], x, r['change'])
        if finished:
            grid = chain['grid']
            self.assertEqual(set(product(*options)), set(tuple(r['plan']) for r in trials))
            self.assertEqual(grid['total'], len(trials))
            self.assertEqual(grid['score'], max(r['change']['value'] for r in trials))
            for k in ('qualifies', 'feasible'):
                self.assertEqual(grid[k], sum(r['change'][k] for r in trials))
            for name in ('agent', 'random'):
                peak = max(r['value'] for r in chain['train'][name]['episodes'])
                self.assertAlmostEqual(grid['gaps'][name], grid['score']-peak)

    @unittest.skipUnless(path_of('diagnostic').exists(), 'No local diagnostic stage')
    def test_frozen_cases_and_block_aggregates(self):
        chain = load_chain('diagnostic')
        plans = chain['train']['plans']
        launched = {'|'.join(r['plan']): r for r in [chain['freeze']['control'], *chain['train']['fresh']]}
        checked = chain['validate']['timed']
        final = chain['diagnostic']
        for mode in ('timed', 'flat'):
            cases, selections = final[mode]['rows'], final[mode]['refs']
            self.assertEqual(set(selections), set(plans) if mode == 'timed' else
                             {'reference', 'learned', 'example', 'fixedBoth'})
            self.assertEqual(set(cases), set(selections.values()))
            base = cases[selections['reference']]
            for case, name in selections.items():
                self.assertEqual(name, '|'.join(plans[case]))
            for name, result in cases.items():
                self.assertEqual(result['plan'], launched[name]['plan'])
                run, a = result['run'], result['audit']
                self.assertEqual(run['audit'], a)
                self.assertEqual(a['seconds'], 3600)
                self.assertEqual(len(run['density']), 12)
                self.assertTrue(all(len(row) == 217 for row in run['density']))
                self.assertEqual(a['originInitial'], base['audit']['originInitial'])
                self.assertAlmostEqual(a['initial'], base['audit']['initial'])
                self.assertAlmostEqual(a['initial']+a['entered']-a['exited'], a['final'], delta=EPS)
                self.assertLess(a['maxMass'], EPS)
                self.assertLess(a['maxTags'], EPS)
                self.assertLess(a['maxAge'], 1e-5)
                self.assertLess(a['maxStock'], 1+EPS)
                self.assertEqual(result['consistent'], all(r['qualifies'] for r in result['changes'].values()))
                if mode == 'timed':
                    self.assertEqual(result['changes']['train'], launched[name]['change'])
                    self.assertEqual(result['changes']['validation'], checked['rows'][name]['changes']['validation'])
                else:
                    timed = final['timed']['rows'][name]['run']
                    self.assertEqual(timed['audit']['phaseHash'], a['phaseHash'])
                    for arm, bins in run['bins'].items():
                        for j, b in enumerate(bins):
                            for m, v in enumerate(b['moves']):
                                self.assertAlmostEqual(v['arrivals'], timed['bins'][arm][j]['moves'][m]['arrivals'])
                self.assertEqual(len(run['bins']), 27)
                self.assertNotIn('2S', run['bins'])
                for block, (lo, hi) in {'train': (0,4), 'validation': (4,6), 'later': (6,12), 'full': (0,12)}.items():
                    obs = result['outcomes'][block]
                    self.assertEqual((obs['first'], obs['end']), (lo+1, hi))
                    compare_reward(self, base['outcomes'][block], obs, result['changes'][block])
                    for group, letters in [('east','W'), ('west','E'), ('main','EW'), ('side','NS')]:
                        scope = obs[group]
                        keys = [k for k in run['bins'] if k[1] in letters]
                        rows = [b for key in keys for b in run['bins'][key][lo:hi]]
                        movements = [m for b in rows for m in b['moves']]
                        self.assertEqual(len(keys), scope['approaches'])
                        for term, raw in [('entries','count'), ('trips','trips'), ('served','service'),
                                          ('wait','outsideS'), ('road','vehicleSeconds'), ('delaySeconds','delaySeconds')]:
                            self.assertAlmostEqual(scope[term], fsum(b[raw] for b in rows), delta=EPS)
                        self.assertAlmostEqual(scope['delay'], fsum(b['delaySeconds'] for b in rows) /
                                               fsum(b['trips'] for b in rows))
                        self.assertAlmostEqual(scope['queue'], fsum(b['queueMean'] for b in rows)/len(rows))
                        self.assertEqual(scope['peak'], max(b['queueMax'] for b in rows))
                        self.assertAlmostEqual(scope['blocked'], fsum(m['heldBySupply'] for m in movements))
                        self.assertAlmostEqual(scope['demand'], fsum(m['arrivals'] for m in movements))
                        self.assertAlmostEqual(scope['backlog'], fsum(run['bins'][k][hi-1]['backlog'] for k in keys))
                        self.assertAlmostEqual(scope['time'], scope['road']+scope['wait'])
                        for j in range(3):
                            self.assertAlmostEqual(scope['byTurn'][j], fsum(b['moves'][j]['served'] for b in rows))
                        if group in ('east', 'west'):
                            end = '6W' if group == 'east' else '0E'
                            self.assertAlmostEqual(scope['throughExit'],
                                                   fsum(v['moves'][0]['served'] for v in run['bins'][end][lo:hi]))
                        if block == 'full':
                            self.assertEqual(scope['unknown'], base['outcomes'][block][group]['unknown'])
                            self.assertAlmostEqual(scope['startingBacklog'], base['outcomes'][block][group]['startingBacklog'])

    @unittest.skipUnless(path_of('diagnostic').exists(), 'No local diagnostic stage')
    def test_boston_missing_through_service_is_a_template_effect(self):
        chain = load_chain('diagnostic')
        source = json.loads((ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-net.json').read_bytes())
        boston = expand(source['sites'][6]['replay'])
        for direction, phase in [('6N', 8), ('6S', 4)]:
            self.assertGreater(sum(s[phase-1] == 'G' for s in boston), 0)
            for option in chain['freeze']['info']['rows'][6]['actions']:
                repeated = expand(option['replay'])
                self.assertTrue(all(s[phase-1] != 'G' for s in repeated))
                self.assertTrue(any(s[phase-1] == '?' for s in repeated))
            for mode in ('timed', 'flat'):
                for case in chain['diagnostic'][mode]['rows'].values():
                    approach = case['outcomes']['full']['arms'][direction]
                    self.assertGreater(approach['demand'], 0)
                    self.assertIsNone(approach['delay'])
                    self.assertLess(approach['trips'], EPS)
                    self.assertGreater(approach['backlog'], 0)
                    for interval in case['run']['exposure'][direction]:
                        self.assertEqual(interval[0]['phase'], phase)
                        self.assertEqual(interval[0]['green'], 0)
