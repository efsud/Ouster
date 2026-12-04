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
            with patch.multiple(kpi, WINDOW=root/'source', OUTPUT=root/'live', FULL_HOUR=root/'usable'):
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
