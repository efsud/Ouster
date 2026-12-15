"""Replicate the spatial clipping diagnostic on earlier peaks. No CTM or phases."""
from concurrent.futures import ProcessPoolExecutor
import fcntl
import gzip
import json
import os

from sr436_gate_scan import ARMS, DEST, ROOT, SOURCES, roads, sites
from sr436_frame_pairs import probe

PEAKS = {"am": "20261113T115900Z-89fb0f", "pm": "20261113T205900Z-7f94bd"}


def frames(path, sid, start, end):
    with gzip.open(path) as stream:
        for line in stream:
            row = json.loads(line)
            assert row["site"] == sid and start <= row["received_at"] < end
            # Heartbeats can carry a timestamp without any sensor frame.
            # Do not treat them as observations or as filled receipt gaps.
            if not isinstance(row["payload"].get("frame"), dict):
                continue
            yield row["session"], row["received_at"], row["payload"]


def check(job):
    peak, i, meta, basis, masks, origin = job
    target = DEST / f"peak-{peak}-{i}.json"
    if target.exists():
        return target.name + " retained"
    folder = ROOT / "data/sr436" / PEAKS[peak]
    manifest = json.loads((folder / "manifest.json").read_bytes())
    index = json.loads((folder / "observed/index.json").read_bytes())
    sid = meta["id"]
    obs = next(s for s in index["sites"] if s["id"] == sid)
    assert manifest["state"] == "captured" and sid in manifest["verified_reception"]
    assert manifest["start"] == index["start"] and manifest["end"] == index["end"]
    assert manifest["end"] - manifest["start"] == 7200
    assert obs["sdk_origin"] == {"lat": origin["lat"], "lon": origin["lng"]}
    path, = folder.glob(sid + "-*.jsonl.gz")
    data = probe(frames(path, sid, index["start"], index["end"]), meta, basis, masks)
    assert data["raw"] == obs["frames"], (peak, i, data["raw"], obs["frames"])
    data.update(id=sid, peak=peak, start=index["start"], end=index["end"],
                gaps=obs["gaps_over_3s"], longest=obs["longest_gap_s"],
                orientation="Nov 24 projection assumed stable, unverified")
    tmp = target.with_suffix(".part")
    tmp.write_text(json.dumps(data, allow_nan=False))
    tmp.replace(target)
    hit = data["directions"]["westbound"][70]
    return (target.name, data["raw"], hit["outsideOnRoad"], hit["road"])


def publish(inventory):
    # Keep peaks independent of the frozen CTM files, masks and score export.
    report = {}
    for peak in PEAKS:
        report[peak] = []
        for i, site in enumerate(inventory):
            data = json.loads((DEST / f"peak-{peak}-{i}.json").read_bytes())
            assert data["id"] == site["id"] and data["peak"] == peak
            report[peak].append(data)
    path = ROOT / "dashboard/static/florida-simulation-gate-peaks.local.json"
    temp = DEST / "peak-report.part"
    temp.write_text(json.dumps(report, allow_nan=False))
    temp.replace(path)


def run():
    ref = json.loads((SOURCES["nov"] / "snapshot.json").read_bytes())
    inventory = sorted((s for s in sites() if s["region"] == "Florida"),
                       key=lambda s: s["reference_location"]["lng"])
    jobs = []
    for i in (6, 5, 2, 1, 4, 0, 3):
        meta = inventory[i]
        sid = meta["id"]
        transform = ref["transform_manifest"]["sites"][sid]
        origin = transform["origin"]
        assert meta["preview_rotation_deg"] == transform["rotation_deg"]
        assert bool(meta.get("preview_mirror_y")) == transform["mirror_y"]
        site = next(s for s in ref["sites"] if s["id"] == sid)
        basis = {k: site[k] for k in ("name", "projection_bearing_deg")}
        masks = {d: roads(basis, origin, sign)[0] for d, (sign, _) in ARMS.items()}
        for peak in PEAKS:
            jobs.append((peak, i, meta, basis, masks, origin))
    with ProcessPoolExecutor(max_workers=2) as pool:
        for result in pool.map(check, jobs):
            print(result, flush=True)
    publish(inventory)


if __name__ == "__main__":
    os.umask(0o077)
    DEST.mkdir(exist_ok=True, parents=True)
    with (DEST / "peaks.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        run()
