"""Build the local map background from the project's Florida OSM extract."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def build(source, sites):
    nodes = {e['id']: [round(e['lat'], 6), round(e['lon'], 6)]
             for e in source['elements'] if e['type'] == 'node'}
    roads, arterial = [], []
    for way in source['elements']:
        tags = way.get('tags', {})
        if way['type'] != 'way' or not tags.get('highway'):
            continue
        pts = [nodes[n] for n in way['nodes'] if n in nodes]
        if len(pts) < 2:
            continue
        kind = tags['highway']
        group = 'arterial' if tags.get('ref') == 'SR 436' else 'main' if kind in ('motorway','primary','secondary','tertiary') else 'local'
        roads.append([group, pts])
        if group == 'arterial' and kind == 'primary' and tags.get('oneway') == 'yes':
            arterial.extend(zip(pts, pts[1:]))
    links = {}
    for left, right in zip(sites, sites[1:]):
        ends = [s['sdk_origin'] for s in (left,right)]
        lines = {key: [] for key in ('eastbound','westbound','corridor')}
        for i in range(21):
            x, y = [ends[0][k] + (ends[1][k]-ends[0][k])*i/20 for k in ('lon','lat')]
            for key, sign in [('eastbound',1),('westbound',-1)]:
                crossings = [a[0]+(b[0]-a[0])*(x-a[1])/(b[1]-a[1]) for a,b in arterial
                             if (b[1]-a[1])*sign>0 and min(a[1],b[1])<=x<=max(a[1],b[1])]
                lat = min(crossings,key=lambda lat: abs(lat-y)) if crossings else y
                lines[key].append([round(lat,6),round(x,6)])
            lines['corridor'].append([round((lines['eastbound'][-1][0]+lines['westbound'][-1][0])/2,6),round(x,6)])
        links[left['id']+'|'+right['id']] = lines
    return {'source':'OpenStreetMap contributors','license':'https://www.openstreetmap.org/copyright',
            'asOf':source['osm3s']['timestamp_osm_base'],
            'sites':[{'id':s['id'],'name':s['name'],'lat':s['sdk_origin']['lat'],'lng':s['sdk_origin']['lon']} for s in sites],
            'roads':roads,'links':links}


if __name__ == '__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('osm', type=Path)
    args=parser.parse_args()
    sites=json.loads((ROOT/'config/sr436.json').read_text())['sites']
    output=ROOT/'dashboard/static/sr436-heatmap-roads.json'
    output.write_text(json.dumps(build(json.loads(args.osm.read_text()),sites),separators=(',',':'))+'\n')
