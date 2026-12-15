"""Verify both graph map downloads without running the model or fitting any parameters."""
import csv
from datetime import datetime
import io
import json
import subprocess
import unittest
from zoneinfo import ZoneInfo
from dashboard.tests.test_graph_study import CHAIN, DASH, ROOT, arm, eligible, load

PACKET = ROOT/'dashboard/static/florida-simulation-graph-pilot.local.json'


def downloads():
    js = """
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const graph=require('./dashboard/static/florida-graph-pilot.js');
const turns=require('./dashboard/static/florida-shared-turn.js');
const d=graph.adapt(read('graph-pilot'),read('westbound'));
console.log(JSON.stringify([graph.exportPairs(d),turns.exportTurns(d)]));
"""
    return json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))


def ny(seconds):
    return datetime.fromtimestamp(seconds, ZoneInfo('America/New_York')).strftime('%Y-%m-%d %H:%M:%S')


@unittest.skipUnless(all(f.exists() for f in (PACKET, CHAIN['diagnostic'], DASH)), 'Local graph display unavailable')
class GraphMap(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = load(CHAIN['diagnostic'])['result']
        master = load(DASH)
        cls.sites = [s['name'] for s in master['geometry']]
        cls.rows = master['periods']['nov']['rows']
        cls.pairs, cls.moves = [list(csv.DictReader(io.StringIO(x))) for x in downloads()]

    def test_every_count_and_delay(self):
        self.assertEqual(len(self.pairs), 168)
        look = {(arm(r), r['bin']): r for r in self.rows}
        for item, row in zip(self.pairs, self.rows, strict=True):
            name, j = arm(row), row['bin']
            self.assertEqual(item['site'], self.sites[row['i']])
            self.assertEqual(item['direction'], row['direction'])
            self.assertEqual(int(item['bin']), j)
            self.assertEqual(int(item['boundary']), int(row['boundary']))
            self.assertEqual(item['pilot_status'], 'rejected')
            self.assertEqual(item['block'], 'train' if j <= 4 else 'validate' if j <= 6 else 'diagnostic')
            self.assertEqual(float(item['start_epoch']), row['start'])
            self.assertEqual(item['start_America_New_York'], ny(row['start']))
            self.assertEqual(int(item['original_signal_s']), row['known'])
            b = self.data['after']['bins'][name][j-1]
            self.assertEqual(int(item['replay_signal_s']), b['known'])
            self.assertEqual(int(item['green_s']), b['green'])
            flows = [link['windows'][j-1] for link in self.data['after']['transfers'] if link['owner'] == name]
            self.assertEqual(int(item['links']), len(flows))
            self.assertEqual(int(item['adjusted_link_seconds']), sum(x['seconds'] for x in flows))
            self.assertAlmostEqual(float(item['shifted_mass']), sum(x['mass'] for x in flows))
            prev = look.get((name, j-1))
            for field, prefix in [('count', 'count_veh_'), ('delay', 'delay_s_per_veh_')]:
                def check(k, x):
                    if x is None:
                        self.assertEqual(item[prefix+k], '')
                    else:
                        self.assertAlmostEqual(float(item[prefix+k]), x, places=7)
                ref, base, graph = row['ref'][field], row['timed'][field], b[field]
                valid = eligible(row, field) and graph is not None
                check('paired', int(valid))
                check('recorded', ref)
                check('timed', base)
                check('graph', graph)
                self.assertEqual(bool(item[prefix+'excluded_reason']), not valid)
                for model, x in [('timed', base), ('graph', graph)]:
                    check('signed_'+model, x-ref if valid else None)
                    check('absolute_'+model, abs(x-ref) if valid else None)
                check('delta_absolute', abs(graph-ref)-abs(base-ref) if valid else None)
                old = prev['ref'][field] if prev and eligible(prev, field) else None
                check('prior_eligible_value', old)
                common = valid and old is not None
                check('common', int(common))
                check('prior_absolute', abs(old-ref) if common else None)

    def test_every_movement(self):
        seen = set()
        sides = {'Eastbound': 'W', 'Westbound': 'E', 'From north': 'N', 'From south': 'S'}
        for item in self.moves:
            key = str(self.sites.index(item['intersection'])) + sides[item['approach']]
            m = ['Through', 'Left', 'Right'].index(item['movement'])
            j = int(item['bin'])-1
            self.assertNotIn((key, m, j), seen)
            seen.add((key, m, j))
            self.assertTrue(0 <= j < 12)
            self.assertEqual(item['trial_status'], 'rejected')
            self.assertEqual(item['start_America_New_York'], ny(self.data['start']+j*300))
            for model, prefix in [('before', 'timed_'), ('after', 'trial_')]:
                b = self.data[model]['bins'][key][j]['moves'][m]
                for k, v in b.items():
                    self.assertAlmostEqual(float(item[prefix+k]), v)
        self.assertEqual(len(seen), 972)
