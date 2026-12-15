"""Independent audit of the November phase comparison, its CSV and timed stop-cell exposures."""
from collections import Counter
import csv
from itertools import groupby, pairwise
import io
import subprocess
import unittest

from dashboard.tests.test_discharge_study import ROOT, WEB, load, sha
from dashboard.tests.test_shared_turn import FINAL

NOV = ROOT/'data/mgctm/validation-20261124-20261208T200100/nov24-ctm.json'
RECOVERED = ROOT/'data/mgctm/phase-study-20261214/nov-signals.json'
JOINT = WEB/'florida-simulation-joint-phases.local.json'
MOVES = WEB/'florida-simulation-movements.local.json'


def expand(runs):
    stream = [states for length, states in runs for _ in range(length)]
    return [''.join(channel) for channel in zip(*stream, strict=True)]


def measure(pairs):
    joint = Counter((s, t) for s, t in pairs if '?' not in (s, t))
    return dict(known=joint.total(), different=sum(n for (s, t), n in joint.items() if s != t),
                falseGreen=joint['G', 'Y']+joint['G', 'R'],
                missedGreen=joint['Y', 'G']+joint['R', 'G'])


def evaluate(source, target):
    pairs = list(zip(source, target, strict=True))
    stats = measure(pairs)
    both = ['?' if '?' in (s, t) else t for s, t in pairs]
    used = [s for s, t in pairs if '?' not in (s, t)]
    transitions = [(a, b) for a, b in pairwise(both) if '?' not in (a, b)]
    # A complete sequence is four consecutive color runs. Missing runs
    # remain in the string so they interrupt any incomplete sequence.
    runs = ''.join(k for k, _ in groupby(both))
    cycles = sum(runs.startswith('RGYR', j) for j in range(len(runs)))
    status = ('unsupported' if not used else 'different' if stats['different'] else
              'constant' if len(set(used)) == 1 else 'short' if cycles < 2 else 'same')
    return dict(**stats, source={k: used.count(k) for k in 'RYG'},
                target={k: both.count(k) for k in 'RYG'}, cycles=cycles,
                starts=transitions.count(('R', 'G')), changes=sum(a != b for a, b in transitions),
                agree=stats['known']-stats['different'], status=status)


def gaps(source, target):
    pairs = list(zip(source, target, strict=True))
    return dict(**measure(pairs), bothUnknown=pairs.count(('?', '?')),
                onlyTargetUnknown=sum(s != '?' and t == '?' for s, t in pairs),
                sourceGreen=pairs.count(('G', '?')))


def export():
    js = """
const read=n=>require('./dashboard/static/florida-simulation-'+n+'.local.json');
const v=require('./dashboard/static/florida-joint-phases.js');
process.stdout.write(v.csv(v.adapt(read('joint-phases'),read('movements'),read('shared-turn'))));
"""
    return subprocess.check_output(['node', '-e', js], cwd=ROOT)


@unittest.skipUnless(all(f.exists() for f in [NOV, RECOVERED, JOINT, MOVES, FINAL,
                     WEB/'florida-simulation-shared-turn.local.json']), 'Private signal study unavailable')
class JointAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.signals = load(JOINT)
        cls.original = load(NOV)
        cls.timed = load(RECOVERED)
        cls.control = load(FINAL)['before']
        cls.movements = load(MOVES)

    def test_frozen_clocks_and_recovered_states(self):
        for f, key in [(NOV, 'nov'), (RECOVERED, 'novClock'), (MOVES, 'movements'), (FINAL, 'control')]:
            self.assertEqual(sha(f), self.signals['source'][key])
        self.assertEqual(self.timed['recordHash'], sha(NOV))
        self.assertEqual(self.original['start'], self.signals['start'])
        self.assertEqual(self.timed['start'], self.signals['start'])
        self.assertEqual(len(self.signals['sites']), 7)
        for i, site in enumerate(self.signals['sites']):
            old = expand(self.original['network']['sites'][i]['replay'])
            now = expand(self.timed['sites'][i]['replay'])
            self.assertEqual(len(old), 8)
            for index, (x, y, info) in enumerate(zip(old, now, site['phases'], strict=True)):
                self.assertEqual(len(x), 3600)
                self.assertTrue(all(a == b or a == '?' for a, b in zip(x, y, strict=True)))
                self.assertEqual(info['phase'], index+1)
                self.assertEqual(info['missing'], y.count('?'))
                self.assertEqual(info['originalMissing'], x.count('?'))
                self.assertEqual(info['recovered'], x.count('?')-y.count('?'))
                self.assertEqual(info['valid'], [])
                self.assertEqual(info['withPeer'], 0)
            self.assertEqual(len(site['pairs']), 56)
            for pair in site['pairs']:
                s, t = pair['source']-1, pair['target']-1
                self.assertEqual(pair['initial'], gaps(old[s], old[t]))
                self.assertEqual(pair['replay'], gaps(now[s], now[t]))
                self.assertEqual(pair['addedDisagreements'], pair['replay']['different']-pair['initial']['different'])

    def test_screen_and_negative_controls(self):
        for i, site in enumerate(self.signals['sites']):
            original = expand(self.original['network']['sites'][i]['replay'])
            for pair in site['pairs']:
                s, t = original[pair['source']-1], original[pair['target']-1]
                early = evaluate(s[:1800], t[:1800])
                later = evaluate(s[1800:], t[1800:])
                self.assertEqual(early, pair['early'])
                self.assertEqual(later, pair['later'])
                self.assertEqual(pair['selected'], early['status'] == 'same')
                self.assertFalse(pair['selected'] or pair['confirmed'] or pair['consistent'])
                common = [a for a in zip(s[1800:-30], s[1815:-15], s[1830:], t[1815:-15], strict=True)
                          if '?' not in a]
                for j, lag in enumerate([-15, 0, 15]):
                    v = measure((r[j], r[-1]) for r in common)
                    self.assertEqual(dict(lag=lag, **v), pair['diagnostic'][j])

    def test_stop_cell_assignments_and_exposures(self):
        n = positive = 0
        for i, site in enumerate(self.signals['sites']):
            timed = expand(self.timed['sites'][i]['replay'])
            for row in site['moves']:
                arm, m = row['arm'], row['move']
                source = self.movements['sites'][i]['arms'][arm]
                self.assertTrue(source['active'])
                self.assertEqual(row['positive'], source['nov'][m] > 0)
                self.assertEqual(row['phase'], source['phases'][m])
                n += 1
                positive += row['positive']
                bins = self.control['bins'][str(i)+arm]
                for j, (v, b) in enumerate(zip(row['windows'], bins, strict=True)):
                    colors = timed[row['phase']-1][300*j:300*(j+1)]
                    for k, c in [('greenStockS', 'G'), ('yellowStockS', 'Y'),
                                 ('redStockS', 'R'), ('unknownStockS', '?'), ('served', 'G')]:
                        self.assertEqual(v[k], b['moves'][m][k])
                        if c not in colors:
                            self.assertEqual(v[k], 0)
        self.assertEqual((n, positive), (81, 75))

    def test_csv(self):
        rows = list(csv.DictReader(io.StringIO(export().decode())))
        self.assertEqual(len(rows), 392)
        items = {(s['name'], v['target'], v['source']): v for s in self.signals['sites'] for v in s['pairs']}
        for r in rows:
            p = items.pop((r['intersection'], int(r['target']), int(r['source'])))
            self.assertEqual(r['date_ny'], '2026-11-24')
            self.assertEqual([r[k] for k in ['early_screen', 'both_halves', 'consistent_after_recovery']], ['0']*3)
            parts = {k: p[k] for k in ['initial', 'replay', 'early', 'later']}
            for lag, name in enumerate(['earlier15', 'aligned', 'later15']):
                parts['second_half_'+name] = p['diagnostic'][lag]
            for k, item in parts.items():
                for field in ['known', 'different', 'falseGreen', 'missedGreen', 'cycles', 'status',
                              'bothUnknown', 'onlyTargetUnknown', 'sourceGreen']:
                    if field in item:
                        self.assertEqual(r[k+'_'+field], str(item[field]))
        self.assertFalse(items)
