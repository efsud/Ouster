"""Independent checks of the sealed aggregate. Never read raw frames here."""
from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import unittest

from scripts.sr436_movement_reports import TARGET, RECORD, RUN, FROZEN

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT/'dashboard/static/florida-simulation-observed-movements.local.json'
CLOCK = ROOT/'dashboard/static/florida-simulation-service-coverage.local.json'


@unittest.skipUnless(all(f.is_file() for f in (TARGET, RECORD, PUBLIC, CLOCK, RUN/'shared-freeze.json')),
                     'Private aggregate archive missing')
class ArchivedMovementEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw = TARGET.read_bytes()
        cls.bundle = json.loads(cls.raw)
        cls.observations = cls.bundle['result']
        cls.public = json.loads(PUBLIC.read_bytes())
        cls.service = json.loads(CLOCK.read_bytes())
        cls.model = json.loads(RECORD.read_bytes())
        cls.rows = [r for s in cls.observations['sites'] for r in s['movements'].values()]

    def test_pinned_definition_and_exact_public_subset(self):
        h = sha256(self.raw.split(b',"result":', 1)[1][:-1]).hexdigest()
        self.assertEqual(h, self.bundle['hash'])
        self.assertEqual(self.observations['protocol'], FROZEN)
        self.assertEqual(self.observations['sources']['record'], sha256(RECORD.read_bytes()).hexdigest())
        self.assertEqual(self.public['start'], self.observations['start'])
        self.assertEqual(self.public['start'], self.model['start'])
        for original, exported in zip(self.observations['sites'], self.public['sites'], strict=True):
            self.assertEqual(exported['name'], original['name'])
            self.assertEqual(exported['movements'], {code: {k: v for k, v in r.items() if k != 'classes'}
                                                     for code, r in original['movements'].items()})
        frames = Counter()
        for s in self.observations['sites']:
            frames.update(s['frames'])
        self.assertEqual((frames['raw'], frames['duplicate'], frames['sampled']), (242815, 0, 46225))
        self.assertEqual((frames['unclassified'], frames['receiptGaps'], frames['processedGaps']), (10023, 47, 22))

    def test_turn_and_time_masks(self):
        labels = Counter()
        arms = 'NESW'
        for i, s in enumerate(self.observations['sites']):
            self.assertEqual(len(s['movements']), 12)
            for (a, b), row in s['movements'].items():
                # Half a turn through a four-arm compass points straight ahead.
                m = {1: 1, 2: 0, 3: 2}[(arms.index(b)-arms.index(a)) % 4]
                self.assertEqual(row['turn'], ('straight', 'left', 'right')[m])
                self.assertEqual(row['classified'], self.model['movementCounts'][f'{i}{a}'][m])
                self.assertEqual(row['phase'], self.model['network']['sites'][i]['approaches'][a]['phases'][m])
                self.assertEqual(sum(row['classes'].values()), row['classified'])
                labels.update(row['classes'])
                self.assertEqual(row['classified']-sum(row['exclusions'].values()), row['kept'])
                for event in row['events'].values():
                    groups = Counter()
                    for k, n in event['outcome'].items():
                        groups[k if k in ('G', 'Y', 'R') else '?'] += n
                    self.assertEqual(sum(groups.values())+sum(event['absent'].values()), row['kept'])
                    self.assertEqual(len(event['byBin']), 12)
                    self.assertEqual(groups, sum(map(Counter, event['byBin']), Counter()))
                    self.assertEqual(set(map(int, event['joint'])), set(range(1, 9))-{row['phase']})
                    for p, counts in event['joint'].items():
                        self.assertEqual(groups, Counter({c: sum(v for k, v in counts.items() if k[0] == c)
                                                          for c in 'GYR?'}))
                        for pos, phase in enumerate((row['phase'], int(p))):
                            signal = self.service['sites'][i]['clocks']['recorded'][phase-1]
                            for c, name in zip('GYR', ('green', 'yellow', 'red')):
                                if any(k[pos] == c and v for k, v in counts.items()):
                                    self.assertGreater(signal[name], 0)
        self.assertEqual(labels, {'2': 27151, '4': 705, '5': 30, '8': 272})

    def test_right_and_through_support_cannot_be_interchanged(self):
        right = [r for r in self.rows if r['turn'] == 'right']
        main = [r for r in self.rows if r['arm'] in 'EW' and r['turn'] == 'straight']
        for group, stats in [(right, (49, 70, 31)), (main, (1331, 0, 95))]:
            colors = Counter()
            for r in group:
                colors.update(r['events']['departure']['outcome'])
            self.assertEqual((colors['G'], colors['R'], colors.total()-colors['G']-colors['R']), stats)
        self.assertEqual(sum(r['classified'] for r in self.rows if r['leftFallback']), 1026)
        self.assertEqual(sum(r['kept'] for r in right if r['arm'] == 'E'), 180)
        self.assertTrue(all(not r['events']['entry']['outcome'] for r in right if r['arm'] == 'E'))
        self.assertEqual(sum('R' in r['events']['departure']['outcome'] for r in right), 9)
        self.assertEqual(sum('R' in b for r in right for b in r['events']['departure']['byBin']), 34)
        self.assertTrue(all(not r['events']['departure']['adjusted'] for r in right))
