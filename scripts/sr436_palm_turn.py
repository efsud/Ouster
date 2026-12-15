"""November Palm Springs to Plaza. Compare mapped paths with the existing
movement classifier, then separate the two simulated side releases.
No detector, controller, calibration or replay input is changed.
"""
import fcntl
import json
import math
import os
from pathlib import Path
import subprocess
import sys

if __package__:
    from . import sr436_plaza_coverage as coverage
else:
    import sr436_plaza_coverage as coverage
    sys.path.insert(0, str(coverage.cells.ROOT))
from dashboard import movements

cells = coverage.cells
check, close, digest = coverage.check, coverage.close, coverage.digest
ROOT, STATIC = cells.ROOT, cells.STATIC
MODEL = ROOT/'data/mgctm/validation-20261124-20261208T200100'
MAP = ROOT/'data/mgctm/osm/directed.geojson'
ACCESS = STATIC/'sr436-access.json'
ROADS = STATIC/'sr436-heatmap-roads.json'
OBS = MODEL/'nov24-ctm.json'
FROZEN = MODEL/'frozen-model.json'
OUT = cells.FOLDER/'nov-palm-turn.json'
WEB = STATIC/'florida-simulation-palm-turn.local.json'
SOURCES = [Path(__file__), coverage.OUT, coverage.gates.CYCLES, coverage.SIGNAL, cells.tags.WEST,
           MAP, ACCESS, ROADS, OBS, FROZEN, Path(movements.__file__), ROOT/'dashboard/movement_phases.py',
           ROOT/'deepctm/florida_rolling.py', ROOT/'scripts/prepare_florida_ctm_recording.cjs',
           STATIC/'florida-ctm-map.js']
SCALE = (111000., 97600.)  # latitude, longitude in the existing map display
RADIUS = 35.


def local_scale(lat):
    """WGS84 local radii of curvature, converted to metres per degree."""
    f = 1/298.257223563
    e2 = f*(2-f)
    phi = math.radians(lat)
    term = 1-e2*math.sin(phi)**2
    n = 6378137/math.sqrt(term)
    return math.radians(n*(1-e2)/term), math.radians(n*math.cos(phi))


def offset(origin, latlng, scale=SCALE):
    return (latlng[1]-origin[1])*scale[1], (latlng[0]-origin[0])*scale[0]


def closest(origin, line, scale=SCALE):
    """Unclipped physical coordinates, projected to finite segments."""
    xy = [offset(origin, p, scale) for p in line]
    best, length = None, 0.
    for i, ((x, y), (xx, yy)) in enumerate(zip(xy, xy[1:])):
        dx, dy = xx-x, yy-y
        d = math.hypot(dx, dy)
        check(math.isfinite(d))
        if d == 0:
            continue
        f = min(1., max(0., -(x*dx+y*dy)/d**2))
        distance = math.hypot(x+f*dx, y+f*dy)
        if best is None or distance < best['distance']:
            point = [a+f*(b-a) for a, b in zip(line[i], line[i+1])]
            best = dict(distance=distance, point=point, along=length+f*d)
        length += d
    check(best is not None, 'Empty mapped path')
    return dict(**best, length=length)


def chain(features, way, extend):
    """Require a single directed chain with no forks, gaps or cycles."""
    edges, ends = {}, set()
    for feature in features:
        p = feature['properties']
        if p['osmid'] != way:
            continue
        u, v = p['u'], p['v']
        check(p['oneway'] is True and not p['reversed'] and u not in edges and v not in ends)
        check(feature['geometry']['type'] == 'LineString')
        edges[u] = (v, feature)
        ends.add(v)
    start = set(edges)-ends
    check(len(start) == 1, 'Expected one connected way')
    first = node = start.pop()
    items = []
    while node in edges:
        node, item = edges.pop(node)
        items.append(item)
    check(not edges and items)
    before, after = [], []
    if extend:
        inbound = [f for f in features if f['properties']['v'] == first]
        outbound = [f for f in features if f['properties']['u'] == node]
        check(len(inbound) == len(outbound) == 1)
        before, after = inbound, outbound
    line, whole = [], []
    for feature in before+items+after:
        coords = [[lat, lng] for lng, lat in feature['geometry']['coordinates']]
        check(len(coords) >= 2 and all(28 < lat < 29 and -82 < lng < -81 for lat, lng in coords))
        check(not whole or whole[-1] == coords[0], 'Broken map geometry')
        whole.extend(coords[1:] if whole else coords)
        if feature['properties']['osmid'] == way:
            line.extend(coords[1:] if line else coords)
    return first, node, line, whole


def check_route(features, mouth, origin, code):
    first, last, line, path = chain(features, mouth['way'], True)
    inbound = code == 'NW'
    check((mouth['inflow'], mouth['outflow']) == (inbound, not inbound))
    check(mouth['node'] == (last if inbound else first))
    check(mouth['position'] == (line[-1] if inbound else line[0]))
    projection = closest(origin, line)
    close(projection['distance'], closest(origin, path)['distance'])
    physical = closest(origin, path, local_scale(origin[0]))
    # An idealized centerline sampled every metre or less. The only
    # purpose of these points is testing the unchanged classifier.
    samples = []
    xy = [offset(origin, p) for p in path]
    for (x, y), (xx, yy) in zip(xy, xy[1:]):
        steps = math.ceil(math.hypot(xx-x, yy-y))
        for j in range(steps):
            samples.append((len(samples)/10, x+(xx-x)*j/steps, y+(yy-y)*j/steps))
    samples.append((len(samples)/10, *xy[-1]))
    check(max(math.hypot(x, y) for _, x, y in samples) <= 180.)
    result = movements.classify(samples).get('movement')
    check(result == (None if inbound else code))
    check((projection['distance'] > RADIUS) == (physical['distance'] > RADIUS) == inbound)
    return dict(way=mouth['way'], node=mouth['node'], line=line, near=projection['point'],
                distance=projection['distance'], wgs84=physical['distance'], classified=result)


def geometry(west):
    features = json.loads(MAP.read_bytes())['features']
    inventory, roads = (json.loads(p.read_bytes()) for p in (ACCESS, ROADS))
    sites = west['geometry']
    check(inventory['sites'] == [s['id'] for s in sites] and len(sites) == 7)
    plaza, palm = sites[4:6]
    check([plaza['name'], palm['name']] == ['Plaza Entrance', 'Palm Springs Dr'])
    origin = [palm['origin'][k] for k in ('lat', 'lng')]
    segment = roads['links'][plaza['id']+'|'+palm['id']]['westbound']
    check(segment[0][1] < segment[-1][1])
    block = [m for m in inventory['mouths'] if m['pair'] == 4]
    wb = [m for m in block if m['direction'] == 'westbound']
    check(len(wb) == 2 and sum(m['inflow'] for m in wb) == sum(m['outflow'] for m in wb) == 1)
    into = next(m for m in wb if m['inflow'])
    out = next(m for m in wb if m['outflow'])
    opposite = next(m for m in block if m['way'] == 863914653)
    check(into['way'] == 863914649 and out['way'] == 549670326 and opposite['direction'] == 'eastbound')
    nw = check_route(features, into, origin, 'NW')
    ws = check_route(features, opposite, origin, 'WS')
    first, _, line, _ = chain(features, out['way'], False)
    check(first == out['node'] and line[0] == out['position'] and not out['inflow'])
    exit_only = dict(way=out['way'], node=first, line=line)
    for record, contact in ((nw, into), (exit_only, out)):
        point = closest(contact['position'], segment)
        check(point['distance'] < 1.)
        record['station'] = (palm['station']-plaza['station'])*point['along']/point['length']
    check(10 < exit_only['station'] < 70 < nw['station'] < palm['station']-plaza['station'])
    return dict(origin=origin, radius=RADIUS, nw=nw, ws=ws, exit=exit_only,
                attribution=inventory['attribution'], license=inventory['license'])


def contributions(blocks, p8, p4):
    """Attribute a positive block only if one source could release."""
    check(len(p4) == len(p8) == 5*len(blocks) and set(p4+p8) <= set('GYR?'))
    north, south = [], []
    for j, row in enumerate(blocks):
        s = row['fromSide']
        check(row['t'] == j*5 and math.isfinite(s) and s >= 0)
        active = ['G' in c[5*j:5*j+5] for c in (p8, p4)]
        check(not s or sum(active) == 1, 'Missing or ambiguous source for side release')
        north.append(s if active[0] else 0.)
        south.append(s if active[1] else 0.)
    close(math.fsum(north+south), math.fsum(t['fromSide'] for t in blocks))
    return north, south


def check_network():
    """Build edges only. Require the actual connected movement and no
    model sink in the link between Palm and the last Plaza cell.
    """
    js = """
const load=p=>JSON.parse(require('node:fs').readFileSync(p,'utf8'));
const [f,t]=process.argv.slice(1).map(load);
const input=require('./scripts/calibrate_florida_ctm.cjs').replayInputs(f.geometry,t);
const m=require('./dashboard/static/florida-simulation-engine.js').network(input,f.physics);
const ids=new Set(m.cells.filter(c=>c.approach==='4E').map(c=>c.id));
const sources=m.edges.filter(e=>ids.has(e.to)&&!ids.has(e.from))
  .map(e=>[m.cells[e.from]?.approach,e.from,e.m,e.to,e.phase,e.weight]);
const sinks=m.edges.filter(e=>ids.has(e.from)&&!ids.has(e.to)).map(e=>e.from);
process.stdout.write(JSON.stringify({sources,sinks}));
"""
    graph = json.loads(subprocess.check_output(['node', '-e', js, str(FROZEN), str(OBS)], cwd=ROOT))
    expected = {('5E', 167, 0, 125, 2), ('5N', 177, 2, 125, 8), ('5S', 181, 1, 125, 4)}
    check(set(tuple(e[:-1]) for e in graph['sources']) == expected and set(graph['sinks']) == {134})
    for route in expected:
        close(math.fsum(e[-1] for e in graph['sources'] if tuple(e[:-1]) == route), 1.)


def supply(west, packet):
    training, model, archive, phase = (json.loads(p.read_bytes()) for p in (OBS, FROZEN, coverage.gates.CYCLES, coverage.SIGNAL))
    check(training['start'] == model['trainStart'] == packet['start'] == archive['start'] == phase['start'])
    check(model['geometry'][5]['origin'] == west['geometry'][5]['origin'])
    moves, totals = {}, {}
    for arm, codes, phase_id in [('N', 'SEW', 8), ('S', 'NWE', 4), ('W', 'ENS', 6)]:
        a = model['geometry'][5]['approaches'][arm]
        counts = training['movementCounts']['5'+arm]
        check(a['turnCounts'] == counts == west['geometry'][5]['approaches'][arm]['turnCounts'])
        check(a['destinations'] == codes and len(counts) == 3 and a['phases'][0] == phase_id)
        if arm in ('N', 'S'):
            check(a['assumed'] and a['phases'][codes.index('W')] == phase_id)
            for r in training['network']['sites'][5]['approaches'][arm]['rate']:
                close(r*3600, sum(counts))
        totals[arm] = sum(counts)
        moves.update({arm+d: v for d, v in zip(codes, counts)})
    colors = phase['sites'][5]['replay']
    check(phase['sites'][5]['name'] == 'Palm Springs Dr')
    p8, p4 = [''.join(v[k-1]*n for n, v in colors) for k in (8, 4)]
    blocks = archive['five']
    north, south = contributions(blocks, p8, p4)
    check(len(blocks) == 720)
    joint = sum('G' in p4[t:t+5] and 'G' in p8[t:t+5] for t in range(0, 3600, 5))
    link = json.loads(coverage.gates.OUT.read_bytes())['packet']['upstream']['bins']
    rows = []
    for j, u in enumerate(link):
        sl = slice(j*60, j*60+60)
        n, s = math.fsum(north[sl]), math.fsum(south[sl])
        close(n+s, u['fromSide'])
        close(u['fromPalm'], math.fsum(v['fromPalm'] for v in blocks[sl]))
        ex = packet['stats'][str(j+1)]['example']
        example = None
        if ex:
            a, b = ex['allowedStart'], ex['allowedEnd']
            close(ex['side'], math.fsum(north[a//5:b//5-2])+math.fsum(south[a//5:b//5-2]))
            example = dict(start=a, end=b, observed=ex['observed'], supply=ex['ceiling'],
                           red8=p8[a:b].count('R'), red4=p4[a:b].count('R'),
                           green8=p8[a:b].count('G'), green4=p4[a:b].count('G'))
        rows.append(dict(north=n, south=s, through=u['fromPalm'], example=example))
    check(len(rows) == 12)
    return dict(movements=moves, totals=totals, bins=rows, overlappingBlocks=joint)


def build():
    initial = [digest(p) for p in SOURCES]
    timing = coverage.verify()['packet']
    west = json.loads(cells.tags.WEST.read_bytes())
    check_network()
    data = dict(version=1, start=timing['start'], geometry=geometry(west), flows=supply(west, timing))
    check(initial == [digest(p) for p in SOURCES])
    return dict(source=initial, packet=data)


def verify():
    result = build()
    check(result == json.loads(OUT.read_bytes()), 'Palm geometry study changed')
    check(result['packet'] == json.loads(WEB.read_bytes()), 'Stale Palm map data')
    return result['packet']


if __name__ == '__main__':
    os.umask(0o077)
    with (cells.FOLDER/'work.lock').open('a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        cells.gaps.save(OUT, result)
        cells.gaps.save(WEB, result['packet'])
        print('Checked', len(verify()['flows']['bins']), 'intervals', digest(OUT))
