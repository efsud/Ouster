"""Read raw Florida frames once per site and project isolated direction masks.

No model fitting. Outputs are aggregate gate evidence only, never the source points.
"""
import argparse
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from contextlib import closing
from functools import lru_cache
import fcntl
import json
import math
import os
from pathlib import Path
import sqlite3
from statistics import median
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from dashboard.server import sites
from deepctm.florida_rolling import build, read_frame_window
from deepctm.road_axes import corridor_segments, road_contains

SOURCES = {'nov': ROOT/'data/frozen/florida/20261124T194525Z',
           'dec': ROOT/'data/reconstruction/flank-reference/20261210T203920Z'}
DEST = ROOT/'data/mgctm/gates-20261214'
VEHICLES = {'1','2','3','4','5','6','7','8','9','15'}
ARMS = {'eastbound': (1,'WE'), 'westbound': (-1,'EW')}


def roads(original, origin, sign):
    ways = []
    for f in json.loads((ROOT/'data/mgctm/osm/directed.geojson').read_bytes())['features']:
        line = f['geometry']['coordinates']
        if f['properties'].get('ref')=='SR 436' and sign*(line[-1][0]-line[0][0])>0:
            ways.append(dict(tags={'name':'main'}, geometry=[dict(lon=x,lat=y) for x,y in line]))
    segments = corridor_segments(origin, ways, 'main', original['projection_bearing_deg'], radius=180)
    gate = {}
    for dist in range(10,71):
        x = -sign*dist
        ys = {round(y+(x-a)*(v-y)/(b-a),4) for (a,y),(b,v) in segments if a!=b and min(a,b)<=x<=max(a,b)}
        if len(ys)!=1:
            raise ValueError(f'No unique mapped road at {original["name"]}, {x} m')
        if dist in (10,30,50,70):
            gate[dist] = ys.pop()
    return segments,gate


def crossing(points, sign, distance):
    for a,b in zip(points,points[1:]):
        if sign*a[1] < -distance <= sign*b[1] and 0 < b[0]-a[0] <= 3:
            f = (-sign*distance-a[1])/(b[1]-a[1])
            return (a[0]+f*(b[0]-a[0]), a[2]+f*(b[2]-a[2]), b[0]-a[0])


def classify(site, samples, direction, start, segments):
    sign,through = ARMS[direction]
    hits = {70:{},10:{}}
    for tr in site['tracks']:
        if tr['direction']!=direction or tr['class_type'] not in VEHICLES or tr.get('stationary_context'):
            continue
        key = tuple(tr['source_key'])
        marks = samples.get((key,tr['receipt_start'],tr['receipt_end']),{})
        for dist in hits:
            c = marks.get((sign,dist))
            if c and start<=c[0]<start+3600:
                old = hits[dist].get(key[:2])
                if old is None or c[0]<old[0]:
                    hits[dist][key[:2]] = (*c,tr['movement'].get('movement'))
    def stats(dist):
        data = list(hits[dist].values())
        thru = [h for h in data if h[3]==through]
        on = lambda y: road_contains(-sign*dist,y,segments)
        return dict(total=len(data),through=len(thru),unknown=sum(not h[3] for h in data),
                    outside=sum(abs(h[1])>18 for h in thru),onRoad=sum(on(h[1]) for h in thru),
                    clippedOnRoad=sum(abs(h[1])>18 and on(h[1]) for h in thru),
                    median=median(h[1] for h in thru) if thru else None,
                    histogram=[sum(y<=h[1]<y+2 for h in thru) for y in range(-60,60,2)],
                    bins=[sum(int((h[0]-start)/300)==j for h in data) for j in range(12)],
                    clippedBins=[sum(int((h[0]-start)/300)==j and abs(h[1])>18 and on(h[1]) for h in thru) for j in range(12)])
    return {dist:stats(dist) for dist in hits},set(hits[70])


def reduce_site(site,direction):
    # Use exactly the original, rounded KPI event logic for scores. Temporary
    # track files stay private and the raw crossing probe uses unrounded points.
    tracks=[{k:tr[k] for k in ['direction','class_type','points','source_key']}
            for tr in site['tracks'] if tr['direction']==direction and not tr.get('stationary_context')]
    payload=dict(id=site['id'],station_m=site['station_m'],coverage=site['coverage'],tracks=tracks)
    js="""const {measure}=require('./scripts/palm_gate_measurements.cjs');
const data=JSON.parse(require('node:fs').readFileSync(process.argv[1]));
console.log(JSON.stringify(measure(data,process.argv[2],70,40*.44704)));"""
    with TemporaryDirectory(prefix='gate-scan-') as tmp:
        f=Path(tmp)/'tracks.json'
        f.write_text(json.dumps(payload,separators=(',',':')))
        return json.loads(subprocess.check_output(['node','-e',js,str(f),direction], cwd=ROOT))


def extract(name, index, full=False):
    folder=SOURCES[name]
    inventory=sorted([s for s in sites() if s['region']=='Florida'],key=lambda s:s['reference_location']['lng'])
    sid=inventory[index]['id']
    output=DEST/(name+'-'+str(index)+('-full' if full else '')+'.json')
    if output.exists():
        return output.name+' retained'
    snapshot=json.loads((folder/'snapshot.json').read_bytes())
    original=next(s for s in snapshot.pop('sites') if s['id']==sid)
    origin=snapshot['transform_manifest']['sites'][sid]['origin']
    bearing=original['projection_bearing_deg']
    basis={d:roads(original,origin,sign) for d,(sign,_) in ARMS.items()}
    result=dict(id=sid,name=original['name'],start=snapshot['start'],bearing=bearing,
                interval=0 if full else snapshot['processing_interval_s'],directions={})
    identities={d:{} for d in ARMS}
    for d in ARMS:
        result['directions'][d]=dict(centers=basis[d][1])
    with closing(sqlite3.connect((folder/'raw.sqlite3').as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('BEGIN')
        @lru_cache(maxsize=1)
        def read(conn,site,start,end,*args):
            assert conn is db and site==sid
            return read_frame_window(conn,site,start,min(end,original['last_receipt']),*args)
        for mask in ['wide','legacy','westbound','eastbound']:
            if full and mask!='wide':
                continue
            samples={}
            def observe(site,key,points):
                if key[2] not in VEHICLES:
                    return
                sign=1 if points[-1][1]>points[0][1] else -1
                samples[tuple(key),points[0][0],points[-1][0]]={(sign,g):crossing(points,sign,g) for g in (70,10)}
            axes=None if mask not in ARMS else {'version':'gate-audit','sites':{
                sid:{'bearing_deg':bearing,'segments_xy':basis[mask][0]}}}
            raw=build(db,inventory,snapshot['end'],track_observer=observe,only_sites={sid},
                      road_axes=axes,across_limit_m=60 if mask=='wide' else 18,
                      processing_interval_s=result['interval'],observations_only=True,frame_reader=read,
                      time_basis=snapshot['time_basis'],moderate_timing_sites=snapshot['moderate_timing_sites'],
                      retain_stationary_context=snapshot.get('stationary_context_enabled',False),
                      merge_vehicle_classes=snapshot.get('merge_vehicle_classes',False),
                      clock_reorder_s=snapshot.get('clock_reorder_limit_s',0.))
            assert raw['transform_manifest']==snapshot['transform_manifest']
            site=raw['sites'][0]
            assert site['id']==sid and site['raw_frames']==original['raw_frames']
            assert math.isclose(site['projection_bearing_deg'],bearing,abs_tol=1e-9)
            if not full:
                assert site['frames']==original['frames']
            result.update(raw=site['raw_frames'],processed=site['frames'],gaps=len(site['receipt_gaps']))
            for d in ARMS:
                if axes and mask!=d:
                    continue
                profile='road' if axes else mask
                stats,ids=classify(site,samples,d,snapshot['start'],basis[d][0])
                identities[d][profile]=ids
                rec=result['directions'][d]
                rec[profile]=dict(entry=stats[70],stop=stats[10])
                if mask!='wide':
                    rec[profile]['rows']=reduce_site(site,d)
                    if mask=='legacy':
                        assert rec[profile]['rows']==reduce_site(original,d), (name,sid,d,'raw and published KPI extraction differ')
            del site,raw
        read.cache_clear()
    if not full:
        for d,sets in identities.items():
            result['directions'][d].update(added=len(sets['road']-sets['legacy']),lost=len(sets['legacy']-sets['road']))
    with output.with_suffix('.part').open('w') as f:
        json.dump(result,f,allow_nan=False,separators=(',',':'))
    output.with_suffix('.part').replace(output)
    return output.name+' '+result['name']+' '+str([result['directions'][d]['wide']['entry']['clippedOnRoad'] for d in ARMS])


def task(args):
    return extract(*args)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--full',action='store_true',help='Independent wide-strip raw check at full frame rate')
    p.add_argument('--dates',nargs='+',choices=SOURCES,default=list(SOURCES))
    p.add_argument('--indices',nargs='+',type=int,choices=range(7),default=[6,5,2,1,3,4,0])
    p.add_argument('--workers',type=int,choices=[1,2,3],default=2)
    args=p.parse_args()
    os.umask(0o077)
    DEST.mkdir(exist_ok=True)
    with (DEST/('full.lock' if args.full else 'sample.lock')).open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        jobs=[(name,i,args.full) for i in args.indices for name in args.dates]
        with ProcessPoolExecutor(max_workers=args.workers) as pool:
            futures=[pool.submit(task,j) for j in jobs]
            for j,f in zip(jobs,futures):
                print(j,f.result(),flush=True)
