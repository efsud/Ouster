"""Regression checks for the two archived replay inputs on installations with local data."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
STUDY = ROOT / "data/mgctm/validation-20261124-20261208T200100"
PLAZA = ROOT / "dashboard/static/florida-simulation-plaza-gap.local.json"


@unittest.skipUnless((STUDY / "check-phases.sqlite3").is_file() and PLAZA.is_file(), "local recorded study required")
class BostonReplay(unittest.TestCase):
    def test_incremental_replay_matches_previous_plaza_and_preserves_reference(self):
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder) / "comparison.json"
            subprocess.run([sys.executable, str(ROOT / "scripts/build_plaza_gap_study.py"),
                            "--boston", str(STUDY), str(output)], check=True)
            result = json.loads(output.read_text())
        previous = json.loads(PLAZA.read_text())
        self.assertEqual(result["density"]["before"], previous["density"])
        self.assertNotEqual(result["density"]["after"][8], result["density"]["before"][8])
        sites = result["sites"]
        self.assertEqual([s["boundary"] for s in sites], [True, False, False])
        self.assertEqual([r["before"] for r in sites[2]["rows"]], [r["after"] for r in previous["rows"]])
        self.assertEqual([r["recorded"] for r in sites[2]["rows"]], [r["recorded"] for r in previous["rows"]])
        for site in sites:
            for i, row in enumerate(site["rows"]):
                self.assertEqual(row["start"], result["start"] + 300*i)
                if i < 6:
                    self.assertEqual(row["before"], row["after"])
        phase = result["signal"]["evidence"]["2"]
        self.assertEqual([row["partial"] for row in phase], [0]*6 + [300]*6)
        self.assertTrue(all(row["partial"] + row["strict"] <= 300 for row in phase))
        self.assertTrue(all(v < 1e-6 for v in result["massResidual"].values()))


if __name__ == "__main__":
    unittest.main()
