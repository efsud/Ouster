import json
import unittest
from scripts.audit_florida_flank_transfer import indexed_positions, on_plotted_clock
from scripts.recheck_palm_boston import anchored


def frames(receipts):
    site = dict(endpoints=[{'key': ['local', '1']}], station_m=10, projection_bearing_deg=0,
                transform={'rotation_deg': 0, 'mirror_y': False})
    rows = []
    for i, receipt in enumerate(receipts):
        obj = dict(id=1, classType=1, centerX=i, centerY=21)
        payload = {'frame': {'timestamp': f'2000-01-01T00:00:00.{i}00000', 'objects': [obj]}}
        rows.append(('local', 100 + i/10, json.dumps(payload), receipt))
    return indexed_positions(site, rows)


class PlottedClockTest(unittest.TestCase):
    def test_corrected_plot_time_joins_by_session_and_original_receipt(self):
        tracks, clocks = frames([101, 101.1, 101.2])
        end = dict(key=['local', '1'], clock=101.1, displayClock=100.1)
        aligned, shift = on_plotted_clock(end, clocks)
        self.assertAlmostEqual(shift, 1)
        self.assertEqual(aligned['clock'], tracks['local', '1'][1][0])
        self.assertEqual(end['clock'], 101.1)
        with self.assertRaises(ValueError):
            on_plotted_clock(dict(end, displayClock=101.1), clocks)
        with self.assertRaises(KeyError):
            on_plotted_clock(dict(end, key=['other', '1']), clocks)

    def test_original_receipt_gap_breaks_otherwise_regular_motion(self):
        tracks, _ = frames([100, 101.1, 101.2])
        raw = tracks['local', '1']
        end = dict(original_receipt_end=100, points=[[0, 10]])
        self.assertEqual(anchored(end, raw, True, 100, 101.5), raw[:1])

    def test_reversed_original_time_fails_closed(self):
        with self.assertRaises(ValueError):
            frames([101, 100.9])
