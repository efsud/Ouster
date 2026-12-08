"""Publish compact, estimate-inclusive Florida KPIs from matching live-hour products."""
import argparse
import fcntl
import hashlib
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
FULL_HOUR = ROOT / 'dashboard/static/florida-kpi-full-hour.json'
SIGNAL_HOUR = ROOT / 'dashboard/static/florida-kpi-signal-hour.json'
REPLAY_HOUR = ROOT / 'dashboard/static/florida-kpi-replay-hour.json'
SCHEMA_VERSION = 6
METRICS = ('control', 'stopped', 'queue', 'aog', 'split', 'volume', 'discharge')


def read(path):
    return json.loads(path.read_bytes())


def usable_hour(product):
    if abs(product['end'] - product['start'] - 3600) > .01:
        return False
    expected_sites = {site['id'] for site in read(ROOT / 'config/sr436.json')['sites']}
    if {site['id'] for site in product['sites']} != expected_sites:
        return False
    for scope, directions in [('corridor', 2), ('eastbound', 1), ('westbound', 1)]:
        group = product['modes']['inclusive'][scope]
        expected = directions * len(expected_sites)
        if len(group['bins']) != 12 or any(
            period['expected'] != expected or period['used']['volume'] != expected
            for period in [group['hour'], *group['bins']]
        ):
            return False
    return True


def all_seven_supported(product):
    """Additional requirements for an already coverage-qualified full hour."""
    if product.get('coverageSource') == 'recorded_track_receipts':
        return False
    for scope in ('corridor', 'eastbound', 'westbound'):
        hour = product['modes']['inclusive'][scope]['hour']
        for metric in METRICS:
            value = hour['v'].get(metric)
            if type(value) not in (float, int) or not math.isfinite(value) or hour['used'].get(metric, 0) <= 0:
                return False
        if hour.get('pairedArrivals', 0) <= 0 or not all(
            isinstance(hour['v'].get(k), (int, float)) and math.isfinite(hour['v'][k])
            for k in ('upstreamAog', 'pairedStopAog')
        ):
            return False
        if any(hour.get(k, 0) <= 0 for k in ('controlN', 'stoppedN', 'arrivals', 'cycles', 'laneGreen')):
            return False
    return True


def replace_json(path, product):
    with tempfile.NamedTemporaryFile('w', dir=path.parent, delete=False) as f:
        temp = Path(f.name)
        try:
            json.dump(product, f, separators=(',', ':'), allow_nan=False)
            f.flush()
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def store_product(product, *, archive_only=False):
    # A delayed reconstruction can still supply the most recent usable hour
    # even when a newer, incomplete recording already occupies the live slot.
    with (WINDOW.parent / 'kpi-publication.lock').open('a') as guard:
        fcntl.flock(guard, fcntl.LOCK_EX)
        live = read(OUTPUT) if OUTPUT.exists() else None
        full = read(FULL_HOUR) if FULL_HOUR.exists() else None
        candidates = [p for p in (full, live, product) if p and usable_hour(p)]
        if candidates:
            def ordering(p):
                # At the same end time prefer the full frame/phase source over
                # a later replay that only preserved observed track receipts.
                return (p['end'], p.get('coverageSource') != 'recorded_track_receipts', p['token'][1], p.get('schemaVersion', 1))
            best = max(candidates, key=ordering)
            if not full or ordering(full) < ordering(best):
                replace_json(FULL_HOUR, best)
            supported = [p for p in candidates if all_seven_supported(p)]
            if supported:
                best = max(supported, key=ordering)
                signal = read(SIGNAL_HOUR) if SIGNAL_HOUR.exists() else None
                if not signal or not all_seven_supported(signal) or ordering(signal) < ordering(best):
                    replace_json(SIGNAL_HOUR, best)
        if not archive_only and (not live or (live['token'], live.get('schemaVersion', 1)) < (product['token'], product.get('schemaVersion', 1))):
            replace_json(OUTPUT, product)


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


def receipt_phase_sites(db_path, config, end, sites, *, window_seconds=3600):
    """Compare movements and signal polls on their common receipt clock."""
    from deepctm.florida_rolling import build
    sites = [site for site in sites if site['region'] == 'Florida']
    axes = read(config/'reconstruction/corridor-road-axes.json')
    interval = read(config/'reconstruction/frame-journal.json')['figure_processing_interval_s']
    db = sqlite3.connect(db_path.resolve().as_uri()+'?mode=ro', uri=True, timeout=20)
    try:
        db.execute('BEGIN')
        receipt = build(db, sites, end, window_seconds=window_seconds, time_basis='receipt', road_axes=axes, processing_interval_s=interval)
        return {site['id']: site for site in receipt['sites']}
    finally:
        db.close()


def phase_context(start, end, attrs, hour_sites, *, archived_db=None):
    try:
        learned = {} if archived_db else read(ROOT / 'data/signal-estimates.json').get('sites', {})
    except (OSError,ValueError):
        learned = {}
    from dashboard.server import sites as configured_sites
    sites = {} if archived_db else {s['id']:s for s in configured_sites()}
    source = archived_db or ROOT/'data/florida-rolling/buffer.sqlite3'
    db = sqlite3.connect(source.resolve().as_uri()+'?mode=ro',uri=True)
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
            sensor = sites.get(sid, {})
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
    if OUTPUT.exists():
        old=read(OUTPUT)
        if old.get('token')==token and old.get('schemaVersion',1)>=SCHEMA_VERSION:
            store_product(old, archive_only=True)
            return
        if old['token'] > token and SIGNAL_HOUR.exists():
            saved=read(SIGNAL_HOUR)
            if saved['token'] >= token and all_seven_supported(saved):
                return
    attrs=road_attributes()
    try:
        snap=read(window)
        if snap.get('end')!=end:
            return
        hour_sites = {s['id']:s for s in snap['sites']}
        if snap.get('time_basis', 'receipt') != 'receipt':
            # The display clock can correct packet bursts. Use raw receipts to
            # compare vehicle releases with polling times from the same hour.
            from dashboard.server import sites as configured_sites
            try:
                hour_sites = receipt_phase_sites(WINDOW.parent/'buffer.sqlite3', ROOT/'config', end, configured_sites())
            except (OSError, sqlite3.Error, ValueError):
                pass  # The normal live assignment still requires same-session evidence.
            except ModuleNotFoundError as exc:
                if exc.name != 'numpy':
                    raise
        phase_context(start, end, attrs, hour_sites)
        del snap, hour_sites
    except (OSError,sqlite3.Error,ValueError):
        for attr in attrs.values():
            attr.pop('states',None)
    product = calculate_product(window, layers, token, attrs)
    if product:
        store_product(product)


def calculate_product(window, layers, token, attrs, *, live_map=False):
    context=json.dumps(dict(token=token,attrs=attrs,liveMap=live_map))
    node=shutil.which('node')
    if not node:
        raise SystemExit('Node is required for the existing dashboard trajectory matcher.')
    process=subprocess.run([node,str(ROOT/'scripts/florida_hour_kpis.cjs'),str(window),str(layers)],
                           input=context,text=True,capture_output=True,check=True)
    product=json.loads(process.stdout)
    return product if product and product['token']==token else None


def restore_snapshot(window, layers):
    """Restore a retained trajectory hour with its matching reconstruction."""
    snapshot = read(window)
    header = read(layers)
    token = [snapshot['end'], header['generated_at']]
    if abs(snapshot['end'] - snapshot['start'] - 3600) > .01:
        raise ValueError('A 60-minute snapshot is required')
    attrs = road_attributes()
    for site in snapshot['sites']:
        covered = ['0'] * 3600
        for track in site['tracks']:
            if track.get('method'):
                continue
            for t in track.get('original_receipt_offsets_s', []):
                # Archive offsets are rounded to microseconds. Skip ambiguous
                # second boundaries instead of assigning coverage by rounding.
                if 0 <= t < 3600 and abs(t - round(t)) > .0000005:
                    covered[int(t)] = '1'
        for direction in ['eastbound', 'westbound']:
            attrs[site['id']+'|'+direction]['covered'] = ''.join(covered)
    del snapshot, header
    product = calculate_product(window, layers, token, attrs)
    if not product or not usable_hour(product):
        raise ValueError('This snapshot and reconstruction do not qualify as a usable full hour')
    product['coverageSource'] = 'recorded_track_receipts'
    store_product(product, archive_only=True)


def restore_frozen_hour(folder):
    """Recover signals and movement assignments from the same sealed recording."""
    manifest = read(folder/'manifest.json')
    start, end = manifest['start'], manifest['end']
    if manifest['region'] != 'Florida' or abs(end-start-3600) > .01:
        raise ValueError('Expected a frozen Florida 60-minute recording')
    inputs = ('raw.sqlite3', 'snapshot.json', 'reconstruction.json', 'source/config/sites.json',
              'source/config/reconstruction/corridor-road-axes.json', 'source/config/reconstruction/frame-journal.json')
    for name in inputs:
        with (folder/name).open('rb') as stream:
            if hashlib.file_digest(stream, 'sha256').hexdigest() != manifest['checksums'][name]:
                raise ValueError(f'Frozen recording checksum failed for {name}')
    db_path = folder/'raw.sqlite3'
    hour_sites = receipt_phase_sites(db_path, folder/'source/config', end, read(folder/inputs[3])['sites'])
    attrs = road_attributes()
    phase_context(start, end, attrs, hour_sites, archived_db=db_path)
    del hour_sites
    window, layers = folder/'snapshot.json', folder/'reconstruction.json'
    token = [end, read(layers)['generated_at']]
    product = calculate_product(window, layers, token, attrs)
    if not product or not usable_hour(product) or not all_seven_supported(product):
        raise ValueError('The sealed recording does not support all seven hourly KPIs in both directions')
    product['coverageSource'] = 'frozen_frames_and_phases'
    store_product(product, archive_only=True)
    replace_json(REPLAY_HOUR, product)


def current_hour(end=None):
    # Use the same snapshot and reconstruction functions as the two existing producers.
    from deepctm.florida_rolling import build_current_hour
    from deepctm.reconstruction_layers import configured_layers
    from dashboard.server import sites
    if end is None:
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
    group.add_argument('--restore-hour', nargs=2, type=Path, metavar=('SNAPSHOT','LAYERS'),
                       help='Restore an archived hour with original track receipts and matching estimate layers')
    group.add_argument('--restore-frozen-hour', type=Path, metavar='FOLDER',
                       help='Restore all seven KPIs from a sealed Florida hour with raw frames and phase records')
    args=parser.parse_args()
    sys.path.insert(0,str(ROOT))
    folder=ROOT/'data/florida-rolling'
    folder.mkdir(parents=True,exist_ok=True)
    if args.restore_frozen_hour:
        restore_frozen_hour(args.restore_frozen_hour)
        return
    if args.restore_hour:
        restore_snapshot(*args.restore_hour)
        return
    if OUTPUT.exists():
        store_product(read(OUTPUT), archive_only=True)
    elif FULL_HOUR.exists():
        store_product(read(FULL_HOUR), archive_only=True)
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
