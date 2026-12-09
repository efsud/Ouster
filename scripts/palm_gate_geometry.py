"""Compare two spatial filters on identical retained raw Palm frames, in the same SDK basis."""
import json
import math
import sqlite3
from pathlib import Path
from contextlib import closing, nullcontext

ROOT=Path(__file__).resolve().parents[1]
if __name__ == "__main__":
    import sys
    sys.path.insert(0, str(ROOT))
from deepctm.florida_rolling import read_frame_window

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


def raw_pair(snapshot,db_path,entries,geom,rebuild_original=False,reader=None,frame_reader=read_frame_window):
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
                        merge_vehicle_classes=snapshot.get("merge_vehicle_classes",False),only_sites={PALM},observations_only=True,frame_reader=frame_reader)
            if value["transform_manifest"]!=snapshot["transform_manifest"]:raise ValueError("SDK transform changed")
            return value["sites"][0]
        if rebuild_original:old=extract(None)
        new=extract(config)
    return old,new if same_capture(old,new) else None


def lateral_evidence(snapshot, db_path, entries, geom, reader=None, frame_reader=read_frame_window):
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
    connection = nullcontext(reader) if reader is not None else closing(sqlite3.connect(db_path.resolve().as_uri()+"?mode=ro", uri=True, timeout=30))
    with connection as db:
        if not db.in_transaction:
            db.execute("BEGIN")
        result = build(db, entries, snapshot["end"], track_observer=collect, time_basis=snapshot["time_basis"],
                       processing_interval_s=snapshot["processing_interval_s"], moderate_timing_sites=snapshot["moderate_timing_sites"],
                       clock_reorder_s=snapshot.get("clock_reorder_limit_s",0.), merge_vehicle_classes=snapshot.get("merge_vehicle_classes",False),
                       only_sites={PALM}, across_limit_m=60., observations_only=True, frame_reader=frame_reader)
    site = result["sites"][0]
    if result["transform_manifest"] != snapshot["transform_manifest"]:
        raise ValueError("Broad-strip crossing probe uses a different SDK transform")
    hits = {}
    for track in site["tracks"]:
        key = tuple(track["source_key"])
        candidate = crossings.get((key, track["receipt_start"], track["receipt_end"]))
        if track["direction"] != "westbound" or track["class_type"] not in {"1","2","3","4","5","6","7","8","9","15"} or not candidate:
            continue
        if not snapshot["start"] <= candidate[0] < snapshot["end"]:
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
    bins = []
    for j in range(12):
        begin = snapshot["start"]+j*300
        values = [y for t,y,m in hits.values() if m=="EW" and begin<=t<begin+300]
        sample = describe(values)
        sample["frameSeconds"] = round(60*sum(site["coverage"][j*5:j*5+5]))
        bins.append(sample)
    return dict(bins=bins,halfWidth=60, histogramEdges=list(range(-60,61,5)), rawFrames=site["raw_frames"],
                center=geom["gates"][70]["offset"], groups=groups)


def check_pair(snapshot, db_path, entries, original, mapped):
    import subprocess
    import tempfile
    if mapped is None:
        raise ValueError("Paired input check failed")
    with tempfile.TemporaryDirectory() as temp:
        totals = {}
        for label, site in (("original", original), ("mapped", mapped)):
            path = Path(temp) / "site.json"
            path.write_text(json.dumps(site, separators=(",", ":")))
            script = "const {audit}=require('./scripts/palm_gate_measurements.cjs');const fs=require('fs');console.log(JSON.stringify(audit(JSON.parse(fs.readFileSync(process.argv[1]))).tallies))"
            totals[label] = json.loads(subprocess.check_output(["node", "-e", script, str(path)], cwd=ROOT))
    return dict(start=snapshot["start"], end=snapshot["end"], rawFrames=original["raw_frames"],
                processed=original["frames"], gates=totals,
                lateral=lateral_evidence(snapshot, db_path, entries, local_geometry(snapshot)))


def check_frozen(frozen, entries):
    """Build each filter from the frozen raw stream including its final receipts."""
    snapshot = json.loads((frozen / "snapshot.json").read_bytes())
    path = frozen / "raw.sqlite3"
    original, mapped = raw_pair(snapshot, path, entries, local_geometry(snapshot), rebuild_original=True)
    return check_pair(snapshot, path, entries, original, mapped)


def check_peak(capture, entries):
    """Apply the same gates independently to every complete hour of a saved Florida capture."""
    import gzip
    import tempfile
    from deepctm.florida_rolling import build_hour_from_reader
    manifest = json.loads((capture / "manifest.json").read_bytes())
    start, end = manifest["start"], manifest["end"]
    if end <= start or (end-start) % 3600:
        raise ValueError("Expected complete recording hours")
    sources = sorted(capture.glob(PALM + "*.jsonl.gz"))
    if not sources:
        raise ValueError("Palm raw frames were unavailable")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "palm.sqlite3"
        with closing(sqlite3.connect(path)) as db:
            db.execute("CREATE TABLE frames(site TEXT,session TEXT,received REAL,payload TEXT)")
            db.execute("CREATE TABLE phase_samples(site TEXT,session TEXT,received REAL,payload TEXT)")
            for source in sources:
                with gzip.open(source, "rt") as stream:
                    for line in stream:
                        row = json.loads(line)
                        if row["site"] != PALM:
                            raise ValueError("Unexpected sensor in raw capture")
                        if start <= row["received_at"] < end and "frame" in row["payload"]:
                            db.execute("INSERT INTO frames VALUES(?,?,?,?)",
                                       (PALM, row["session"], row["received_at"], json.dumps(row["payload"], separators=(",",":"))))
            db.execute("CREATE INDEX site_received ON frames(site,received)")
            db.commit()
            result = []
            for hour in range(int((end-start)/3600)):
                db.execute("BEGIN")
                snapshot = build_hour_from_reader(db,entries,"Florida",start+(hour+1)*3600,observations_only=True)
                original, mapped = raw_pair(snapshot,path,entries,local_geometry(snapshot),reader=db)
                result.append(check_pair(snapshot,path,entries,original,mapped))
                db.commit()
            return result


if __name__ == "__main__":
    import argparse
    from dashboard.server import sites
    parser = argparse.ArgumentParser(description="Audit Palm westbound gates on recorded raw frames")
    parser.add_argument("directory", type=Path)
    parser.add_argument("--peak", action="store_true", help="Read a peak recorder capture with compressed JSONL frames")
    args = parser.parse_args()
    inventory = [site for site in sites() if site["region"]=="Florida"]
    check = check_peak if args.peak else check_frozen
    print(json.dumps(check(args.directory,inventory),indent=2))
