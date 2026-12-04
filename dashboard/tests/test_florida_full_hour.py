import copy
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import publish_florida_kpis as kpi


def recording(end, generation=1):
    sites = kpi.read(kpi.ROOT / 'config/sr436.json')['sites']
    groups = {}
    for scope in ('corridor', 'eastbound', 'westbound'):
        expected = len(sites) * (2 if scope == 'corridor' else 1)
        period = {'expected': expected, 'used': {'volume': expected}, 'v': {'volume': 0, 'aog': None}}
        groups[scope] = {'hour': period, 'bins': [copy.deepcopy(period) for _ in range(12)]}
    return {'start': end-3600, 'end': end, 'token': [end, generation],
            'sites': sites, 'modes': {'inclusive': groups}}


class FullHourTests(unittest.TestCase):
    def test_each_site_direction_and_five_minute_period_must_qualify(self):
        good = recording(5000)
        self.assertTrue(kpi.usable_hour(good))
        for scope in good['modes']['inclusive']:
            for i in range(12):
                partial = copy.deepcopy(good)
                partial['modes']['inclusive'][scope]['bins'][i]['used']['volume'] -= 1
                self.assertFalse(kpi.usable_hour(partial))
        good['sites'] = good['sites'][:-1]
        self.assertFalse(kpi.usable_hour(good))

    def test_latest_partial_and_latest_usable_are_independent(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with patch.multiple(kpi, WINDOW=root/'source', OUTPUT=root/'live', FULL_HOUR=root/'usable',
                                SIGNAL_HOUR=root/'signals'):
                complete = recording(5000)
                partial = recording(6000)
                partial['modes']['inclusive']['westbound']['bins'][5]['used']['volume'] = 0
                kpi.replace_json(kpi.OUTPUT, complete)  # migrate pre-upgrade data
                kpi.store_product(partial)
                self.assertEqual(kpi.read(kpi.FULL_HOUR), complete)
                self.assertEqual(kpi.read(kpi.OUTPUT), partial)
                newer_full = recording(5500)
                kpi.store_product(newer_full, archive_only=True)
                kpi.store_product(complete, archive_only=True)
                reduced = dict(recording(5500, 2), coverageSource='recorded_track_receipts')
                kpi.store_product(reduced, archive_only=True)
                self.assertEqual(kpi.read(kpi.FULL_HOUR), newer_full)
                self.assertEqual(kpi.read(kpi.OUTPUT), partial)
                next_hour = recording(7000)
                kpi.store_product(next_hour)
                self.assertEqual(kpi.read(kpi.FULL_HOUR), next_hour)
                self.assertEqual(kpi.read(kpi.OUTPUT), next_hour)
                self.assertFalse(kpi.SIGNAL_HOUR.exists())

    def test_seven_metrics_require_hourly_evidence_in_each_scope(self):
        good = recording(5000)
        for group in good['modes']['inclusive'].values():
            hour = group['hour']
            hour['v'].update(dict.fromkeys(kpi.METRICS, 0))
            for metric in kpi.METRICS:
                hour['used'].setdefault(metric, 1)
            hour.update(controlN=1, stoppedN=1, arrivals=1, cycles=1, laneGreen=150)
        self.assertTrue(kpi.all_seven_supported(good))
        for field, key, value in [('v', 'aog', None), ('v','split',float('nan')), ('used','discharge',0)]:
            missing = copy.deepcopy(good)
            missing['modes']['inclusive']['westbound']['hour'][field][key] = value
            self.assertFalse(kpi.all_seven_supported(missing))
        empty = copy.deepcopy(good)
        empty['modes']['inclusive']['eastbound']['hour']['cycles'] = 0
        self.assertFalse(kpi.all_seven_supported(empty))
        self.assertFalse(kpi.all_seven_supported(dict(good, coverageSource='recorded_track_receipts')))
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with patch.multiple(kpi, WINDOW=root/'source', OUTPUT=root/'live', FULL_HOUR=root/'full',
                                SIGNAL_HOUR=root/'signals'):
                kpi.replace_json(kpi.FULL_HOUR, good)
                newer = recording(6000)  # good trajectories, insufficient signals
                kpi.store_product(newer)
                self.assertEqual(kpi.read(kpi.SIGNAL_HOUR), good)
                self.assertEqual(kpi.read(kpi.FULL_HOUR), newer)
                valid = dict(good, start=6000, end=9600, token=[9600,1])
                kpi.store_product(valid)
                kpi.store_product(good, archive_only=True)
                self.assertEqual(kpi.read(kpi.SIGNAL_HOUR), valid)
                broken = copy.deepcopy(valid)
                broken['start']+=3600; broken['end']+=3600; broken['token']=[broken['end'],1]
                broken['modes']['inclusive']['eastbound']['bins'][0]['used']['volume']=0
                kpi.store_product(broken)
                self.assertEqual(kpi.read(kpi.OUTPUT), broken)
                self.assertEqual(kpi.read(kpi.SIGNAL_HOUR), valid)
