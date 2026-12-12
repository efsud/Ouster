"""Audit westbound phase updates and build a separate aggregate CTM replay."""
import argparse
import json
import math
import sqlite3
import subprocess
import tempfile
from itertools import groupby
from pathlib import Path

from build_florida_simulation import phase_clock, runs

PLAZA = "OBC-AG-SA-C257227"
BOSTON = "OBC-AG-SA-C257206"
COLORS = {"RED": "R", "GREEN": "G", "YELLOW": "Y"}
SUCCESSOR = {"R": "G", "G": "Y", "Y": "R"}


def partial_channel(rows, start, seconds, phase):
    """Use only explicitly refreshed channel states inside one incomplete-snapshot epoch."""
    result = ["?"] * seconds
    epoch_start = None
    prev = None
    for t, session, raw in rows:
        report = raw.get("phases", {}).get(str(phase), {})
        changed = report.get("received_at")
        color = COLORS.get(report.get("status"))
        continuous = prev is not None and session == prev[1] and 0 < t - prev[0] <= 10
        if raw.get("initialized") is not False:
            prev = None
            epoch_start = None
            continue
        if not continuous:
            epoch_start = t
        if color is None:
            # A missing channel clears its history, even inside an open poll epoch.
            epoch_start = t
        valid = color is not None and isinstance(changed, (int, float)) and epoch_start <= changed <= t and t - changed <= 180
        if continuous and prev[4] and valid:
            lo, hi = max(0, math.ceil(prev[0] - start)), min(seconds, math.ceil(t - start))
            stable = (color, changed) == (prev[2], prev[3])
            transition = SUCCESSOR[prev[2]] == color and prev[0] < changed <= t
            if stable or transition:
                for k in range(lo, hi):
                    result[k] = prev[2] if stable or start + k < changed else color
        prev = t, session, color, changed, valid
    return "".join(result)


def read_inputs(study):
    check = json.loads((study / "validation-report.json").read_text())["check"]
    snapshot = json.loads((study / "check-snapshot.json").read_text())
    if snapshot["start"] != check["start"] or snapshot["end"] != check["end"]:
        raise ValueError("Trajectory and validation hours differ")
    return check, snapshot


def site_evidence(study, check, snapshot, site_id):
    site = next(s for s in check["timing"]["sites"] if s["id"] == site_id)
    tracks = next(s for s in snapshot["sites"] if s["id"] == site_id)["tracks"]
    sessions = {str(t["source_key"][0]) for t in tracks if t.get("source_key")}
    start, end = check["start"], check["end"]
    with sqlite3.connect((study / "check-phases.sqlite3").resolve().as_uri() + "?mode=ro", uri=True) as db:
        rows = [r for r in db.execute(
            "SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received",
            (site_id, start - 10, end + 10)) if r[1] in sessions]
    if set(r[1] for r in rows) != sessions or len(rows) != site["polls"]:
        raise ValueError("Phase polls do not match the archived trajectory sessions")
    strict = phase_clock(rows, start, end - start)
    source = ["".join(ch) for ch in zip(*strict.values())]
    if runs(source) != site["replay"]:
        raise ValueError("Could not reproduce the original signal clock")
    decoded = [(t, s, json.loads(p)) for t, s, p in rows]
    # Change only phases actually assigned to the westbound movements.
    phases = sorted(set(site["approaches"]["E"]["phases"]))
    result = [list(state) for state in source]
    audit = {}
    for phase in phases:
        inferred = partial_channel(decoded, start, end-start, phase)
        added = [c if old == "?" else "?" for c, old in zip(inferred, strict[phase])]
        for i, c in enumerate(added):
            if c != "?":
                result[i][phase-1] = c
        audit[phase] = [{
            "strict": 300 - strict[phase][i:i+300].count("?"),
            "partial": 300 - added[i:i+300].count("?"), "partialGreen": added[i:i+300].count("G")
        } for i in range(0, end-start, 300)]
    # Withhold the initialization flag on the first 25 minutes in five independent blocks.
    # Use only the aggregate clock for scoring. Its cached starting states cannot seed the estimate.
    masked = {}
    for phase in phases:
        emitted = comparable = agree = 0
        for offset in range(0, 1500, 300):
            lo = start + offset
            block = [(t, s, dict(raw, initialized=False)) for t, s, raw in decoded
                     if lo <= t < lo+300 and raw.get("initialized") is True]
            guess = partial_channel(block, lo, 300, phase)
            for a, b in zip(guess, strict[phase][offset:offset+300]):
                emitted += a != "?"
                comparable += a != "?" and b != "?"
                agree += a == b and b != "?"
        masked[phase] = dict(total=1500, emitted=emitted, comparable=comparable, agree=agree)
    gaps = []
    cursor = 0
    for unknown, grp in groupby(strict[phases[0]], lambda c: c == "?"):
        length = sum(1 for _ in grp)
        if unknown:
            gaps.append([start + cursor, length])
        cursor += length
    incomplete = [r for r in decoded if start <= r[0] < end and r[2].get("initialized") is False]
    return dict(start=start, sourceHash=check["sourceHash"], site=site_id, phases=phases,
                inHourPolls=sum(start <= t < end for t, _, _ in rows), incompletePolls=len(incomplete),
                sessionCount=len(sessions), masked=masked, gaps=gaps, evidence=audit, replay=runs(["".join(v) for v in result]))


def read_study(study):
    return site_evidence(study, *read_inputs(study), PLAZA)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("study", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--boston", action="store_true",
                        help="Compare Plaza-only against Plaza plus Boston at three westbound approaches")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        packet = Path(temp) / "phase-evidence.json"
        if args.boston:
            check, snapshot = read_inputs(args.study)
            evidence = [site_evidence(args.study, check, snapshot, site_id) for site_id in (PLAZA, BOSTON)]
        else:
            evidence = read_study(args.study)
        packet.write_text(json.dumps(evidence))
        subprocess.run(["node", str(Path(__file__).with_name("compare_plaza_gap.cjs")),
                        str(args.study), str(packet), str(args.output)], check=True)


if __name__ == "__main__":
    main()
