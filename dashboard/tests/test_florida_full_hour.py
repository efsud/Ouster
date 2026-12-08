import copy
import sqlite3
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
    def test_live_heatmap_follows_received_data(self):
        from scripts.publish_florida_live_heatmap import latest_complete_minute
        receiving = {'ingestion_state': 'receiving', 'buffer_end': 1278.5}
        self.assertEqual(latest_complete_minute(receiving, 1281), 1260)
        self.assertIsNone(latest_complete_minute(receiving, 1460))
        self.assertIsNone(latest_complete_minute(receiving, 1100))
        self.assertIsNone(latest_complete_minute(dict(receiving, ingestion_state='offline'), 1281))
        self.assertIsNone(latest_complete_minute(dict(receiving, buffer_end=None), 1281))


    def test_live_hour_respects_latest_hour_and_five_minute_worker_stays_independent(self):
        from scripts import publish_florida_live_heatmap as heatmap
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            with (patch.object(heatmap, 'BUFFER', folder), patch.object(heatmap, 'OUTPUT', folder/'short'),
                  patch.object(kpi, 'OUTPUT', folder/'hour'), patch.object(kpi, 'current_hour') as hourly,
                  patch.object(heatmap, 'publish') as short, patch.object(heatmap.time, 'time', return_value=1805)):
                status = {'ingestion_state': 'receiving', 'buffer_end': 1804}
                kpi.replace_json(folder/'status.json', status)
                kpi.replace_json(kpi.OUTPUT, {'end': 1560})
                kpi.replace_json(heatmap.OUTPUT, {'end': 1740})
                heatmap.run(False, hour=True)
                hourly.assert_not_called()
                heatmap.run(False)
                short.assert_called_once_with(1800)
                kpi.replace_json(kpi.OUTPUT, {'end': 1500})
                heatmap.run(False, hour=True)
                hourly.assert_called_once_with(1800)
                kpi.replace_json(folder/'status.json', dict(status, ingestion_state='offline'))
                heatmap.run(False, hour=True)
                hourly.assert_called_once()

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

    def test_receipt_clock_evidence_for_corrected_trajectories(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            window, layers = root/'window', root/'layers'
            snapshot_site = {'id': 'x', 'tracks': []}
            replayed = {'x': {'id': 'x', 'movement_summary': {'movements': []}}}
            kpi.replace_json(layers, {'start': 0, 'end': 3600, 'generated_at': 3610})
            for basis, replay_fails in [('receipt', False), ('receipt_debursted', False), ('receipt_debursted', True)]:
                with self.subTest(basis=basis, replay_fails=replay_fails):
                    kpi.replace_json(window, {'end': 3600, 'time_basis': basis, 'sites': [snapshot_site]})
                    with (patch.object(kpi, 'OUTPUT', root/'absent'),
                          patch.object(kpi, 'road_attributes', return_value={}),
                          patch.object(kpi, 'receipt_phase_sites', return_value=replayed) as replay,
                          patch.object(kpi, 'phase_context') as signals,
                          patch.object(kpi, 'calculate_product', return_value=None)):
                        if replay_fails:
                            replay.side_effect = sqlite3.OperationalError('raw frames unavailable')
                        kpi.publish(window, layers)
                        self.assertEqual(replay.called, basis != 'receipt')
                        expected = replayed if basis != 'receipt' and not replay_fails else {'x': snapshot_site}
                        signals.assert_called_once_with(0, 3600, {}, expected)

    def test_seven_metrics_require_hourly_evidence_in_each_scope(self):
        good = recording(5000)
        for group in good['modes']['inclusive'].values():
            hour = group['hour']
            hour['v'].update(dict.fromkeys(kpi.METRICS, 0))
            for metric in kpi.METRICS:
                hour['used'].setdefault(metric, 1)
            hour.update(controlN=1, stoppedN=1, arrivals=1, cycles=1, laneGreen=150, pairedArrivals=1)
            hour['v'].update(upstreamAog=0, pairedStopAog=0)
        self.assertTrue(kpi.all_seven_supported(good))
        missing = copy.deepcopy(good)
        missing['modes']['inclusive']['westbound']['hour']['pairedArrivals'] = 0
        self.assertFalse(kpi.all_seven_supported(missing))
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
                # A newer legacy archive lacks the upstream figures. Upgrade the signal slot
                # from an eligible backfill while preserving the newer live recording.
                legacy = dict(copy.deepcopy(good), start=2400, end=6000, token=[6000, 1])
                legacy['modes']['inclusive']['westbound']['hour'].pop('pairedArrivals')
                kpi.replace_json(kpi.SIGNAL_HOUR, legacy)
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

    def test_republication_upgrades_all_slots_at_the_same_generation(self):
        good = recording(5000)
        for group in good['modes']['inclusive'].values():
            h = group['hour']
            h['v'].update(dict.fromkeys((*kpi.METRICS, 'upstreamAog', 'pairedStopAog'), 0))
            for metric in kpi.METRICS:
                h['used'].setdefault(metric, 1)
            h.update(controlN=2, stoppedN=2, arrivals=2, cycles=1, laneGreen=50, pairedArrivals=2)
        upgraded = dict(good, schemaVersion=2)
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with patch.multiple(kpi, WINDOW=root/'source', OUTPUT=root/'live', FULL_HOUR=root/'full', SIGNAL_HOUR=root/'signal'):
                kpi.store_product(good)
                kpi.store_product(upgraded)
                kpi.store_product(good)
                for path in (kpi.OUTPUT, kpi.FULL_HOUR, kpi.SIGNAL_HOUR):
                    self.assertEqual(kpi.read(path), upgraded)
