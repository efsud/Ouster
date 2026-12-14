"""Training-only aperture diagnostic. Never supplies demand or relabels the frozen study."""
import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import sqlite3
from statistics import median
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard.server import sites
from deepctm.road_axes import corridor_segments
from deepctm.florida_rolling import build

FOLDER = ROOT/'data/frozen/florida/20261124T194525Z'
CARS = {'1','2','3','4','5','6','7','8','9','15'}


def audit(snapshot, sid, inventory, width):
    axes = None
    if width == 'road':
        base = next(s for s in snapshot['sites'] if s['id']==sid)
        origin = snapshot['transform_manifest']['sites'][sid]['origin']
        ways = []
        for f in json.loads((ROOT/'data/mgctm/osm/directed.geojson').read_bytes())['features']:
            line = f['geometry']['coordinates']
            if f['properties'].get('ref')=='SR 436' and line[-1][0]<line[0][0]:
                ways.append(dict(tags={'name':'WB'}, geometry=[dict(lon=x,lat=y) for x,y in line]))
        bearing = base['projection_bearing_deg']
        segs = corridor_segments(origin, ways, 'WB', bearing, radius=180)
        assert any(min(a[0],b[0])<=70<=max(a[0],b[0]) for a,b in segs)
        axes = {'version':'wb-training-probe','sites':{sid:{'bearing_deg':bearing,'segments_xy':segs}}}
    crossings = defaultdict(dict)
    def collect(site, key, points):
        for a,b in zip(points,points[1:]):
            t,x,y = a[:3]
            u,xx,yy = b[:3]
            if not 0 < u-t <= 3:
                continue
            for sign in (-1,1):
                if sign*x < -70 <= sign*xx:
                    w = (-70-sign*x)/(sign*(xx-x))
                    fragment = (tuple(key),points[0][0],points[-1][0])
                    crossings[sign].setdefault(fragment,(t+w*(u-t),y+w*(yy-y)))
    with closing(sqlite3.connect((FOLDER/'raw.sqlite3').as_uri()+'?mode=ro', uri=True)) as db:
        db.execute('BEGIN')
        run = build(db, inventory, snapshot['end'], track_observer=collect,
                    time_basis=snapshot['time_basis'], processing_interval_s=snapshot['processing_interval_s'],
                    moderate_timing_sites=snapshot['moderate_timing_sites'],
                    clock_reorder_s=snapshot.get('clock_reorder_limit_s',0.),
                    merge_vehicle_classes=snapshot.get('merge_vehicle_classes',False),
                    retain_stationary_context=snapshot.get('stationary_context_enabled',False),
                    only_sites={sid}, road_axes=axes, across_limit_m=width if not axes else 18, observations_only=True)
    assert run['transform_manifest']==snapshot['transform_manifest']
    site = run['sites'][0]
    out = dict(name=site['name'],raw=site['raw_frames'],processed=site['frames'],stripHalfWidth=12 if axes else width,roadAligned=bool(axes))
    for direction,sign,movement in [('westbound',-1,'EW'),('eastbound',1,'WE')]:
        if axes and sign==1:
            continue
        hits = {}
        for tr in site['tracks']:
            if tr['direction']!=direction or tr['class_type'] not in CARS or tr.get('stationary_context'):
                continue
            key = tuple(tr['source_key'])
            cross = crossings[sign].get((key,tr['receipt_start'],tr['receipt_end']))
            if not cross or not snapshot['start']<=cross[0]<snapshot['end']:
                continue
            if key[:2] not in hits or cross[0]<hits[key[:2]][0]:
                hits[key[:2]]=(*cross,tr['movement'].get('movement'))
        through = [y for t,y,m in hits.values() if m==movement]
        out[direction]=dict(total=len(hits),through=len(through),within18=sum(abs(y)<=18 for y in through),
            medianLateral=median(through) if through else None,
            allBins=[sum(int((t-snapshot['start'])/300)==j for t,y,m in hits.values()) for j in range(12)],
            bins=[sum(int((t-snapshot['start'])/300)==j and m==movement for t,y,m in hits.values()) for j in range(12)])
    return out


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--site',default='OBC-AG-SA-C257206')
    args=parser.parse_args()
    snapshot=json.loads((FOLDER/'snapshot.json').read_bytes())
    inventory=[s for s in sites() if s['region']=='Florida']
    assert args.site in {s['id'] for s in snapshot['sites']}
    a,b,c=[audit(snapshot,args.site,inventory,w) for w in (18,60,'road')]
    assert (a['raw'],a['processed'])==(b['raw'],b['processed'])==(c['raw'],c['processed'])
    print(json.dumps({'window':snapshot['start'],'original':a,'wideDiagnosticOnly':b,'roadDiagnosticOnly':c},indent=2))
