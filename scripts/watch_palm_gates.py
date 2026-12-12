"""Publish rolling gate checks and retain distinct five-minute intervals for a bounded audit."""
import argparse
import csv
import tempfile
import fcntl
import json
import math
import subprocess
import sqlite3
import sys
import time
from pathlib import Path
from statistics import median
from zoneinfo import ZoneInfo
from datetime import datetime

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.publish_palm_gate_audit import BUFFER, PUBLIC, atomic, build, read

LIVE = PUBLIC / "florida-simulation-palm-live.local.json"
STATUS = PUBLIC / "florida-simulation-palm-status.local.json"
GATES = ("70", "50", "30")
ZONE = ZoneInfo("America/New_York")


def watermark(status, now):
    stamp = status.get("buffer_end")
    if status.get("ingestion_state") != "receiving" or not isinstance(stamp, (int, float)):
        return None
    if not math.isfinite(stamp) or not 0 <= now - stamp <= 120:
        return None
    return 300 * math.floor((stamp - 3) / 300)


def record_positions(db,data,start,until):
    db.execute("CREATE TABLE IF NOT EXISTS positions(end INTEGER PRIMARY KEY,window_end INTEGER,sample TEXT)")
    wide = data.get("lateral")
    if not wide:
        return
    if sum(b["total"] for b in wide["bins"]) != wide["groups"].get("EW", {}).get("total", 0):
        raise ValueError("Five-minute through crossings differ from the broad-search hour")
    for i,sample in enumerate(wide["bins"]):
        end=data["start"]+(i+1)*300
        if end-300>=start and end<=until:
            db.execute("INSERT OR IGNORE INTO positions VALUES(?,?,?)",(end,data["end"],json.dumps(sample)))
    db.commit()


def save_bins(db, data, start, until):
    record_positions(db,data,start,until)
    for i, observed in enumerate(data["gates"]["70"]["observed"]):
        end = data["start"] + (i + 1) * 300
        if end - 300 < start or end > until:
            continue
        palm = data["sources"][data["site"]]
        values = {"phaseSeconds": palm.get("knownWestboundBins", [None] * 12)[i]}
        if data.get("corridor"):
            values["corridor"] = {key: dict(name=a["name"], direction=a["dir"], boundary=a["boundary"],
                                         observed=a["observed"][i], model=a["model"][i], phaseSeconds=a["known"][i])
                                  for key, a in data["corridor"].items()}
        for gate, series in data["gates"].items():
            values[gate] = {key: series[key][i] if key in series else None for key in ("observed", "mapped", "model")}
        # Keep the earliest hour that contains this complete interval. A later raw-paired
        # hour may replace an interim row that could only evaluate the original strip.
        db.execute("""INSERT INTO bins VALUES(?,?,?,?) ON CONFLICT(end) DO UPDATE SET
                      window_end=excluded.window_end, covered=excluded.covered, records=excluded.records
                      WHERE json_extract(bins.records,'$."70".mapped') IS NULL
                      AND json_extract(excluded.records,'$."70".mapped') IS NOT NULL
                      OR (json_extract(bins.records,'$.phaseSeconds') IS NULL OR
                          (json_extract(bins.records,'$.corridor') IS NULL AND json_extract(excluded.records,'$.corridor') IS NOT NULL))
                      AND json_extract(excluded.records,'$.phaseSeconds') IS NOT NULL
                      AND json_extract(excluded.records,'$."70".mapped') IS NOT NULL""",
                   (end, data["end"], observed["covered"], json.dumps(values)))
    db.commit()


def scores(rows, key, strip, corridor=False):
    counts, delays = [], []
    entries = trips = available = 0
    for _, coverage, series in rows:
        item = series.get("corridor", {}).get(key) if corridor else series[key]
        if not item:
            continue
        observed = item.get(strip)
        if observed is None or not observed["covered"]:
            continue
        available += 1
        entries += observed["count"]
        trips += observed["n"]
        model = item["model"]
        known = item.get("phaseSeconds") if corridor else series.get("phaseSeconds")
        visible = observed["stop"] and observed["n"] >= .5 * observed["stop"]
        if model and observed["covered"] >= 240 and (known or 0) >= 240 and visible:
            if observed["count"] > 0 and not item.get("boundary", False):
                counts.append(abs(observed["count"] - model["count"]))
            if observed["n"] >= 15 and observed["delay"] is not None and model["delay"] is not None:
                delays.append(abs(observed["delay"] - model["delay"]))
    return dict(bins=available, entries=entries, pairs=trips, countBins=len(counts),
                countMAE=sum(counts) / len(counts) if counts else None,
                countMedianAE=median(counts) if counts else None, delayBins=len(delays),
                delayMAE=sum(delays) / len(delays) if delays else None)


def same_interval_totals(rows):
    """Compare both strips with the CTM over the same available five-minute intervals."""
    methods = ("observed", "mapped", "model")
    counts = {name: 0 for name in methods}
    completed = {name: 0 for name in methods}
    delay_seconds = {name: 0.0 for name in methods}
    bins = 0
    for _, _, record in rows:
        gate = record["70"]
        if not all(gate.get(name) and gate[name].get("covered", 0) > 0 for name in methods[:2]):
            continue
        if not gate.get("model") or gate["model"].get("count") is None:
            continue
        bins += 1
        for name in methods:
            series = gate[name]
            counts[name] += series["count"]
            trips = series.get("trips" if name == "model" else "n", 0)
            if trips and series.get("delay") is not None:
                delay_seconds[name] += trips * series["delay"]
                completed[name] += trips
    result = {"bins": bins}
    for name in methods:
        n = completed[name]
        result[name] = dict(entries=counts[name] if bins else None, trips=n if bins else None,
                            delay=delay_seconds[name] / n if n else None)
    return result


def summary(db, start, until):
    rows = [(end, c, json.loads(r)) for end, c, r in db.execute(
        "SELECT end,covered,records FROM bins WHERE end-300>=? AND end<=? ORDER BY end", (start, until))]
    slots = max(0, math.floor(until / 300) - math.ceil(start / 300))
    seen = {end for end, _, _ in rows}
    due = range((math.ceil(start / 300) + 1) * 300, int(min(time.time(), until) // 300) * 300 + 1, 300)
    def report(group):
        return {gate: {strip: scores(group, gate, strip) for strip in ("observed", "mapped")} for gate in GATES}
    periods = {}
    comparisons = {"all": same_interval_totals(rows)}
    for label, lower, upper in [("morning", 7, 9), ("afternoon", 16, 18)]:
        group = [row for row in rows if lower <= datetime.fromtimestamp(row[0] - 300, ZONE).hour < upper]
        periods[label] = report(group)["70"]
        comparisons[label] = same_interval_totals(group)
    corridor = {}
    for _, _, record in reversed(rows):
        if record.get("corridor"):
            for key,a in record["corridor"].items():
                corridor[key] = dict(name=a["name"], direction=a["direction"], boundary=a["boundary"],
                                     **scores(rows,key,"observed",corridor=True))
            break
    positions_by_end = [(end,json.loads(sample)) for end,sample in db.execute(
        "SELECT end,sample FROM positions JOIN bins USING(end) WHERE end-300>=? AND end<=?",(start,until))]
    def position_totals(records):
        return dict(bins=len(records), **{key:sum(r[key] for _,r in records) for key in ("total","original","mapped")})
    positions = position_totals(positions_by_end)
    positions["peaks"] = {label:position_totals([r for r in positions_by_end if lower <= datetime.fromtimestamp(r[0]-300,ZONE).hour < upper])
                          for label,lower,upper in (("morning",7,9),("afternoon",16,18))}
    return dict(bins=len(rows), expected=slots, positions=positions, corridor=corridor, missingDue=sum(t not in seen for t in due),
                lowCoverage=sum(c < 240 for _, c, _ in rows), gates=report(rows), peaks=periods, comparisons=comparisons)


def publish_intervals(db,start,until):
    target = PUBLIC / "florida-simulation-palm-day.local.csv"
    with tempfile.NamedTemporaryFile(mode="w", newline="", dir=target.parent, delete=False) as stream:
        writer = csv.writer(stream)
        samples={end:json.loads(raw) for end,raw in db.execute("SELECT end,sample FROM positions")}
        writer.writerow(["start_new_york","end_new_york","publication_end_unix","entry_gate_m","strip","frame_seconds",
                         "through_phase_seconds","entries","two_gate_trips","downstream_crossings","mean_delay_s",
                         "ctm_entries","ctm_mean_delay_s","broad_through_crossings","inside_original_strip","inside_mapped_strip",
                         "median_through_offset_north_m"])
        for end,window_end,raw in db.execute("SELECT end,window_end,records FROM bins WHERE end-300>=? AND end<=? ORDER BY end",(start,until)):
            record = json.loads(raw)
            times = [datetime.fromtimestamp(t,ZONE).isoformat() for t in (end-300,end)]
            for gate in GATES:
                item=record[gate]
                model=item["model"] or {}
                spatial=samples.get(end,{}) if gate=="70" else {}
                for strip in ("observed","mapped"):
                    o=item.get(strip) or {}
                    measured=o if o.get("covered") else {}
                    writer.writerow([*times,window_end,gate,strip,o.get("covered"),record.get("phaseSeconds"),
                                     measured.get("count"),measured.get("n"),measured.get("stop"),measured.get("delay"),model.get("count"),model.get("delay"),
                                     spatial.get("total"),spatial.get("original"),spatial.get("mapped"),spatial.get("median")])
    Path(stream.name).replace(target)


def final_report(status):
    totals = status["summary"]
    def fmt(value):
        return f"{value:.2f}" if value is not None else "—"
    def stamp(t):
        return datetime.fromtimestamp(t, ZONE).strftime("%Y-%m-%d %H:%M:%S %Z")
    lines = ["# Florida SR-436 gate and CTM audit", "",
             f'{stamp(status["start"])} through {stamp(status["until"])}.',
             f'{totals["bins"]} of {totals["expected"]} complete five-minute intervals were saved. '
             f'{totals["missingDue"]} scheduled intervals lacked a row. {totals["gates"]["70"]["observed"]["bins"]} intervals contained Palm frames. '
             f'{totals["lowCoverage"]} saved intervals had under 240 seconds of Palm frame coverage.',
             "", "## Palm Springs westbound", "",
             "| Period and gates | Available bins | Entries | Paired trips | Scored count bins | Count MAE (veh) | Scored delay bins | Delay MAE (s/veh) |",
             "|---|---:|---:|---:|---:|---:|---:|---:|"]
    def palm_row(title,m):
        lines.append(f'| {title} | {m["bins"]} | {m["entries"] if m["bins"] else "—"} | {m["pairs"] if m["bins"] else "—"} | {m["countBins"]} | {fmt(m["countMAE"])} | {m["delayBins"]} | {fmt(m["delayMAE"])} |')
    for gate in GATES:
        for strip, m in totals["gates"][gate].items():
            palm_row(f'{gate} to 10 m, {strip}',m)
    for period,m in totals["peaks"].items():
        for strip,v in m.items():
            palm_row(f'{period}, 70 to 10 m, {strip}',v)
    lines += ["", "### Entries and delay over the same five-minute intervals", "",
              "Both strips and the CTM must have data at the 70 m gate. Each mean uses that method’s completed trips between the 70 m and 10 m lines. The CTM reports fractional vehicle mass.", "",
              "| Period | Source | Shared intervals | Entries | Completed trips | Mean delay (s/veh) |",
              "|---|---|---:|---:|---:|---:|"]
    for period, comparison in totals["comparisons"].items():
        for method, label in (("observed", "Original strip"), ("mapped", "Mapped strip"), ("model", "CTM")):
            v = comparison[method]
            lines.append(f'| {period} | {label} | {comparison["bins"]} | {fmt(v["entries"])} | {fmt(v["trips"])} | {fmt(v["delay"])} |')
    pos=totals["positions"]
    lines += ["", f'Across {pos["bins"]} intervals with raw lateral checks, {pos["total"]} distinct classified through crossings were located in a broad 60 m search on either side of the axis. The original strip included {pos["original"]} crossing positions and the mapped strip included {pos["mapped"]}.', "", "## Original 70 m gates across the corridor", "",
              "| Intersection | Direction | Scored count bins | Count MAE (veh) | Scored delay bins | Delay MAE (s/veh) |",
              "|---|---|---:|---:|---:|---:|"]
    for a in totals["corridor"].values():
        lines.append(f'| {a["name"]} | {a["direction"]} | {a["countBins"]} | {fmt(a["countMAE"])} | {a["delayBins"]} | {fmt(a["delayMAE"])} |')
    lines += ["", "Count and delay scores require 240 seconds each of frame coverage and known through signal, and a continuous entry on at least half the downstream crossings. Count scores require positive entries and an internal approach. Delay scores require 15 observed traversals and one modeled vehicle. Directional coverage and eligibility can differ between filters. External demand and signal replay come from the recording. Field accuracy requires independently measured traffic.", ""]
    return "\n".join(lines)


def watch(start, until, keep_live=False):
    if until <= start:
        raise ValueError("Audit end must follow start")
    folder = ROOT / "data/mgctm/palm-gate-watch"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "publisher.lock").open("a") as guard:
        fcntl.flock(guard, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with sqlite3.connect(folder / f"audit-{start}.sqlite3") as db:
            db.execute("CREATE TABLE IF NOT EXISTS bins(end INTEGER PRIMARY KEY,window_end INTEGER,covered INTEGER,records TEXT)")
            db.execute("CREATE TABLE IF NOT EXISTS windows(end INTEGER PRIMARY KEY,processed REAL,frames INTEGER,modeled INTEGER)")
            db.execute("CREATE TABLE IF NOT EXISTS positions(end INTEGER PRIMARY KEY,window_end INTEGER,sample TEXT)")
            last = db.execute("SELECT max(end) FROM windows").fetchone()[0] or 0
            first = True
            errors = 0
            final_path = folder / f"summary-{start}.json"
            while True:
                now = time.time()
                finished = now >= until
                state, reason = "waiting", None
                totals = summary(db, start, until)
                def status(state, reason=None):
                    return dict(start=start, until=until, updated=time.time(), state=state, reason=reason, last=last,
                                auditComplete=finished, failedAttempts=errors, summary=totals)
                if finished and not final_path.exists():
                    result = status("complete")
                    report_file = folder / f"report-{start}.md"
                    temp = report_file.with_suffix(".tmp")
                    temp.write_text(final_report(result))
                    temp.replace(report_file)
                    atomic(final_path, result)
                if finished and not keep_live:
                    atomic(STATUS, status("complete"))
                    break
                try:
                    end = watermark(read(BUFFER / "status.json"), now)
                    if end is None:
                        state, reason = "stale", "Collector receipt watermark is missing or older than two minutes."
                    elif end > last or first or not LIVE.exists():
                        atomic(STATUS, status("building"))
                        data = build(end=end)
                        atomic(LIVE, data)
                        if not finished:
                            save_bins(db, data, start, until)
                            publish_intervals(db,start,until)
                            modeled = sum(r is not None for r in data["gates"]["30"].get("model", []))
                            db.execute("INSERT OR REPLACE INTO windows VALUES(?,?,?,?)", (end, time.time(), data["frames"], modeled))
                            db.commit()
                            totals = summary(db, start, until)
                        last, state, first = end, "receiving", False
                    else:
                        state = "receiving"
                except Exception as exc:
                    state, reason = "retrying", type(exc).__name__ + ": " + str(exc)[:300]
                    errors += 1
                    print(reason, flush=True)
                atomic(STATUS, status(state, reason))
                time.sleep(30 if finished else max(0, min(30, until - time.time())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", required=True, type=int)
    parser.add_argument("--until", required=True, type=int)
    parser.add_argument("--background", action="store_true", help="Run the local publisher independently of the terminal")
    parser.add_argument("--keep-live", action="store_true", help="Continue serving live hours after closing the audit ledger")
    args = parser.parse_args()
    if args.background:
        folder = ROOT / "data/mgctm/palm-gate-watch"
        folder.mkdir(parents=True, exist_ok=True)
        command = [sys.executable, "-B", __file__, "--start", str(args.start), "--until", str(args.until)]
        if args.keep_live:
            command.append("--keep-live")
        with (folder / "publisher.log").open("ab") as log:
            worker = subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        remaining = max(0, math.ceil(args.until-time.time()))
        if sys.platform == "darwin" and remaining:
            subprocess.Popen(["/usr/bin/caffeinate","-i","-t",str(remaining),"-w",str(worker.pid)],
                             stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,start_new_session=True)
        print(f"Started Palm gate publisher PID {worker.pid}")
    else:
        watch(args.start, args.until, args.keep_live)
