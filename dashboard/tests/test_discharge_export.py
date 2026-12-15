"""Compare the local CSV download with the locked runs, including unscored rows."""
import csv
import io
from datetime import datetime, timezone
import unittest
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import BASE, CHOICE, DASH, LOCAL, RESULT, WEB, arm, included, load

PACKET = WEB / 'florida-simulation-discharge.local.json'
NY = ZoneInfo('America/New_York')


@unittest.skipUnless(all(f.exists() for f in (BASE, CHOICE, RESULT, DASH, LOCAL, PACKET)),
                     'Private discharge download unavailable')
class DischargeExport(unittest.TestCase):
    def numeric(self, cell, expected):
        if expected is None:
            self.assertEqual(cell, '')
        else:
            self.assertAlmostEqual(float(cell), expected, places=8)

    def test_export(self):
        packet, archive = load(PACKET), load(DASH)
        stamp = archive['periods']['nov']['start']
        base = load(BASE)['run']['bins']
        estimates = {(arm(r), r['bin']): r for r in load(LOCAL)['periods']['nov']['rows']}
        choice = load(CHOICE)['planned']['choice']['selected']
        trials = load(RESULT)['late']
        table = csv.DictReader(io.StringIO(packet['csv'], newline=''))
        self.assertEqual(len(set(table.fieldnames)), len(table.fieldnames))
        actual = list(table)
        self.assertEqual(len(actual), 336)
        for t, case in enumerate(trials):
            run = case['run']
            events = case['checks']['events']
            for idx, row in enumerate(archive['periods']['nov']['rows']):
                j, k = row['bin'], arm(row)
                x = actual[168*t + idx]
                trial = run['bins'][k][j-1]
                control = base[k][j-1]
                est = estimates[k, j]
                ref = row['ref']
                with self.subTest(trial=t+1, site=k, interval=j):
                    utc = datetime.fromtimestamp(stamp+300*(j-1), timezone.utc)
                    self.assertEqual(x['start_utc'], utc.isoformat(timespec='milliseconds').replace('+00:00', 'Z'))
                    self.assertEqual(x['start_ny'], utc.astimezone(NY).strftime('%Y-%m-%d %H:%M:%S'))
                    self.assertEqual(x['zone'], NY.key)
                    self.assertEqual(int(x['interval']), j)
                    self.assertEqual(x['stage'], 'selection' if j <= 6 else 'later check')
                    self.assertEqual(x['intersection'], archive['geometry'][row['i']]['name'])
                    self.assertEqual(x['direction'], row['direction'])
                    self.assertEqual(x['outcome'], 'rejected')
                    self.numeric(x['ramp_seconds'], run['audit']['duration'])
                    for label, flag in [('selected_in_first_half', choice == case['periods']),
                                        ('boundary_input', row['boundary']), ('assumed_phase', row['assumed']),
                                        ('separate_estimate_applied', est['applied'])]:
                        self.assertEqual(x[label], str(flag).lower())
                    for label, count in [('original_known_s', row['known']), ('replay_known_s', trial['known']),
                                         ('count_linked', ref['countGate']['n']), ('frame_coverage_s', ref['covered']),
                                         ('count_downstream', ref['countGate']['stop']),
                                         ('delay_linked', ref['n']), ('delay_downstream', ref['stop'])]:
                        self.numeric(x[label], count)
                    starts = sum(e['t']//300+1 == j for e in events)
                    steps = sum(s//300+1 == j for e in events for s in e['limited'])
                    self.numeric(x['plaza_wb_ramp_starts'], starts if k == '4E' else None)
                    self.numeric(x['plaza_wb_limited_steps'], steps if k == '4E' else None)
                    for label, field in [('completed_veh', 'trips'), ('origin_backlog_veh', 'backlog'),
                                         ('mean_queue_m', 'queueMean'), ('p95_queue_m', 'queue95')]:
                        self.numeric(x['baseline_'+label], control[field])
                        self.numeric(x['trial_'+label], trial[field])
                    for prefix, field in [('entries_', 'count'), ('delay_s_per_veh_', 'delay')]:
                        obs, original, model = ref[field], row['timed'][field], trial[field]
                        if field == 'delay':
                            model = trial['delaySeconds']/trial['trips'] if trial['trips'] >= 1 else None
                        paired = included(row, field) and None not in (obs, original, model)
                        self.assertEqual(x[prefix+'paired'], str(paired).lower())
                        self.assertEqual(bool(x[prefix+'exclusions']), not paired)
                        for why in row['reasons'][field]:
                            self.assertIn(why, x[prefix+'exclusions'])
                        self.numeric(x[prefix+'observed'], obs)
                        for name, val in [('baseline', original), ('trial', model)]:
                            self.numeric(x[prefix+name], val)
                            self.numeric(x[prefix+name+'_signed'], val-obs if paired else None)
                            self.numeric(x[prefix+name+'_absolute'], abs(val-obs) if paired else None)
                        self.numeric(x[prefix+'absolute_change'], abs(model-obs)-abs(original-obs) if paired else None)
                        if field == 'delay':
                            estimate = est['timed'][field]
                            self.numeric(x['separate_estimate_s_per_veh'], estimate)
                            self.numeric(x['estimate_signed'], estimate-obs if paired else None)
                            self.numeric(x['estimate_absolute'], abs(estimate-obs) if paired else None)
