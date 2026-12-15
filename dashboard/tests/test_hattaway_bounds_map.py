"""Compare the aggregate browser download to both fixed local archives."""
import csv
from datetime import datetime
import io
import json
import subprocess
import unittest
from zoneinfo import ZoneInfo

from scripts.sr436_hattaway_bounds import ROOT, verify

WEB = ROOT/'dashboard/static/florida-simulation-hattaway-bounds.local.json'


@unittest.skipUnless(WEB.exists(), 'Private Hattaway diagnostic unavailable')
class BoundsExport(unittest.TestCase):
    def test_every_sample_on_both_dates(self):
        payload = json.loads(WEB.read_bytes())
        js = """
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const study=require('./dashboard/static/florida-approach-review.js');
const local=study.adapt(read('local-approaches'),read('westbound'));
study.attachGroups(local,read('hattaway-cohorts'));
const ui=require('./dashboard/static/florida-hattaway-bounds.js');
const result=ui.adapt(read('hattaway-bounds'),local);
process.stdout.write(ui.csv(result));
"""
        output = subprocess.check_output(['node', '-e', js], cwd=ROOT, text=True)
        rows = list(csv.DictReader(io.StringIO(output)))
        self.assertEqual(len(rows), 72)
        for day in ('nov', 'dec'):
            saved = verify(day)
            self.assertEqual(payload['periods'][day], {k: saved[k] for k in ('start', 'speed', 'rows', 'scored')})
            for b in saved['rows']:
                t = datetime.fromtimestamp(b['start'], ZoneInfo('America/New_York'))
                for key, name in [('last40', 'At least 40 m'), ('last20', 'At least 20 m'),
                                  ('downstream', 'All downstream')]:
                    row, x = rows.pop(0), b[key]
                    self.assertEqual(row['date_ny'], t.date().isoformat())
                    self.assertEqual(row['start_ny'], t.strftime('%H:%M:%S'))
                    self.assertAlmostEqual(datetime.fromisoformat(row['start_utc'].replace('Z', '+00:00')).timestamp(),
                                           b['start'], delta=.001)
                    self.assertEqual(row['sample'], name)
                    self.assertEqual(row['direction'], 'westbound')
                    self.assertEqual(row['site'], 'Hattaway Dr')
                    self.assertEqual(row['zone'], 'America/New_York')
                    self.assertEqual(int(row['bin']), b['bin'])
                    self.assertEqual(int(row['full_n']), b['complete'])
                    self.assertEqual(int(row['n']), x['n'])
                    self.assertEqual(row['below_floor'], str(x['below']).lower())
                    self.assertEqual(row['below_reference_floor'], str(x['referenceBelow']).lower())
                    self.assertEqual(row['original_scored'], 'false')
                    self.assertEqual(row['exclusion'], ' | '.join(b['reasons']))
                    self.assertAlmostEqual(float(row['ctm_full_delay_s_per_vehicle']), b['model'])
                    for column, field in [('delay_floor_s_per_vehicle', 'floor'), ('remaining_budget_veh_s', 'budget'),
                                          ('minimum_elapsed_veh_s', 'elapsedFloor'), ('missing_metres', 'missingMetres'),
                                          ('reference_floor_s_per_vehicle', 'referenceFloor'),
                                          ('ctm_minus_floor_s_per_vehicle', 'margin')]:
                        self.assertAlmostEqual(float(row[column]), x[field])
                    for column, field in [('pooled_floor_s_per_vehicle', 'overlapFloor'),
                                          ('movement_floor_s_per_vehicle', 'movementFloor')]:
                        if key == 'last40':
                            self.assertEqual(row[column], '')
                        else:
                            free = 60/saved['speed']
                            expected = (b[field]+free)*b['last20']['n']/x['n']-free
                            self.assertAlmostEqual(float(row[column]), expected)
                    if key == 'downstream':
                        self.assertEqual(row['required_mean_prefix_s'], '')
                    else:
                        prefix = b['prefix'+key[-2:]]
                        self.assertAlmostEqual(float(row['required_mean_prefix_s']), prefix['required'])
                        self.assertAlmostEqual(float(row['complete_mean_prefix_s']), prefix['seen'])
        self.assertFalse(rows)
