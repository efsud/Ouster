"""Cross-check both November CSVs against raw numeric study outputs and gate eligibility."""
import csv
from datetime import datetime
import io
import json
import subprocess
import unittest
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import ROOT, DASH, WEB, arm, included, load
from dashboard.tests.test_shared_turn import FINAL

PACKET = WEB / 'florida-simulation-shared-turn.local.json'
LABELS = {'W': 'Eastbound', 'E': 'Westbound', 'N': 'From north', 'S': 'From south'}


def exported():
    js = """
const view=require('./dashboard/static/florida-shared-turn.js');
const p=view.adapt(require('./dashboard/static/florida-simulation-shared-turn.local.json'),
                   require('./dashboard/static/florida-simulation-westbound.local.json'));
console.log(JSON.stringify([view.exportPairs(p),view.exportTurns(p)]));
"""
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))


def stamp(t):
    return datetime.fromtimestamp(t, ZoneInfo('America/New_York')).strftime('%Y-%m-%d %H:%M:%S')


@unittest.skipUnless(all(p.exists() for p in (PACKET, FINAL, DASH)), 'Local study unavailable')
class SharedMapCSV(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.out = load(FINAL)
        master = load(DASH)
        cls.sites = [g['name'] for g in master['geometry']]
        cls.period = master['periods']['nov']
        cls.pairs, cls.turns = [list(csv.DictReader(io.StringIO(raw))) for raw in exported()]

    def test_all_intervals(self):
        self.assertEqual(len(self.pairs), 168)
        for item, r in zip(self.pairs, self.period['rows'], strict=True):
            self.assertEqual(item['site'], self.sites[r['i']])
            self.assertEqual(item['direction'], r['direction'])
            self.assertEqual(int(item['bin']), r['bin'])
            self.assertEqual(item['block'], 'early' if r['bin'] <= 6 else 'later')
            self.assertEqual(item['trial_status'], 'rejected')
            self.assertEqual(float(item['start_epoch']), r['start'])
            self.assertEqual(item['start_America_New_York'], stamp(r['start']))
            self.assertEqual(int(item['original_signal_s']), r['known'])
            self.assertEqual(int(item['boundary']), int(r['boundary']))
            b = self.out['after']['bins'][arm(r)][r['bin']-1]
            self.assertEqual(int(item['replay_signal_s']), b['known'])
            self.assertEqual(int(item['raised_offer_s']), b['activeSeconds'])
            self.assertEqual(int(item['green_s']), b['green'])
            for field, head in [('count', 'count_veh_'), ('delay', 'delay_s_per_veh_')]:
                ref, a, z = r['ref'][field], r['timed'][field], b[field]
                eligible = included(r, field) and a is not None and z is not None
                self.assertEqual(int(item[head+'paired']), int(eligible))
                self.assertEqual(bool(item[head+'excluded_reason']), not eligible)
                for k, value in [('timed', a), ('trial', z), ('recorded', ref)]:
                    if value is not None:
                        self.assertAlmostEqual(float(item[head+k]), value, places=7)
                    else:
                        self.assertEqual(item[head+k], '')
                for k, value in [('signed_timed', a), ('signed_trial', z),
                                 ('abs_timed', a), ('abs_trial', z), ('delta_abs', None)]:
                    if not eligible:
                        self.assertEqual(item[head+k], '')
                        continue
                    expected = (abs(z-ref)-abs(a-ref) if value is None
                                else abs(value-ref) if k.startswith('abs') else value-ref)
                    self.assertAlmostEqual(float(item[head+k]), expected, places=7)

    def test_every_modeled_movement(self):
        seen = set()
        for item in self.turns:
            i = self.sites.index(item['intersection'])
            letter = next(k for k, v in LABELS.items() if v == item['approach'])
            name = str(i)+letter
            m = ['Through', 'Left', 'Right'].index(item['movement'])
            j = int(item['bin'])-1
            self.assertNotIn((name, m, j), seen)
            seen.add((name, m, j))
            self.assertTrue(0 <= j < 12)
            t = self.period['start']+300*j
            self.assertEqual(float(item['start_epoch']), t)
            self.assertEqual(item['start_America_New_York'], stamp(t))
            for prefix, model in [('timed', 'before'), ('trial', 'after')]:
                b = self.out[model]['bins'][name][j]
                for key, value in b['moves'][m].items():
                    self.assertAlmostEqual(float(item[prefix+'_'+key]), value, places=9)
        self.assertEqual(len(seen), 972)
