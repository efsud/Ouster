"""Export aggregate inputs for the read-only SR-436 signal timing laboratory."""
import argparse
import json
import math
import sqlite3
import statistics
import tempfile
from itertools import groupby
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FROZEN = Path("data/frozen/florida/20261124T194525Z")
DIRECTIONS = {"W": "eastbound", "E": "westbound"}
THROUGH = {"W": 6, "E": 2, "N": 8, "S": 4}
LEFT = {"W": 1, "E": 5, "N": 3, "S": 7}
DESTINATIONS = {"W": "ENS", "E": "WSN", "N": "SEW", "S": "NWE"}  # through, left, right


def read(path):
    return json.loads(path.read_text())


def phase_clock(rows, start, seconds):
    """Same receipt/change-time rule and 10 s/180 s limits as the hourly KPI publisher."""
    streams = {p: ["?"] * seconds for p in range(1, 9)}
    previous = None
    for stamp, session, payload in rows:
        raw = json.loads(payload)
        values = {}
        for p in streams:
            v = raw.get("phases", {}).get(str(p), {})
            age = v.get("received_at")
            valid = raw.get("initialized") and isinstance(age, (int, float)) and 0 <= stamp-age <= 180
            color = {"GREEN": "G", "YELLOW": "Y", "RED": "R"}.get(v.get("status"), "?") if valid else "?"
            values[p] = color
            if previous and session == previous[1] and 0 < stamp-previous[0] <= 10:
                old = previous[2][p]
                located = isinstance(age, (float, int)) and previous[0] < age <= stamp
                if old == color or located:
                    for t in range(max(0, math.ceil(previous[0]-start)), min(seconds, math.ceil(stamp-start))):
                        streams[p][t] = old if old == color or start+t < age else color
        previous = stamp, session, values
    return {p: "".join(seq) for p, seq in streams.items()}


def runs(sequence):
    return [[len(list(group)), key] for key, group in groupby(sequence)]


def template(streams, ref):
    cycles = []
    for phase in dict.fromkeys([ref, 6, 2]):
        driver = streams[phase]
        rises = [i for i in range(1, len(driver)) if driver[i] == "G" and driver[i-1] in "RY"]
        cycles.extend((i, j) for i, j in zip(rises, rises[1:]) if 40 <= j-i <= 360)
    if not cycles:
        raise ValueError("No complete usable reference phase cycle")
    typical = statistics.median(j-i for i, j in cycles)
    ticks = ["".join(streams[p][t] for p in range(1, 9)) for t in range(len(driver))]
    candidates = []
    for i, j in cycles:
        pattern = runs(ticks[i:j])
        def slot(phases, opposed):
            eligible = [(n, k) for k, (n, states) in enumerate(pattern)
                        if "Y" not in states and any(states[p-1] == "G" for p in phases)
                        and all(states[p-1] != "G" for p in opposed)]
            return max(eligible, default=(0, -1))
        main = slot([2, 6], [3, 4, 7, 8])
        side = slot([4, 8], [1, 2, 5, 6])
        if min(main[0], side[0]) < 1:
            continue
        # Prefer cycles with editable plateaus, known through indications and typical duration.
        missing = sum(s[i:j].count("?") for s in (streams[2], streams[6])) / 2
        absent = sum(s.count("G") >= 10 and "G" not in s[i:j] for s in streams.values())
        mix_error = sum(abs(s[i:j].count("G") - (j-i)*s.count("G")/len(driver)) for s in streams.values())
        score = (absent, min(main[0],side[0]) < 20, abs(j-i-typical)+missing+mix_error/3, abs((i+j)/2-len(driver)/2))
        candidates.append((score, dict(anchor=i, cycle=j-i, runs=pattern, main=main[1], side=side[1])))
    if not candidates:
        raise ValueError("No complete cycle with separate arterial and cross-street service")
    return min(candidates, key=lambda v:v[0])[1], runs(ticks)


def side_way(features, origin, arm):
    """Find a directed inbound OSM edge on the specified side near the junction."""
    sign = 1 if arm == "N" else -1
    options = []
    for f in features:
        prop = f["properties"]
        if prop.get("ref") == "SR 436": continue
        line = f["geometry"]["coordinates"]
        (x,y),(z,w) = line[0],line[-1]
        dx,dy = (z-x)*97600,(w-y)*111000
        offset = (y-origin["lat"])*111000*sign
        if dy*sign >= -1 or abs(dy) < .65*abs(dx) or offset < 8: continue
        distance = math.hypot((z-origin["lng"])*97600,(w-origin["lat"])*111000)
        if distance <= 32: options.append((distance, prop))
    if not options: return {}
    return min(options,key=lambda opt:opt[0])[1]


def lane_groups(way, main_attr=None):
    tags = way.get("turn:lanes") if way.get("oneway") else None
    lanes = main_attr["directionalLanes"] if main_attr else 1
    basis = "mapped directional lanes" if main_attr else "one inbound lane assumed"
    if not main_attr and str(way.get("lanes", "")).isdigit() and way.get("oneway"):
        lanes, basis = int(way["lanes"]), "mapped inbound one-way lanes"
    groups = {"shared": lanes}
    if isinstance(tags,str) and len(tags.split("|")) == lanes:
        for name in ("left","right"):
            n = tags.split("|").count(name)
            if 0 < n < groups["shared"]:
                groups[name] = n
                groups["shared"] -= n
    return groups, basis


def build(root, snapshot, kpi, db_path):
    sr, k, osm, access = [read(p) for p in (snapshot, kpi, root/"data/mgctm/osm/directed.geojson",
                                                 root/"dashboard/static/sr436-access.json")]
    if abs(sr["start"]-k["start"]) > .001 or abs(sr["end"]-k["end"]) > .001 or abs(k["end"]-k["start"]-3600)>.001:
        raise ValueError("Trajectory and KPI inputs must cover the same complete hour")
    sites = sorted(k["sites"],key=lambda s:s["station"])
    catalogs = {s["id"]:s for s in sr["sites"]}
    if len(sites)!=7 or set(catalogs)!=set(access["sites"]) or [s["id"] for s in sites]!=access["sites"]:
        raise ValueError("Seven ordered Florida sites required")
    features=osm["features"]
    ways={f["properties"]["osmid"]:f["properties"] for f in features if isinstance(f["properties"]["osmid"],int)}
    data=dict(start=k["start"],end=k["end"],sites=[],access=access["mouths"],timezone="America/New_York",
              reference={d:x["hour"]["v"] for d,x in k["modes"]["inclusive"].items()})
    turns={t["approach"]:t for t in k["modes"]["inclusive"]["corridor"]["hour"]["audit"]["turns"]}
    with sqlite3.connect(db_path.resolve().as_uri()+"?mode=ro",uri=True) as db:
        db.execute("BEGIN")
        for index, site in enumerate(sites):
            sid=site["id"]; observed=catalogs[sid]; origin=site["origin"]
            sessions={str(t["source_key"][0]) for t in observed["tracks"] if t.get("source_key")}
            if not sessions: raise ValueError(f"{sid}: no trajectory session")
            rows=db.execute("SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received",
                            (sid,k["start"]-10,k["end"]+10)).fetchall()
            rows=[row for row in rows if row[1] in sessions]
            epochs=[key for key,_ in groupby(rows,key=lambda row:row[1])]
            if len(epochs)!=len(set(epochs)) or set(epochs)!=sessions:
                raise ValueError(f"{sid}: interleaved sessions or missing phase polls")
            streams=phase_clock(rows,k["start"],3600)
            clock, replay=template(streams,int(site["directions"]["westbound"].get("phase",2)))
            movement={r["movement"]:r["observed_tracks"] for r in observed["movement_summary"]["movements"]}
            out=dict(id=sid,name=site["name"].split(" &")[0],station=site["station"],origin=origin,
                     template=clock,replay=replay,polls=len(rows),sessions=len(sessions),approaches={})
            for arm,dests in DESTINATIONS.items():
                direct=DIRECTIONS.get(arm)
                attr=site["directions"].get(direct, {})
                way=ways.get(attr.get("way"),{}) if direct else side_way(features,origin,arm)
                groups,basis=lane_groups(way,attr if direct else None)
                if direct:
                    obs=k["spatial"]["inclusive"]["sites"][sid][direct]
                    rates=[b["entries"]/300 if b["used"]["volume"] else None for b in obs["bins"]]
                    t=turns[f"{sid}|{direct}"]
                    counts=[t["straight"],t["left"],t["right"]]
                    ref=obs["hour"]["v"]
                else:
                    counts=[movement.get(arm+dest,0) for dest in dests]
                    rates=[sum(counts)/3600]*12 if sum(counts) else [None]*12
                    ref=None
                p=int(attr.get("phase",THROUGH[arm]))
                other=LEFT[arm]
                left_phase=other if "G" in streams[other] else p
                up=index-1 if arm=="W" else index+1
                length=abs(site["station"]-sites[up]["station"]) if direct and 0<=up<len(sites) else 60
                out["approaches"][arm]=dict(destinations=dests,turnCounts=counts,rate=rates,
                    groups=groups,laneBasis=basis,way=way.get("osmid"),street=way.get("name"),length=length,
                    speed=attr.get("mph",25)*.44704,phases=[p,left_phase,p],assumed=not bool(attr.get("phase")) or len(sessions)>1,
                    coverage=round(1-streams[p].count("?")/3600,4),reference=ref)
            data["sites"].append(out)
    return data


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root",type=Path,default=ROOT)
    parser.add_argument("--snapshot",type=Path,default=FROZEN/"snapshot.json")
    parser.add_argument("--kpis",type=Path,default=Path("dashboard/static/florida-kpi-replay-hour.json"))
    parser.add_argument("--database",type=Path,default=FROZEN/"raw.sqlite3")
    parser.add_argument("--output",type=Path,default=Path("dashboard/static/florida-simulation-hour.local.json"))
    args=parser.parse_args()
    product=build(args.root,args.root/args.snapshot,args.root/args.kpis,args.root/args.database)
    target=args.root/args.output
    with tempfile.NamedTemporaryFile(mode="w",dir=target.parent,delete=False) as tmp:
        json.dump(product,tmp,separators=(",",":"),allow_nan=False)
    Path(tmp.name).replace(target)


if __name__=="__main__":
    main()
