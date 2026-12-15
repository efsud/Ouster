"""Extract SR-436 motor-vehicle access mouths from a public OSM bbox XML download."""
import argparse
import hashlib
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

BBOX = "-81.3852,28.6607,-81.3702,28.6650"
SOURCE = "https://api.openstreetmap.org/api/0.6/map?bbox=" + BBOX
# Junction centre nodes on the two carriageways, in west-to-east order.
SIGNALS = [
    ("C257222", [616472665, 616472117]), ("C257223", [616472954, 616472107]),
    ("C251068", [616472244, 616472099]), ("C257236", [616472884, 616472092]),
    ("C257227", [616472151, 616472087]),
    ("C257225", [4015742837, 4015742838, 616472085, 4015742840]),
    ("C257206", [616472477, 616472082]),
]
DRIVABLE = {"motorway", "trunk", "primary", "secondary", "tertiary", "unclassified",
            "residential", "living_street", "service", "road", "track"}
DRIVABLE |= {h + "_link" for h in ("motorway", "trunk", "primary", "secondary", "tertiary")}


def extract(path):
    raw = path.read_bytes()
    root = ET.fromstring(raw)
    nodes = {int(n.get("id")): [float(n.get("lat")), float(n.get("lon"))] for n in root.findall("node")}
    ways = {}
    adjacency = {}
    for way in root.findall("way"):
        tags = {t.get("k"): t.get("v") for t in way.findall("tag")}
        if tags.get("highway") not in DRIVABLE or tags.get("area") == "yes":
            continue
        wid = int(way.get("id"))
        refs = [int(n.get("ref")) for n in way.findall("nd")]
        ways[wid] = (refs, tags)
        for node in refs:
            adjacency.setdefault(node, set()).add(wid)
    streets = {w for w, (_, t) in ways.items() if t.get("ref") == "SR 436" and t["highway"] == "primary"}
    restrictions = {}
    for rel in root.findall("relation"):
        members = {m.get("role"): m for m in rel.findall("member")}
        tags = {t.get("k"): t.get("v") for t in rel.findall("tag")}
        code = tags.get("restriction", "")
        if not code or members.get("via") is None or members["via"].get("type") != "node":
            continue
        if all(k in members for k in ("from", "to")):
            f, v, t = [int(members[k].get("ref")) for k in ("from", "via", "to")]
            restrictions.setdefault((f, v), []).append((code, t))

    def permitted(source, via, dest):
        return all((target == dest if tag.startswith("only_") else target != dest)
                   for tag, target in restrictions.get((source, via), []))

    locations = [sorted(nodes[n][1] for n in ns) for _, ns in SIGNALS]
    mouths = {}
    for main in streets:
        refs, tags = ways[main]
        assert tags.get("oneway") == "yes"
        east = nodes[refs[-1]][1] > nodes[refs[0]][1]
        for i, n in enumerate(refs):
            lat, lon = nodes[n]
            k = next((k for k in range(6) if locations[k][-1] < lon < locations[k+1][0]), None)
            if k is None:
                continue
            for wid in adjacency[n] - streets:
                arm, tags = ways[wid]
                mode = next((tags[t] for t in ("motorcar", "motor_vehicle", "vehicle", "access") if t in tags), None)
                if mode == "no":
                    continue
                j = arm.index(n)
                for step in (-1, 1):
                    if not 0 <= j+step < len(arm):
                        continue
                    key = (k, n, wid, step, east)
                    if key not in mouths:
                        # Use the first outward ~8 m to describe the access tangent.
                        b = j + step
                        while 0 <= b+step < len(arm) and math.hypot((nodes[arm[b]][0]-lat)*111320,
                                  (nodes[arm[b]][1]-lon)*97600) < 8:
                            b += step
                        mouths[key] = dict(pair=k, node=n, way=wid, direction="eastbound" if east else "westbound",
                                           position=nodes[n], toward=nodes[arm[b]], inflow=False, outflow=False,
                                           kind=tags.get("service", tags["highway"]), access=mode)
                    row = mouths[key]
                    oneway = tags.get("oneway", "no")
                    forward = step == 1
                    out = forward if oneway in ("yes","1","true") else not forward if oneway == "-1" else True
                    into = not forward if oneway in ("yes","1","true") else forward if oneway == "-1" else True
                    row["outflow"] |= i > 0 and out and permitted(main, n, wid)
                    row["inflow"] |= i+1 < len(refs) and into and permitted(wid, n, main)
    return dict(source=SOURCE, attribution="© OpenStreetMap contributors, ODbL 1.0",
                license="https://www.openstreetmap.org/copyright", xml_sha256=hashlib.sha256(raw).hexdigest(),
                sites=["OBC-AG-SA-"+s for s, _ in SIGNALS],
                mouths=[r for _, r in sorted(mouths.items()) if r["inflow"] or r["outflow"]])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("osm", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(json.dumps(extract(args.osm), indent=2) + "\n")
