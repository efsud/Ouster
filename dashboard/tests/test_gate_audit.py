import csv
from datetime import datetime
import gzip
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from sr436_gate_scan import crossing, DEST
from sr436_frame_pairs import probe
from sr436_peak_probe import frames


def sample(at, x, y=21, sid="S", identity=1):
    obj = {"centerX": x, "centerY": y, "id": identity, "classType": 2}
    frame = {"timestamp": f"2026-11-13T12:00:0{at}", "objects": [obj] if x is not None else []}
    return sid, at, {"frame": frame}


def direct(rows):
    masks = {"westbound": [((-110, 21), (110, 21))], "eastbound": [((-110, 0), (110, 0))]}
    return probe(rows, {"preview_rotation_deg": 0}, {"projection_bearing_deg": 0}, masks)["directions"]


class TestGates(unittest.TestCase):
    def test_interpolation_direction_and_time_break(self):
        self.assertEqual(crossing([(0, 71, 20), (1, 69, 22)], -1, 70), (.5, 21, 1))
        self.assertIsNone(crossing([(0, 71, 20), (4, 69, 22)], -1, 70))
        self.assertIsNone(crossing([(0, 71, 20), (1, 69, 22)], 1, 70))

    def test_direct_both_directions_and_deduplication(self):
        rows = [sample(0, 71), sample(.1, 69), sample(.2, 71), sample(.3, 69),
                sample(1, -71, 0), sample(1.1, -69, 0)]
        result = direct(rows)
        self.assertEqual(result["westbound"][70]["outsideOnRoad"], 1)
        self.assertEqual(result["westbound"][70]["inside"], 0)
        self.assertEqual(result["eastbound"][70]["inside"], 1)

    def test_no_crossing_across_holes_or_identity_changes(self):
        for end in ([sample(.5, 69)], [sample(.1, 69, sid="T")], [sample(.1, 69, identity=2)],
                    [sample(.1, None), sample(.2, 69)], [sample(.1, 69, 26)], [sample(0, 69)]):
            self.assertEqual(direct([sample(0, 71), *end])["westbound"][70]["total"], 0)

    def test_heartbeat_is_not_a_frame(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "fixture.gz"
            with gzip.open(path, "wt") as f:
                for event in ({"timestamp": 1}, {"frame": {"objects": []}}):
                    print(json.dumps(dict(site="A", session="S", received_at=1, payload=event)), file=f)
            self.assertEqual(len(list(frames(path, "A", 0, 2))), 1)

    @unittest.skipUnless((DEST / "gate-comparison.csv").exists(), "requires local recordings")
    def test_independent_csv_scoring_and_archive(self):
        study = DEST.parent / "accuracy-20261213"
        with (DEST / "gate-comparison.csv").open(newline="") as f:
            rows = list(csv.DictReader(f))
        self.assertEqual(len(rows), 2688)
        seen = set()
        for date, split, expected in (
            ("nov", "train", [(36, 37.76, 38.17), (52, 70.28, 34.28), (109, 17.61, 18.46)]),
            ("dec", "test", [(43, 28.43, 28.43), (57, 91.21, 23.71), (124, 13.98, 13.03)]),
        ):
            old = json.loads((study / f"final-{split}-result.json").read_bytes())
            archive = {(r["id"], r["direction"].lower(), int(r["start"])): r for r in old["rows"]}
            report = json.loads((ROOT / "dashboard/static/florida-simulation-gate-audit.local.json").read_bytes())
            by_name = {s["name"]: s["id"] for s in report["geometry"]}
            pairs = [[], [], []]
            for r in rows:
                if r["archive"] != date:
                    continue
                metric = r["metric"]
                dt = datetime.fromisoformat(r["start_utc"].replace("Z", "+00:00"))
                self.assertEqual(dt.astimezone(ZoneInfo("America/New_York")).strftime("%Y-%m-%d, %H:%M:%S"), r["start_ny"])
                key = (by_name[r["intersection"]], r["direction"], int(dt.timestamp()))
                seen.add((*key, metric, r["mode"]))
                source = archive[key]
                if r["mode"] != "extra":
                    old_model = source["model"][metric]
                    self.assertEqual(float(r["model_before"]) if r["model_before"] else None, old_model)
                if r["mode"] == "demand":
                    self.assertEqual(r["reference_before"], r["reference_after"])
                if r["mode"] == "gates":
                    self.assertEqual(r["model_before"], r["model_after"])
                for side in ("before", "after"):
                    if r["exclusion_" + side]:
                        self.assertFalse(r["signed_error_" + side])
                    else:
                        error = float(r["model_" + side]) - float(r["reference_" + side])
                        self.assertAlmostEqual(float(r["signed_error_" + side]), error)
                        self.assertFalse(metric == "count" and source["boundary"])
                if r["exclusion_before"] or r["exclusion_after"]:
                    self.assertFalse(r["change_absolute_error_paired"])
                    continue
                a, b = (abs(float(r["signed_error_" + t])) for t in ("before", "after"))
                self.assertAlmostEqual(b-a, float(r["change_absolute_error_paired"]))
                if r["mode"] == "demand":
                    pairs[2 if metric == "delay" else int(r["direction"] == "westbound")].append((a, b))
            for sample_rows, target in zip(pairs, expected):
                n = len(sample_rows)
                self.assertEqual((n, *(round(sum(x) / n, 2) for x in zip(*sample_rows))), target)
        self.assertEqual(len(seen), len(rows))
