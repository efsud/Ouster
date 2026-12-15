"""Independent arithmetic for the two fixed November model comparisons."""
import csv
from datetime import datetime
from io import StringIO
from math import fsum
from shutil import which
from statistics import fmean
import subprocess
import unittest
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import arm, included, load, ROOT, DASH
from dashboard.tests.test_graph_study import CHAIN
from dashboard.tests.test_shared_turn import FINAL

EXPORT = """
const source=k=>require('./dashboard/static/florida-simulation-'+k+'.local.json');
const lib=require('./dashboard/static/florida-error-ledger.js');
const name=process.argv[1];
const api=require('./dashboard/static/florida-'+name+'.js');
const data=lib.inspect(api.adapt(source(name),source('westbound')));
process.stdout.write(process.argv[2]==='pairs'?lib.exportPairs(data):lib.exportSensitivity(data));
"""
ZONE = 'America/New_York'
TRIALS = {'shared': 'shared-turn', 'graph': 'graph-pilot'}
FILES = [DASH, FINAL, CHAIN['diagnostic'],
         *(ROOT/'dashboard/static'/('florida-simulation-'+n+'.local.json') for n in TRIALS.values())]


def output(name, kind):
    raw = subprocess.check_output(['node', '-e', EXPORT, TRIALS[name], kind], cwd=ROOT, text=True)
    return list(csv.DictReader(StringIO(raw)))


def clock(t):
    return datetime.fromtimestamp(t, ZoneInfo(ZONE)).strftime('%H:%M:%S')


@unittest.skipUnless(which('node') and all(f.exists() for f in FILES), 'Private November trials unavailable')
class ErrorLedgerAudit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.report = load(DASH)
        cls.obs = {(arm(r), r['bin']): r for r in cls.report['periods']['nov']['rows']}
        cls.runs = dict(shared=load(FINAL), graph=load(CHAIN['diagnostic'])['result'])
        cls.pairs = {k: output(k, 'pairs') for k in TRIALS}
        cls.sensitivity = {k: output(k, 'omit') for k in TRIALS}

    def test_balances_and_tagged_carry_at_every_cut(self):
        graph = self.runs['graph']
        self.assertEqual(graph['before']['bins'], self.runs['shared']['before']['bins'])
        for trial, data in self.runs.items():
            for stage in ('before', 'after'):
                run = data[stage]
                for key, bins in run['bins'].items():
                    for m in range(3):
                        carried = 0
                        for j, b in enumerate(bins):
                            move = b['moves'][m]
                            mass = carried + move['entered'] - move['trips']
                            self.assertGreaterEqual(mass, -1e-7)
                            self.assertLessEqual(move['trips'], move['served']+1e-7)
                            if stage == 'before' or trial == 'graph':
                                tags = graph[stage]['ledger'][key][j][m]
                                self.assertAlmostEqual(carried, tags['initialTags'], places=7)
                                self.assertAlmostEqual(mass, tags['finalTags'], places=7)
                                self.assertAlmostEqual(tags['initial']+move['entered']-move['served'],
                                                       tags['final'], places=7)
                            carried = mass

    def test_all_csv_fields_against_frozen_results_and_observation_masks(self):
        for trial, rows in self.pairs.items():
            self.assertEqual(len(rows), 168)
            self.assertEqual(len(rows[0]), 50)
            model = self.runs[trial]
            remaining = set(self.obs)
            for row in rows:
                i = next(i for i, s in enumerate(self.report['geometry']) if s['name'] == row['site'])
                key = f"{i}{'W' if row['direction'] == 'eastbound' else 'E'}"
                j = int(row['bin'])
                remaining.remove((key, j))
                r = self.obs[key, j]
                ref = r['ref']
                self.assertEqual((row['date'], row['local_start'], row['zone'], row['trial']),
                                 ('2026-11-24', clock(r['start']), ZONE, trial))
                self.assertEqual(row['boundary_input'], str(r['boundary']).lower())
                expected = {'entry_gate_linked': ref['countGate']['n'], 'entry_gate_downstream': ref['countGate']['stop'],
                            'observed_entries': ref['count'], 'observed_delay_gate_linked': ref['n'],
                            'observed_delay_gate_downstream': ref['stop'], 'observed_delay_s_per_veh': ref['delay']}
                a, b = (model[k]['bins'][key][j-1] for k in ('before', 'after'))
                for label, stage in [('timed', 'before'), ('trial', 'after')]:
                    bins = model[stage]['bins'][key]
                    item = bins[j-1]
                    def stock(n):
                        return fsum(x['count'] for x in bins[:n])-fsum(x['trips'] for x in bins[:n])
                    for field, value in dict(tagged_start_veh=stock(j-1), tagged_end_veh=stock(j),
                                             entries_veh=item['count'], completions_veh=item['trips'],
                                             service_veh=item['service'], untagged_service_veh=item['service']-item['trips'],
                                             excess_veh_s=item['delaySeconds']).items():
                        expected[label+'_'+field] = value
                valid_count, valid_delay = (included(r, k) for k in ('count', 'delay'))
                self.assertEqual(bool(row['entry_exclusions']), not valid_count)
                self.assertEqual(bool(row['delay_exclusions']), not valid_delay)
                n = ref['n']
                obs = ref['delay']*n if valid_delay else None
                expected['paired_observed_excess_veh_s'] = obs
                for label, field, value in [('count', 'count', ref['count']), ('delay', 'delay', ref['delay']),
                                             ('completion', 'trips', n), ('excess', 'delaySeconds', obs)]:
                    active = valid_count if label == 'count' else valid_delay
                    x, y = (a[field]-value, b[field]-value) if active else (None, None)
                    expected[label+'_signed_error_timed'] = x
                    expected[label+'_signed_error_trial'] = y
                    expected[label+'_absolute_error_change'] = abs(y)-abs(x) if active else None
                expected['contribution_direction_count_mae'] = (expected['count_absolute_error_change'] /
                    (36 if key[-1] == 'W' else 52)) if valid_count else None
                expected['contribution_pooled_delay_mae'] = expected['delay_absolute_error_change']/109 if valid_delay else None
                terms = ['delay_signed_time_term', 'delay_signed_completion_term', 'absolute_error_factor',
                         'delay_mae_time_term', 'delay_mae_completion_term']
                if valid_delay:
                    # Replace the two factors in both orders, average the signed effects,
                    # then use the secant of absolute error across the observed value.
                    x, y = a['delay'], b['delay']
                    time_first = b['delaySeconds']/a['trips']
                    trips_first = a['delaySeconds']/b['trips']
                    seconds = ((time_first-x)+(y-trips_first))/2
                    trips = ((trips_first-x)+(y-time_first))/2
                    da = abs(y-ref['delay'])-abs(x-ref['delay'])
                    if x == y:
                        k = int(x > ref['delay'])-int(x < ref['delay'])
                    else:
                        k = da/(y-x) if min(x, y) < ref['delay'] < max(x, y) else (
                            1 if ref['delay'] <= min(x, y) else -1)
                    self.assertAlmostEqual(k*(y-x), da)
                    expected.update(zip(terms, [seconds, trips, k, seconds*k, trips*k]))
                else:
                    expected.update(dict.fromkeys(terms))
                for field, value in expected.items():
                    if value is None:
                        self.assertEqual(row[field], '')
                    else:
                        self.assertAlmostEqual(float(row[field]), value, places=7, msg=field)
            self.assertFalse(remaining)

    def test_omissions_without_restarting_traffic(self):
        names = [s['name'] for s in self.report['geometry']]
        for trial, rows in self.sensitivity.items():
            self.assertEqual(len(rows), 17)
            self.assertEqual(len(rows[0]), 23)
            for idx, row in enumerate(rows):
                self.assertEqual(row['omission'], 'site' if idx < 7 else '15 min')
                if idx < 7:
                    self.assertEqual(row['omitted_group'], names[idx])
                else:
                    t = self.report['periods']['nov']['start']+(idx-7)*300
                    self.assertEqual(row['omitted_group'], clock(t)+'–'+clock(t+900))
                for key, suffix in [('east', 'W'), ('west', 'E'), ('delay', '')]:
                    field = 'count' if suffix else 'delay'
                    before, after, omitted = [], [], []
                    for (site, j), r in self.obs.items():
                        if not site.endswith(suffix) or not included(r, field):
                            continue
                        x, y = (abs(self.runs[trial][k]['bins'][site][j-1][field]-r['ref'][field])
                                for k in ('before', 'after'))
                        skip = r['i'] == idx if idx < 7 else 1 <= j-(idx-7) <= 3
                        if skip:
                            omitted.append(y-x)
                        else:
                            before.append(x)
                            after.append(y)
                    self.assertEqual(int(row[key+'_omitted_pairs']), len(omitted))
                    self.assertEqual(int(row[key+'_remaining_pairs']), len(before))
                    expected = fsum(omitted)/(len(before)+len(omitted))
                    if omitted:
                        self.assertAlmostEqual(float(row[key+'_group_contribution']), expected)
                    else:
                        self.assertEqual(row[key+'_group_contribution'], '')
                    self.assertAlmostEqual(float(row[key+'_remaining_timed_mae']), fmean(before))
                    self.assertAlmostEqual(float(row[key+'_remaining_trial_mae']), fmean(after))
                    self.assertAlmostEqual(float(row[key+'_remaining_mae_change']), fmean(after)-fmean(before))
