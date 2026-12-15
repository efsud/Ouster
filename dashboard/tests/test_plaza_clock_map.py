"""Recalculate the map's clock sensitivity and CSV without JavaScript or simulation."""
import csv
import io
import unittest
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from dashboard.tests.test_discharge_study import BASE, DASH, LOCAL, WEB, arm, calculate, included, load
from dashboard.tests.test_plaza_clock_study import LABELS, PLAN, RESULT

PACKET = WEB / 'florida-simulation-plaza-clock.local.json'


@unittest.skipUnless(all(p.is_file() for p in (PLAN, RESULT, BASE, DASH, LOCAL, PACKET)),
                     'Private November comparison unavailable')
class ClockDownload(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = load(DASH)
        cls.rows = cls.archive['periods']['nov']['rows']
        cls.packet = load(PACKET)
        cls.saved = load(RESULT)['trials']

    def test_leave_quarter_hour_out(self):
        for actual, saved in zip(self.packet['trials'], self.saved, strict=True):
            self.assertEqual(actual['density']['timed'], saved['run']['density'])
            self.assertEqual(len(actual['omissions']), 10)
            failures = []
            for a, window in enumerate(actual['omissions'], 1):
                self.assertEqual((a, a+2), (window['first'], window['last']))
                keep = [r for r in self.rows if not a <= r['bin'] <= a+2]
                self.assertEqual(len(keep), 126)
                passed = True
                for k in LABELS:
                    s = calculate(keep, saved['run']['bins'], k)
                    for field in ('before', 'after', 'n', 'change'):
                        self.assertAlmostEqual(window['scores'][k][field], s[field], places=10)
                    passed &= s['change'] < -1e-8 if k == 'plaza' else s['change'] <= 1e-8
                self.assertEqual(passed, window['scores']['pass'])
                if not passed:
                    failures.append(a)
            self.assertEqual(failures, [4, 5, 6, 8] if actual['mode'] == 'continuous' else list(range(1, 11)))

    def test_download(self):
        base = load(BASE)['run']['bins']
        estimates = {(arm(r), r['bin']): r for r in load(LOCAL)['periods']['nov']['rows']}
        table = csv.DictReader(io.StringIO(self.packet['csv'], newline=''))
        self.assertEqual(len(set(table.fieldnames)), len(table.fieldnames))
        data = list(table)
        self.assertEqual(len(data), 336)
        ny = ZoneInfo('America/New_York')
        for index, spec in enumerate(load(PLAN)['list']):
            for j, r in enumerate(self.rows):
                code, b = arm(r), r['bin']
                x = data[168*index+j]
                ref, before = r['ref'], base[code][b-1]
                after = self.saved[index]['run']['bins'][code][b-1]
                est = estimates[code, b]
                utc = datetime.fromtimestamp(r['start'], timezone.utc)
                phase = 2 if code.endswith('E') else 6
                edits = [e['assumption'] for e in spec['changes']
                         if r['i'] == 4 and e['phase'] == phase and e['bin'] == b]
                expected = dict(start_utc=utc.isoformat(timespec='milliseconds').replace('+00:00', 'Z'),
                                start_ny=utc.astimezone(ny).strftime('%Y-%m-%d %H:%M:%S'), zone=ny.key,
                                interval=b, direction=r['direction'], intersection=self.archive['geometry'][r['i']]['name'],
                                stage='first half' if b <= 6 else 'later check', signal_assumption=spec['mode'],
                                outcome='rejected' if index else 'negative control', retained='timed CTM',
                                through_phase_id=phase, frame_coverage_s=ref['covered'], original_known_s=r['known'],
                                replay_known_s=before['known'], assumed_green_s=edits.count('G'),
                                assumed_yellow_s=edits.count('Y'), trial_unknown_s=300-after['known'],
                                baseline_green_s=before['green'], trial_green_s=after['green'],
                                boundary_input=r['boundary'], assumed_phase=r['assumed'],
                                count_linked=ref['countGate']['n'], count_downstream=ref['countGate']['stop'],
                                delay_linked=ref['n'], delay_downstream=ref['stop'],
                                separate_estimate_applied=est['applied'], separate_estimate_s_per_veh=est['timed']['delay'])
                for name, run in [('baseline_', before), ('trial_', after)]:
                    for label, f in [('completed_veh', 'trips'), ('origin_backlog_veh', 'backlog'),
                                     ('mean_queue_m', 'queueMean'), ('p95_queue_m', 'queue95')]:
                        expected[name+label] = run[f]
                for prefix, k in [('entries_', 'count'), ('delay_s_per_veh_', 'delay')]:
                    obs, old, new = ref[k], r['timed'][k], after[k]
                    paired = included(r, k) and None not in (obs, old, new)
                    expected[prefix+'observed'] = obs
                    expected[prefix+'paired'] = paired
                    reasons = x[prefix+'exclusions']
                    self.assertEqual(bool(reasons), not paired)
                    self.assertTrue(all(reason in reasons for reason in r['reasons'][k]))
                    expected[prefix+'exclusions'] = reasons
                    for run, v in [('baseline', old), ('trial', new)]:
                        expected[prefix+run] = v
                        expected[prefix+run+'_signed'] = v-obs if paired else None
                        expected[prefix+run+'_absolute'] = abs(v-obs) if paired else None
                    expected[prefix+'absolute_change'] = abs(new-obs)-abs(old-obs) if paired else None
                    if k == 'delay':
                        err = est['timed'][k]-obs if paired else None
                        expected.update(estimate_signed=err, estimate_absolute=abs(err) if paired else None)
                self.assertEqual(set(x), set(expected))
                for name, v in expected.items():
                    if isinstance(v, float):
                        self.assertAlmostEqual(float(x[name]), v, places=9, msg=name)
                    elif isinstance(v, bool):
                        self.assertEqual(x[name], str(v).lower(), name)
                    else:
                        self.assertEqual(x[name], '' if v is None else str(v), name)
