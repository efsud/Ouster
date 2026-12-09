"""Compare two spatial filters on identical retained raw Palm frames, in the same SDK basis."""
import json
import math
import sqlite3
from pathlib import Path
from contextlib import closing, nullcontext

ROOT=Path(__file__).resolve().parents[1]
PALM="OBC-AG-SA-C257225"


def local_geometry(snapshot):
    s=next(x for x in snapshot["sites"] if x["id"]==PALM)
    origin=snapshot["transform_manifest"]["sites"][PALM]["origin"]
    bearing=math.radians(s["projection_bearing_deg"]);c,sn=math.cos(bearing),math.sin(bearing)
    def xy(point):
        north=(point[0]-origin["lat"])*111320
        east=(point[1]-origin["lng"])*111320*math.cos(math.radians(origin["lat"]))
        return [east*c+north*sn,-east*sn+north*c]
    def ll(x,y):
        return [origin["lat"]+(sn*x+c*y)/111320,origin["lng"]+(c*x-sn*y)/(111320*math.cos(math.radians(origin["lat"])))]
    roads=json.loads((ROOT/"dashboard/static/sr436-heatmap-roads.json").read_bytes())
    links=[v["westbound"] for k,v in roads["links"].items() if PALM in k.split("|")]
    segs=[]
    for line in links:
        for a,b in zip(line,line[1:]):
            p,q=xy(a),xy(b)
            if max(p[0],q[0])>=-145 and min(p[0],q[0])<=145:segs.append([p,q])
    gates={}
    for g in [10,30,50,70]:
        a,b=next((a,b) for a,b in segs if min(a[0],b[0])<=g<=max(a[0],b[0]) and a[0]!=b[0])
        y=a[1]+(b[1]-a[1])*(g-a[0])/(b[0]-a[0])
        gates[g]=dict(center=ll(g,y),offset=y,legacy=[ll(g,-18),ll(g,18)],mapped=[ll(g,y-12),ll(g,y+12)])
    return dict(gates=gates,origin=[origin["lat"],origin["lng"]],segments=segs,bearing=s["projection_bearing_deg"],
                source=roads["source"],asOf=roads.get("asOf"))


def same_capture(old, new):
    keys=("raw_frames","frames","first_receipt","last_receipt")
    return (all(old[k]==new[k] for k in keys) and
            math.isclose(old["projection_bearing_deg"],new["projection_bearing_deg"],abs_tol=1e-12) and
            old["movement_summary"]["movements"]==new["movement_summary"]["movements"])


def raw_pair(snapshot,db_path,entries,geom,rebuild_original=False,reader=None):
    from deepctm.florida_rolling import build
    config={"version":"palm-wb-road-aperture","sites":{PALM:{"segments_xy":geom["segments"],"bearing_deg":geom["bearing"]}}}
    old=next(s for s in snapshot["sites"] if s["id"]==PALM)
    connection = nullcontext(reader) if reader is not None else closing(sqlite3.connect(db_path.resolve().as_uri()+"?mode=ro", uri=True, timeout=30))
    with connection as reader:
        if not reader.in_transaction:
            reader.execute("BEGIN")
        def extract(axes):
            value=build(reader,entries,snapshot["end"],road_axes=axes,time_basis=snapshot["time_basis"],
                        processing_interval_s=snapshot["processing_interval_s"],moderate_timing_sites=snapshot["moderate_timing_sites"],
                        retain_stationary_context=snapshot.get("stationary_context_enabled",False),
                        clock_reorder_s=snapshot.get("clock_reorder_limit_s",0.),
                        merge_vehicle_classes=snapshot.get("merge_vehicle_classes",False),only_sites={PALM})
            if value["transform_manifest"]!=snapshot["transform_manifest"]:raise ValueError("SDK transform changed")
            return value["sites"][0]
        if rebuild_original:old=extract(None)
        new=extract(config)
    return old,new if same_capture(old,new) else None


def lateral_evidence(snapshot, db_path, entries, geom):
    """Locate actual raw 70 m crossings before using either candidate lateral strip."""
    from deepctm.florida_rolling import build
    from deepctm.road_axes import road_contains
    from statistics import median
    import bisect
    crossings = {}
    def collect(site, key, points):
        for before, after in zip(points, points[1:]):
            t, x, y = before[:3]
            u, xx, yy = after[:3]
            if x > 70 >= xx and 0 < u-t <= 3:
                weight = (x-70)/(x-xx)
                crossings[(tuple(key), points[0][0], points[-1][0])] = (t+weight*(u-t), y+weight*(yy-y))
                break
    with closing(sqlite3.connect(db_path.resolve().as_uri()+"?mode=ro", uri=True, timeout=30)) as db:
        db.execute("BEGIN")
        result = build(db, entries, snapshot["end"], track_observer=collect, time_basis=snapshot["time_basis"],
                       processing_interval_s=snapshot["processing_interval_s"], moderate_timing_sites=snapshot["moderate_timing_sites"],
                       clock_reorder_s=snapshot.get("clock_reorder_limit_s",0.), merge_vehicle_classes=snapshot.get("merge_vehicle_classes",False),
                       only_sites={PALM}, across_limit_m=60.)
    site = result["sites"][0]
    if result["transform_manifest"] != snapshot["transform_manifest"]:
        raise ValueError("Broad-strip crossing probe uses a different SDK transform")
    hits = {}
    for track in site["tracks"]:
        key = tuple(track["source_key"])
        candidate = crossings.get((key, track["receipt_start"], track["receipt_end"]))
        if track["direction"] != "westbound" or track["class_type"] not in {"1","2","3","4","5","6","7","8","9","15"} or not candidate:
            continue
        if candidate[0] >= snapshot["end"]:
            continue
        movement = track["movement"].get("movement") or "unknown"
        if key[:2] not in hits or candidate[0] < hits[key[:2]][0]:
            hits[key[:2]] = (*candidate, movement)
    def describe(values):
        edges = list(range(-60, 61, 5))
        bins = [0] * (len(edges)-1)
        for y in values:
            i = min(len(bins)-1, max(0,bisect.bisect_right(edges,y)-1))
            bins[i] += 1
        return dict(total=len(values), median=median(values) if values else None,
                    original=sum(abs(y)<=18 for y in values),
                    mapped=sum(road_contains(70,y,geom["segments"]) for y in values),
                    histogram=bins)
    groups = {label:describe([y for _,y,m in hits.values() if m==label]) for label in sorted({m for _,_,m in hits.values()})}
    return dict(halfWidth=60, histogramEdges=list(range(-60,61,5)), rawFrames=site["raw_frames"],
                center=geom["gates"][70]["offset"], groups=groups)


def check_frozen(frozen):
    """Reprocess both apertures inside one read transaction on the frozen raw stream."""
    import subprocess
    import sys
    import tempfile
    sys.path.insert(0, str(ROOT))
    from dashboard.server import sites
    snapshot = json.loads((frozen / "snapshot.json").read_bytes())
    entries = [s for s in sites() if s["region"] == "Florida"]
    old, new = raw_pair(snapshot, frozen / "raw.sqlite3", entries, local_geometry(snapshot), rebuild_original=True)
    if new is None:
        raise ValueError("Paired input check failed")
    with tempfile.TemporaryDirectory() as temp:
        totals = {}
        for label, site in (("original", old), ("mapped", new)):
            path = Path(temp) / "site.json"
            path.write_text(json.dumps(site, separators=(",", ":")))
            script = "const {audit}=require('./scripts/palm_gate_measurements.cjs');const fs=require('fs');console.log(JSON.stringify(audit(JSON.parse(fs.readFileSync(process.argv[1]))).tallies))"
            totals[label] = json.loads(subprocess.check_output(["node", "-e", script, str(path)], cwd=ROOT))
    return dict(start=snapshot["start"], end=snapshot["end"], rawFrames=old["raw_frames"], processed=old["frames"], gates=totals,
                lateral=lateral_evidence(snapshot, frozen / "raw.sqlite3", entries, local_geometry(snapshot)))


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Audit both Palm westbound filters on a frozen Florida raw-data directory")
    parser.add_argument("frozen", type=Path)
    print(json.dumps(check_frozen(parser.parse_args().frozen), indent=2))
