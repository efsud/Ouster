"""Independent November time splits and arithmetic for the read-only Plaza panel."""
import csv
from datetime import datetime, timezone
import io
import json
import shutil
import statistics
import subprocess
import unittest
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import DASH, LOCAL, ROOT, arm, included, load

CHECK = """
const bias=require('./dashboard/static/florida-plaza-bias.js');
const read=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const study=bias.inspect(read('local-approaches'),read('westbound'));
process.stdout.write(JSON.stringify({study,csv:bias.csv(study)}));
"""


@unittest.skipUnless(DASH.is_file() and LOCAL.is_file() and shutil.which('node'),
                     'Private timed CTM archive or Node unavailable')
class PlazaCalibration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.rows = load(DASH)['periods']['nov']['rows']
        cls.source = {r['bin']: r for r in cls.rows if arm(r) == '4E'}
        packet = json.loads(subprocess.check_output(['node', '-e', CHECK], cwd=ROOT))
        cls.study = packet['study']
        cls.export = list(csv.DictReader(io.StringIO(packet['csv'], newline='')))

    def check_group(self, group, train, test):
        training = [j for j in train if included(self.source[j], 'delay')]
        adjust = statistics.median(self.source[j]['ref']['delay']-self.source[j]['timed']['delay']
                                   for j in training)
        self.assertEqual(training, group['training'])
        self.assertAlmostEqual(adjust, group['shift'])
        errors = {k: [] for k in ('plaza', 'delay', 'east', 'west')}
        for row in self.rows:
            if row['bin'] not in test:
                continue
            local = arm(row) == '4E'
            if included(row, 'count'):
                error = abs(row['ref']['count']-row['timed']['count'])
                errors[row['direction'][:-5]].append((error, error))
            model = row['timed']['delay']
            if not included(row, 'delay') or model is None:
                continue
            before = abs(model-row['ref']['delay'])
            after = abs(max(0, model+adjust)-row['ref']['delay']) if local and row['known'] == 300 else before
            errors['delay'].append((before, after))
            if local:
                errors['plaza'].append((before, after))
        for label, pairs in errors.items():
            scores = group['scores'][label]
            self.assertEqual(scores['n'], len(pairs))
            for k, field in enumerate(('before', 'after')):
                self.assertAlmostEqual(scores[field], statistics.fmean(v[k] for v in pairs))
        return errors

    def test_chronological_and_omitted_blocks(self):
        s = self.study
        hour = range(1, 13)
        self.check_group(s['published'], hour, hour)
        self.check_group(s['fixed'], range(1, 7), range(7, 13))
        parts = []
        for j, group in zip((4, 7, 10), s['forward'], strict=True):
            parts.append(self.check_group(group, range(1, j), range(j, j+3)))
        for label, score in s['pooled'].items():
            pairs = [v for part in parts for v in part[label]]
            self.assertEqual(score['n'], len(pairs))
            self.assertAlmostEqual(score['before'], statistics.fmean(v[0] for v in pairs))
            self.assertAlmostEqual(score['after'], statistics.fmean(v[1] for v in pairs))
        for j, group in zip(range(1, 11), s['omissions'], strict=True):
            test = range(j, j+3)
            self.check_group(group, [i for i in hour if i not in test], test)

    def test_export_and_exclusions(self):
        self.assertEqual(len(self.export), 57)
        keys = set()
        for line in self.export:
            j = int(line['bin'])
            key = (line['study'], int(line['test_start_bin']), int(line['test_end_bin']), j)
            self.assertNotIn(key, keys)
            keys.add(key)
            row = self.source[j]
            start = datetime.fromtimestamp(row['start'], timezone.utc)
            self.assertEqual(line['start_utc'], start.isoformat(timespec='milliseconds').replace('+00:00', 'Z'))
            self.assertEqual(line['start_ny'], start.astimezone(ZoneInfo('America/New_York')).strftime('%Y-%m-%d %H:%M:%S'))
            self.assertEqual(int(line['known_s']), row['known'])
            train = [int(x) for x in line['training_bins'].split(' | ')]
            self.assertEqual(len(train), int(line['training_n']))
            if key[0] in ('half', 'forward'):
                self.assertLess(max(train), key[1])
            elif key[0] == 'omission':
                self.assertFalse(set(train).intersection(range(key[1], key[2]+1)))
            shift = statistics.median(self.source[i]['ref']['delay']-self.source[i]['timed']['delay']
                                      for i in train)
            self.assertAlmostEqual(float(line['median_s_per_veh']), shift)
            raw, obs = row['timed']['delay'], row['ref']['delay']
            pred = max(0, raw+shift) if row['known'] == 300 else raw
            self.assertAlmostEqual(float(line['observed']), obs)
            self.assertAlmostEqual(float(line['timed_ctm']), raw)
            self.assertAlmostEqual(float(line['estimate']), pred)
            self.assertEqual(line['adjustment_applied'], str(row['known'] == 300).lower())
            self.assertEqual(line['paired'], str(included(row, 'delay')).lower())
            self.assertEqual(line['exclusions'], ' | '.join(row['reasons']['delay']))
            for suffix, val in [('before', abs(raw-obs)), ('after', abs(pred-obs)),
                                ('change', abs(pred-obs)-abs(raw-obs))]:
                if included(row, 'delay'):
                    self.assertAlmostEqual(float(line['absolute_'+suffix]), val)
                else:
                    self.assertEqual(line['absolute_'+suffix], '')
