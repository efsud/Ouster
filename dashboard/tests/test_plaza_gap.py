from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
from build_plaza_gap_study import partial_channel


def poll(t, status=None, changed=None, session="one", initialized=False):
    phases = {"2": {"status": status, "received_at": changed}} if status else {}
    return t, session, dict(initialized=initialized, phases=phases)


class PartialPhaseReports(unittest.TestCase):
    def recover(self, *rows):
        return partial_channel(rows, 100, 30, 2)

    def test_requires_a_new_report_and_two_supporting_polls(self):
        self.assertEqual(self.recover(poll(100, "RED", 93), poll(104, "RED", 93)), "?"*30)
        states = self.recover(poll(100), poll(104, "RED", 103), poll(108, "GREEN", 106.5),
                              poll(112, "GREEN", 106.5), poll(116))
        self.assertEqual(states, "?"*4 + "R"*3 + "G"*5 + "?"*18)

    def test_does_not_bridge_reset_gap_regression_or_skipped_transition(self):
        for last in [poll(109, "RED", 106), poll(109, "GREEN", 107),
                     poll(109, "YELLOW", 103), poll(109, "GREEN", 103, session="two"),
                     poll(119, "GREEN", 103), poll(109, "GREEN", 103, initialized=True)]:
            self.assertEqual(self.recover(poll(100), poll(104, "GREEN", 103), last), "?"*30)

    def test_stale_and_missing_channels_stay_unknown(self):
        rows = [poll(100), poll(104, "RED", 103)] + [poll(t,"RED",103) for t in range(109,300,5)]
        self.assertEqual(partial_channel(rows, 285, 10, 2), "?"*10)
        self.assertEqual(partial_channel(rows, 105, 12, 5), "?"*12)


if __name__ == "__main__":
    unittest.main()
