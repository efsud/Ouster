"""Build like-for-like Palm westbound gate comparisons from an archived or rolling hour."""
import argparse
import json
import os
import sqlite3
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from contextlib import closing, contextmanager
from functools import lru_cache
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))
from scripts.build_plaza_gap_study import partial_channel, PLAZA, BOSTON
from scripts.build_florida_simulation import phase_clock, runs, template
from scripts.palm_gate_geometry import PALM, local_geometry, raw_pair, lateral_evidence
from deepctm.florida_rolling import read_frame_window

STUDY = ROOT / "data/mgctm/validation-20261124-20261208T200100"
BUFFER = ROOT / "data/florida-rolling"
PUBLIC = ROOT / "dashboard/static"


def read(path):
    return json.loads(path.read_bytes())


def atomic(path, obj):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        json.dump(obj, tmp, allow_nan=False, separators=(",", ":"))
    os.replace(tmp.name, path)


def make_context(snapshot, archive):
    report = read(STUDY / "validation-report.json")
    frozen = read(STUDY / "frozen-model.json")
    start, end = snapshot["start"], snapshot["end"]
    sources, clocks = {}, []
    geometry = frozen["geometry"]
    obs = {s["id"]: s for s in snapshot["sites"]}
    if end-start != 3600 or set(obs) != {s["id"] for s in geometry}:
        raise ValueError("Recording is missing required sites or a full-hour time axis")
    reasons = []
    path = STUDY / "check-phases.sqlite3" if archive else BUFFER / "buffer.sqlite3"
    with sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True, timeout=20) as db:
        db.execute("BEGIN")
        for k, ref in enumerate(geometry):
            sid = ref["id"]
            site = obs[sid]
            if abs(site["station_m"] - ref["station"]) > .05:
                raise ValueError("Station geometry differs from the frozen model")
            sessions = {str(t["source_key"][0]) for t in site["tracks"] if t.get("source_key")}
            rows = [r for r in db.execute(
                "SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received",
                (sid, start-10, end+10)) if r[1] in sessions]
            streams = phase_clock(rows, start, 3600)
            original = runs(["".join(z) for z in zip(*streams.values())])
            fallback=False
            if archive:
                period = report["check"]
                known = period["timing"]["sites"][k]
                if (period["start"], period["end"], known["id"], known["replay"]) != (start, end, sid, original):
                    raise ValueError("Archived original phase clock differs")
                schedule = known["template"]
            else:
                if not site["raw_frames"]:
                    reasons.append(ref["name"]+" has incomplete frame coverage")
                if not sessions or {r[1] for r in rows} != sessions:
                    reasons.append(ref["name"]+" lacks session-matched phase evidence")
                try:
                    schedule, _ = template(streams, ref["approaches"]["E"]["phases"][0])
                except ValueError:
                    schedule = report["train"]["timing"]["sites"][k]["template"]
                    fallback=True
            if sid in (BOSTON, PLAZA):
                decoded = [(t, session, json.loads(raw)) for t,session,raw in rows]
                for ph in set(ref["approaches"]["E"]["phases"]):
                    partial = partial_channel(decoded, start, 3600, ph)
                    streams[ph] = "".join(b if a=="?" else a for a,b in zip(streams[ph],partial))
            clocks.append(dict(template=schedule,replay=runs(["".join(z) for z in zip(*streams.values())])))
            ph=ref["approaches"]["E"]["phases"][0]
            sources[sid]=dict(trainingWarmup=fallback,frameBins=[round(60*sum(site["coverage"][i:i+5])) for i in range(0,60,5)],frameSeconds=round(sum(site["coverage"])*60),polls=len(rows),knownWestbound=3600-streams[ph].count("?"),
                              knownWestboundBins=[300-streams[ph][i:i+300].count("?") for i in range(0,3600,300)])
    context=dict(start=start,mode="archive" if archive else "live",geometry=geometry,physics=frozen["physics"],
                 clocks=clocks,sources=sources,modelReason=". ".join(reasons))
    if archive:
        context["input"]=report["check"]["timing"]
        for site,clock in zip(context["input"]["sites"],clocks):
            site.update(clock)
        previous=read(PUBLIC/"florida-simulation-boston-gap.local.json")
        if previous["sourceHash"]!=report["check"]["sourceHash"]:raise ValueError("Mismatch with Boston baseline")
        context["archiveRows"]=next(s["rows"] for s in previous["sites"] if s["id"]==PALM)
    return context


@contextmanager
def palm_projection_reader(reader):
    """Reuse only Palm's prepared frames across projections of one SQLite snapshot."""
    if not reader.in_transaction:
        raise ValueError("All Palm projections must share a read transaction")
    cached = lru_cache(maxsize=1)(read_frame_window)
    def read(db, site, *settings):
        if db is not reader:
            raise ValueError("Unexpected database for the paired gate comparison")
        project = cached if site == PALM else read_frame_window
        return project(db, site, *settings)
    try:
        yield read
    finally:
        cached.cache_clear()


def build(archive=False, end=None, snapshot_path=None):
    with tempfile.TemporaryDirectory(prefix="sr436-palm-") as folder:
        folder=Path(folder)
        changed = None
        lateral = None
        if archive:
            snapshot_path = STUDY / "check-snapshot.json"
        if snapshot_path:
            snapshot = read(snapshot_path)
            geom = local_geometry(snapshot)
        else:
            from dashboard.server import sites
            from deepctm.florida_rolling import build_hour_from_reader
            entries = [site for site in sites() if site["region"] == "Florida"]
            db_path = BUFFER / "buffer.sqlite3"
            with closing(sqlite3.connect(db_path.resolve().as_uri()+"?mode=ro", uri=True, timeout=30)) as reader:
                reader.execute("BEGIN")
                with palm_projection_reader(reader) as frame_reader:
                    snapshot = build_hour_from_reader(reader, entries, "Florida", end, observations_only=True, frame_reader=frame_reader)
                    geom = local_geometry(snapshot)
                    _, changed = raw_pair(snapshot, db_path, entries, geom, reader=reader, frame_reader=frame_reader)
                    lateral = lateral_evidence(snapshot, db_path, entries, geom, reader=reader, frame_reader=frame_reader)
            snapshot_path = folder / "tracks.json"
            snapshot_path.write_text(json.dumps(snapshot, allow_nan=False, separators=(",",":")))
        context = make_context(snapshot, archive)
        context["lateral"] = lateral
        context["map"] = {k:v for k,v in geom.items() if k != "segments"}
        if changed is not None:
            candidate = folder / "mapped.json"
            candidate.write_text(json.dumps(changed, allow_nan=False, separators=(",",":")))
            context["mappedPath"] = str(candidate)
        del snapshot
        ctx, result=folder/"context.json",folder/"result.json"
        ctx.write_text(json.dumps(context,allow_nan=False,separators=(",",":")))
        subprocess.run(["node",str(ROOT/"scripts/palm_gate_measurements.cjs"),str(snapshot_path),str(ctx),str(result)],check=True)
        return read(result)


def following_evening():
    """Replay the archived study's local clock hour one day later from retained raw frames."""
    archived = read(PUBLIC / "florida-simulation-palm-archive.local.json")
    previous_end = datetime.fromtimestamp(archived["end"], ZoneInfo("America/New_York"))
    end = int((previous_end + timedelta(days=1)).timestamp())
    if read(BUFFER / "status.json")["buffer_end"] < end:
        raise ValueError("The corresponding evening hour has not finished recording")
    product = build(end=end)
    g = product["gates"]["70"]
    if not g.get("mapped") or not all(row["covered"] for row in g["mapped"]):
        raise ValueError("The rolling source does not cover all twelve evening intervals")
    product["mode"] = "evening"
    return product


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    source=p.add_mutually_exclusive_group()
    source.add_argument("--archive",action="store_true")
    source.add_argument("--following-evening",action="store_true",help="Replay the same local clock hour the following day while its raw frames are retained")
    p.add_argument("--output",required=True,type=Path)
    args=p.parse_args()
    if args.following_evening:
        product=following_evening()
    else:
        end=None if args.archive else int(read(BUFFER/"status.json")["buffer_end"]//300)*300
        product=build(args.archive,end)
    with args.output.open("x") as out:json.dump(product,out,allow_nan=False,separators=(",",":"))
