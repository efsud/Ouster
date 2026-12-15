"""Independently parse all four browser exports, including excluded and side rows."""
import csv
import io
import json
import shutil
import subprocess
import unittest
from datetime import datetime, timezone
from math import fsum
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import BASE, DASH, ROOT, WEB, arm, included, load
from dashboard.tests.test_plaza_vehicle_time import CLOCK, FILE, GEOMETRY, RAMPS, cells

APP = WEB / 'florida-simulation-road-time.local.json'
NY = ZoneInfo('America/New_York')
INPUTS = [BASE, CLOCK, FILE, GEOMETRY, RAMPS, APP, DASH, WEB / 'florida-simulation-discharge.local.json',
          WEB / 'florida-simulation-plaza-clock.local.json']
EXPORT = """
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const archive=read('westbound');
const mesh=require('./dashboard/static/florida-simulation-engine.js').network({sites:archive.geometry},archive.physics);
const clock=require('./dashboard/static/florida-plaza-clock.js').adapt(read('plaza-clock'),archive);
const discharge=require('./dashboard/static/florida-discharge-review.js').adapt(read('discharge'),archive);
const view=require('./dashboard/static/florida-road-time.js');
const inputs=view.adapt(read('road-time'),archive,mesh,clock,discharge);
console.log(JSON.stringify(Object.fromEntries([...inputs.values()].map(t=>[t.id,view.csv(t)]))));
"""


@unittest.skipUnless(shutil.which('node') and all(p.is_file() for p in INPUTS), 'Local time exports unavailable')
class RoadTimeExport(unittest.TestCase):
    def test_downloads(self):
        exports = json.loads(subprocess.check_output(['node', '-e', EXPORT], cwd=ROOT))
        archive = load(DASH)
        start = archive['periods']['nov']['start']
        refs = {(arm(r), r['bin']): r for r in archive['periods']['nov']['rows']}
        before = load(BASE)['run']
        cases = {t['mode']: t['run'] for t in load(CLOCK)['trials']}
        cases.update({'ramp'+str(t['periods']): t['run'] for t in load(RAMPS)['late']})
        self.assertEqual(set(exports), set(cases))
        mesh = list(cells(load(GEOMETRY)))
        for trial, run in cases.items():
            table = csv.DictReader(io.StringIO(exports[trial], newline=''))
            self.assertEqual(len(set(table.fieldnames)), 23)
            records = list(table)
            self.assertEqual(len(records), 324)
            seen = set()
            for row in records:
                i = next(i for i, g in enumerate(archive['geometry']) if g['name'] == row['intersection'])
                a = row['approach_arm']
                k, b = str(i)+a, int(row['interval'])
                self.assertNotIn((k, b), seen)
                seen.add((k, b))
                self.assertEqual(row['scenario'], trial)
                self.assertEqual(row['retained'], 'timed')
                self.assertEqual(row['direction'], {'E': 'westbound', 'W': 'eastbound'}.get(a, 'side'))
                t = datetime.fromtimestamp(start+300*(b-1), timezone.utc)
                self.assertEqual(row['start_utc'], t.isoformat(timespec='milliseconds').replace('+00:00', 'Z'))
                self.assertEqual(row['start_ny'], t.astimezone(NY).strftime('%Y-%m-%d %H:%M:%S'))
                self.assertEqual(row['zone'], NY.key)
                spans = [(idx, inside, size) for idx, (key, inside, size, _) in enumerate(mesh) if key == k]

                def time(case, part=None):
                    return fsum(case['density'][b-1][idx]*size*.3 for idx, inside, size in spans
                                if part is None or inside == part)

                linked = any(not inside for _, inside, _ in spans)
                old, new = before['bins'][k][b-1], run['bins'][k][b-1]
                expected = dict(road_before_veh_s=time(before), road_trial_veh_s=time(run),
                                road_change_veh_s=time(run)-time(before),
                                final_60m_change_veh_s=time(run, True)-time(before, True),
                                completed_delay_change_veh_s=new['delaySeconds']-old['delaySeconds'],
                                mean_queue_before_m=old['queueMean'], mean_queue_trial_m=new['queueMean'])
                self.assertEqual(row['has_link'], str(linked).lower())
                if linked:
                    expected['link_change_veh_s'] = time(run, False)-time(before, False)
                else:
                    self.assertEqual(row['link_change_veh_s'], '')
                ref = refs.get((k, b))
                paired = ref is not None and included(ref, 'delay') and min(new['trips'], old['trips']) >= 1
                self.assertEqual(row['delay_scored'], str(paired).lower())
                self.assertEqual(bool(row['delay_exclusions']), not paired)
                self.assertEqual(row['linked_tracks'], str(ref['ref']['n']) if ref else '')
                self.assertEqual(row['downstream_detections'], str(ref['ref']['stop']) if ref else '')
                field = 'delay_abs_error_change_s_per_vehicle'
                if paired:
                    obs = ref['ref']['delay']
                    expected[field] = abs(new['delay']-obs)-abs(old['delay']-obs)
                else:
                    self.assertEqual(row[field], '')
                for field, value in expected.items():
                    self.assertAlmostEqual(float(row[field]), value, places=7, msg=f'{trial} {k} {b} {field}')
            self.assertEqual(seen, {(k, b) for k in before['bins'] for b in range(1, 13)})
