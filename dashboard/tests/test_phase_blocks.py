"""Brute-force ordered enumeration from saved, paired five-minute values."""
from collections import Counter
from itertools import product
import json
import math
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT/'data/mgctm/phase-study-20261214'
VIEW = ROOT/'dashboard/static/florida-simulation-phase-study.local.json'
KEYS = [('delay','delay',None), ('eb','count','eastbound'), ('wb','count','westbound')]
TOL = 1e-8


def terms(rows, width, metric, direction):
    # Independent of the precomputed JS summary and error magnitudes.
    groups = [[] for _ in range(12//width)]
    for row in rows:
        if direction and row['direction'] != direction:
            continue
        if row['errors'][metric]['beforeReasons'] or row['errors'][metric]['afterReasons']:
            continue
        target = row['observed'][metric]
        old, new = [abs(row[arm][metric]-target) for arm in ['before','after']]
        groups[(row['bin']-1)//width].append(new-old)
    return [(math.fsum(g),len(g)) for g in groups]


@unittest.skipUnless(VIEW.exists() and (BASE/'nov-retained.json').exists() and
                     (BASE/'dec8-retained.json').exists(), 'requires local paired aggregate results')
class Blocks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        report = json.loads(subprocess.check_output(['node','scripts/sr436_phase_blocks.cjs'],cwd=ROOT))
        cls.records = []
        for day in ('nov','dec8'):
            rows = json.loads((BASE/(day+'-retained.json')).read_bytes())['rows']
            for check in report['days'][day]['checks']:
                width = check['minutes']//5
                cls.records.append((day,check,{k:terms(rows,width,m,d) for k,m,d in KEYS}))

    def test_every_ordered_selection(self):
        for day,z,series in self.records:
            k = 60//z['minutes']
            decisions = Counter()
            samples = {name:[] for name in series}
            passed = 0
            for draw in product(range(k),repeat=k):
                signs = []
                for key,blocks in series.items():
                    count = sum(blocks[i][1] for i in draw)
                    self.assertGreater(count,0)
                    delta = math.fsum(blocks[i][0] for i in draw)/count
                    samples[key].append(delta)
                    signs.append('lower' if delta < -TOL else 'higher' if delta > TOL else 'tied')
                decisions['/'.join(signs)] += 1
                passed += signs[0]=='lower' and 'higher' not in signs
            with self.subTest(day=day,minutes=z['minutes']):
                self.assertEqual(decisions,z['results'])
                self.assertEqual(z['pass'],passed)
                self.assertEqual(z['eligible'],k**k)
                for key,values in samples.items():
                    values.sort()
                    for p,v in zip((.05,.5,.95),z['stats'][key]['percentiles']):
                        self.assertAlmostEqual(values[math.ceil(p*len(values))-1],v)

    def test_extreme_positive_weights(self):
        # Enumerate all vertices of each weight box, seeking the first
        # zero of the corresponding numerator along each vertex ray.
        for day,z,series in self.records:
            for key,blocks in series.items():
                target = -TOL if key=='delay' else TOL
                excess = [s-target*n for s,n in blocks]
                total = math.fsum(excess)
                self.assertLess(total,0)
                first = 1.
                for signs in product((-1,1),repeat=len(blocks)):
                    slope = math.fsum(x*w for x,w in zip(excess,signs))
                    if slope>0:
                        first = min(first,-total/slope)
                t = z['stats'][key]['threshold']
                with self.subTest(day=day,minutes=z['minutes'],key=key):
                    if first==1:
                        self.assertEqual(t['status'],'stable')
                    else:
                        self.assertEqual(t['status'],'boundary')
                        self.assertAlmostEqual(t['radius'],first)
