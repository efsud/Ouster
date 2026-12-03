"""Publish compact, estimate-inclusive Florida KPIs from matching live-hour products."""
import argparse
import fcntl
import json
import math
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
WINDOW = ROOT / 'data/florida-rolling/snapshot.json'
LAYERS = ROOT / 'data/reconstruction/word-v1-collection/layers.json'
OUTPUT = ROOT / 'dashboard/static/florida-kpi-hour.json'


def read(path):
    return json.loads(path.read_bytes())


def road_attributes():
    """Nearest same-direction SR 436 carriageway at each approach, from the project OSM cache."""
    sites = read(ROOT / 'config/sr436.json')['sites']
    files = sorted((ROOT / 'data/mgctm/osm/osm-cache').glob('*.json'))
    elements = [item for f in files for item in read(f).get('elements', [])]
    nodes = {p['id']: p for p in elements if p['type'] == 'node'}
    roads = [w for w in elements if w['type'] == 'way' and w.get('tags', {}).get('ref') == 'SR 436'
             and w['tags'].get('oneway') == 'yes']
    out = {}
    for i, site in enumerate(sites):
        o = site['sdk_origin']
        scale = 111320 * math.cos(math.radians(o['lat']))
        left, right = sites[max(0, i-1)]['sdk_origin'], sites[min(len(sites)-1, i+1)]['sdk_origin']
        bearing = math.atan2(111320*(right['lat']-left['lat']), scale*(right['lon']-left['lon']))
        for direction, sign in [('eastbound', 1), ('westbound', -1)]:
            tx, ty = -35*sign*math.cos(bearing), -35*sign*math.sin(bearing)
            best = (float('inf'), None)
            for road in roads:
                for a, b in zip(road['nodes'], road['nodes'][1:]):
                    if a not in nodes or b not in nodes:
                        continue
                    a, b = nodes[a], nodes[b]
                    x, y = (a['lon']-o['lon'])*scale, (a['lat']-o['lat'])*111320
                    dx, dy = (b['lon']-a['lon'])*scale, (b['lat']-a['lat'])*111320
                    length = math.hypot(dx, dy)
                    if not length or sign*(dx*math.cos(bearing)+dy*math.sin(bearing))/length < .8:
                        continue
                    u = max(0, min(1, ((tx-x)*dx+(ty-y)*dy)/length**2))
                    dist = math.hypot(tx-x-u*dx, ty-y-u*dy)
                    if dist < best[0]:
                        best = (dist, road)
            dist, road = best
            tags = road['tags'] if road and dist <= 30 else {}
            speed = tags.get('maxspeed', '').split()
            mph = float(speed[0]) if len(speed)==2 and speed[0].isdigit() and speed[1]=='mph' else None
            total=int(tags['lanes']) if tags.get('lanes','').isdigit() else None
            turns=tags.get('turn:lanes','').split('|')
            tagged=bool(tags.get('turn:lanes')) and len(turns)==total
            lanes=sum(v in ('','none') or 'through' in v.split(';') for v in turns) if tagged else total
            out[site['id']+'|'+direction] = dict(way=road['id'] if tags else None,mph=mph,lanes=lanes,
                directionalLanes=total,laneBasis='turn-only lanes excluded' if tagged else 'directional lane count')
    return out


def phase_context(start, end, attrs, hour_sites):
    try:
        learned = read(ROOT / 'data/signal-estimates.json').get('sites', {})
    except (OSError,ValueError):
        learned = {}
    sites = {s['id']:s for s in read(ROOT/'config/sites.json')['sites']}
    db = sqlite3.connect('file:'+str(ROOT/'data/florida-rolling/buffer.sqlite3')+'?mode=ro',uri=True)
    try:
        coverage={}
        for key, attr in attrs.items():
            sid, direction = key.split('|')
            if sid not in coverage:
                seconds=db.execute('SELECT DISTINCT CAST(received-? AS INTEGER) FROM frames WHERE site=? AND received>=? AND received<?',
                                   (start,sid,start,end))
                data=['0']*int(round(end-start))
                for (second,) in seconds:
                    if 0<=second<len(data):
                        data[second]='1'
                coverage[sid]=''.join(data)
            attr['covered']=coverage[sid]
            info = learned.get(sid, {})
            mapping = info.get('directions', {}).get('E' if direction=='eastbound' else 'W', {})
            phases = mapping.get('phase_numbers', [])
            sensor = sites[sid]
            geom = [sensor.get('preview_rotation_deg'), sensor.get('preview_mirror_y', False)]
            current = (str(phases[0]) if mapping.get('accepted') and len(phases)==1 and info.get('geometry_key')==geom
                       and abs(info.get('updated_at',0)-end)<=1800 else None)
            source = hour_sites.get(sid,{})
            movement = next((m for m in source.get('movement_summary',{}).get('movements',[])
                             if m.get('movement')==('WE' if direction=='eastbound' else 'EW')), {})
            local = movement.get('phase_numbers',[]) if movement.get('phase_mapping')=='estimated' else []
            sessions = {t['source_key'][0] for t in source.get('tracks',[]) if t.get('source_key')}
            hourly = str(local[0]) if len(local)==1 and len(sessions)==1 else None
            if hourly and current and hourly!=current:
                continue
            phase = hourly or current
            session_id = next(iter(sessions)) if hourly else info.get('session')
            if not phase or session_id not in sessions:
                continue
            states = ['?']*int(round(end-start))
            rows = db.execute('SELECT received,session,payload FROM phase_samples WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                              (sid,start-12,end+12))
            prior = None
            for stamp, session, payload in rows:
                raw = json.loads(payload)
                value = raw.get('phases',{}).get(phase,{})
                age = value.get('received_at')
                status = value.get('status') if raw.get('initialized') and isinstance(age,(int,float)) and 0<=stamp-age<=180 else None
                color = {'GREEN':'G','RED':'R','YELLOW':'Y'}.get(status,'?')
                if prior and session==prior[1]==session_id and 0<stamp-prior[0]<=10:
                    for sec in range(max(0,math.ceil(prior[0]-start)),min(len(states),math.ceil(stamp-start))):
                        # Only bridge a changed state if its receipt time locates the change inside the poll interval.
                        if color==prior[2]:
                            states[sec]=color
                        elif isinstance(age,(int,float)) and prior[0]<age<=stamp:
                            states[sec]=prior[2] if start+sec<age else color
                prior=stamp,session,color
            attr.update(phase=phase,states=''.join(states))
    finally:
        db.close()


def publish(window=WINDOW,layers=LAYERS):
    if not window.exists() or not layers.exists():
        return
    # Node reads the large assets once and rejects an asynchronous snapshot/layer swap.
    header=read(layers)
    start,end=header['start'],header['end']
    token=[end,header['generated_at']]
    del header
    if end+1800 < time.time():
        return
    if OUTPUT.exists():
        old=read(OUTPUT)
        if old.get('token')==token or old.get('end',0)>end:
            return
    attrs=road_attributes()
    try:
        snap=read(window)
        if snap.get('end')!=end:
            return
        phase_context(start,end,attrs,{s['id']:s for s in snap['sites']})
        del snap
    except (OSError,sqlite3.Error,ValueError):
        for attr in attrs.values():
            attr.pop('states',None)
    context=json.dumps(dict(token=token,attrs=attrs))
    node=shutil.which('node')
    if not node:
        raise SystemExit('Node is required for the existing dashboard trajectory matcher.')
    process=subprocess.run([node,str(ROOT/'scripts/florida_hour_kpis.cjs'),str(window),str(layers)],
                           input=context,text=True,capture_output=True,check=True)
    product=json.loads(process.stdout)
    if not product or product['token']!=token:
        return
    with (WINDOW.parent/'kpi-publication.lock').open('a') as guard:
        fcntl.flock(guard,fcntl.LOCK_EX)
        if OUTPUT.exists() and read(OUTPUT).get('end',0)>end:
            return
        with tempfile.NamedTemporaryFile('w',dir=OUTPUT.parent,delete=False) as f:
            json.dump(product,f,separators=(',',':'),allow_nan=False)
            temp=f.name
        os.replace(temp,OUTPUT)


def current_hour():
    # Use the same snapshot and reconstruction functions as the two existing producers.
    from deepctm.florida_rolling import build_current_hour
    from deepctm.reconstruction_layers import configured_layers
    from dashboard.server import sites
    end=math.floor(time.time()/60)*60
    folder=LAYERS.parent
    report=read(Path(read(folder/'status.json')['report']))
    with tempfile.TemporaryDirectory(prefix='sr436-kpi-') as temp:
        window=Path(temp)/'hour.json'
        layers=Path(temp)/'layers.json'
        snap=build_current_hour(WINDOW.parent,[s for s in sites() if s['region']=='Florida'],'Florida',end)
        result=configured_layers(snap,report,'florida',folder)
        window.write_text(json.dumps(snap,allow_nan=False,separators=(',',':')))
        layers.write_text(json.dumps(result,allow_nan=False,separators=(',',':')))
        del snap,result
        publish(window,layers)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    group=parser.add_mutually_exclusive_group()
    group.add_argument('--watch',action='store_true')
    group.add_argument('--current',action='store_true',help='Compute a fresh 60-minute window ending at the last complete minute')
    args=parser.parse_args()
    sys.path.insert(0,str(ROOT))
    folder=ROOT/'data/florida-rolling'
    folder.mkdir(parents=True,exist_ok=True)
    lock_name='kpi-watcher.lock' if args.watch else 'kpi-publisher.lock'
    with (folder/lock_name).open('a') as lock:
        try:
            fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:
            return
        if args.current:
            current_hour()
            return
        last=None
        while True:
            if args.watch and not (WINDOW.exists() and LAYERS.exists()):
                time.sleep(15)
                continue
            try:
                signature=tuple(f.stat().st_mtime_ns for f in (WINDOW,LAYERS))
                if signature!=last:
                    publish()
                    last=signature
            except (OSError,ValueError,subprocess.CalledProcessError) as exc:
                if not args.watch:
                    raise
                print('KPI publication pending:',type(exc).__name__,flush=True)
            if not args.watch:
                break
            time.sleep(15)


if __name__=='__main__':
    main()
