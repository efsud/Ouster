"""Read full-rate Palm Springs and Boston frames for previously paired eastbound fragments."""
import argparse
import bisect
from collections import Counter, defaultdict
from datetime import datetime
import gzip
import hashlib
import json
import math
import os
import tempfile
from itertools import takewhile
from pathlib import Path
from statistics import median

IDS = ('OBC-AG-SA-C257225', 'OBC-AG-SA-C257206')
PEAKS = {'am': '20261113T140000Z', 'pm': '20261113T230000Z'}
VEHICLES = set('123456789') | {'15'}
GEOMETRY_ALLOWANCE = 18    # same radius as the published directional access screen
RAD = math.pi / 180


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def read_json(path):
    return json.loads(path.read_bytes())


def project_mouth(mouth, site, transform):
    origin = transform['origin']
    bearing = RAD * site['projection_bearing_deg']
    def project(coords):
        east = (coords[1]-origin['lng'])*111320*math.cos(origin['lat']*RAD)
        north = (coords[0]-origin['lat'])*111320
        return (site['station_m']+east*math.cos(bearing)+north*math.sin(bearing),
                -east*math.sin(bearing)+north*math.cos(bearing))
    x,y = project(mouth['position'])
    tx,ty = project(mouth['toward'])
    return x,y,math.degrees(math.atan2(ty-y,tx-x))


def angle_error(a,b):
    return abs((a-b+180)%360-180)


def append_vehicle_positions(tracks, keys, frame, session, frame_number, frame_time, stamp, station, c, s, mirror_y, frame_source=()):
    """Retain one finite projected position per requested local motor-vehicle ID and frame."""
    seen = set()
    for obj in frame.get('objects', []):
        key = (session, str(obj.get('id')))
        if key not in keys:
            continue
        if key in seen:
            if tracks[key] and tracks[key][-1][2] == frame_number:
                tracks[key].pop()
            continue
        seen.add(key)
        if str(obj.get('classType')) not in VEHICLES:
            continue
        try:
            x, y = float(obj['centerX']), float(obj['centerY'])
        except (TypeError, KeyError, ValueError):
            continue
        if not math.isfinite(x + y):
            continue
        if mirror_y:
            y = -y
        sdk_speed = obj.get('speed')
        if not isinstance(sdk_speed, (int, float)) or not math.isfinite(sdk_speed):
            sdk_speed = None
        tracks[key].append((frame_time, stamp, frame_number,
                            station + c*x - s*y, s*x + c*y, sdk_speed) + frame_source)


def read_tracks(root, site, transform, keys, start, end):
    """Index only session/object IDs used by the ledger. Retain gaps and duplicate IDs."""
    angle = RAD*(transform['rotation_deg']-site['projection_bearing_deg'])
    c,s = math.cos(angle), math.sin(angle)
    tracks = defaultdict(list)
    frames = Counter()
    last_sample = {}
    sampled_count = 0
    spacing = site.get('sampleMinimumSpacing')
    hashes = {}
    files = sorted(root.glob(site['id']+'-*.jsonl.gz'))
    if not files:
        raise ValueError('Original frames unavailable for '+site['id'])
    for path in files:
        with path.open('rb') as file:
            hashes[path.name]=hashlib.file_digest(file,'sha256').hexdigest()
        with gzip.open(path,'rt') as stream:
            for line in stream:
                row=json.loads(line)
                receipt=row['received_at']
                if not start<=receipt<end or 'frame' not in row['payload']:continue
                assert row['site']==site['id']
                session=row['session']
                frames[session]+=1
                frame_source = ()
                if spacing is not None:
                    sampled = receipt - last_sample.get(session, float('-inf')) >= spacing
                    if sampled:
                        last_sample[session] = receipt
                        sampled_count += 1
                    frame_source = (receipt, sampled)
                event=row['payload']
                frame=event['frame']
                try:
                    clock=datetime.fromisoformat(frame.get('timestamp') or event['timestamp'])
                    stamp=clock.timestamp() if clock.tzinfo else (clock-datetime(1970,1,1)).total_seconds()
                except (KeyError,ValueError,TypeError):continue
                append_vehicle_positions(tracks, keys, frame, session, frames[session], receipt, stamp,
                                         site['station_m'], c, s, transform['mirror_y'], frame_source)
    if spacing is not None and sampled_count != site['expectedSampled']:
        raise ValueError('Sampled source receipts differ from the peak manifest')
    for series in tracks.values():
        if any(b[0]<a[0] for a,b in zip(series,series[1:])):
            raise ValueError('Receipt order is ambiguous within one recorded identity')
    return tracks,sum(frames.values()),hashes


def continuous(a,b,max_step=1):
    dr,ds=b[0]-a[0],b[1]-a[1]
    return (1<=b[2]-a[2]<=max_step and 0<dr<=.5 and 0<ds<=.5 and
            math.hypot(b[3]-a[3],b[4]-a[4]) <= 45*ds+.1)


def anchored(track, raw, departure, lo, hi, max_step=1):
    if not raw:return []
    side='end' if departure else 'start'
    t=track['original_receipt_'+side]
    n=bisect.bisect_left(raw,t,key=lambda p:p[0])
    if n==len(raw) or raw[n][0]!=t:return []
    x=track['points'][-1 if departure else 0][1]
    if abs(x-raw[n][3])>.011:return []
    i=j=n
    while i>0 and raw[i-1][0]>=lo and continuous(raw[i-1],raw[i],max_step):i-=1
    while j+1<len(raw) and raw[j+1][0]<=hi and continuous(raw[j],raw[j+1],max_step):j+=1
    return raw[i:j+1]


def near_gate(run, gate, departure, mouth, radius=GEOMETRY_ALLOWANCE):
    """Score measured runs only. Scalar speeds cannot establish direction."""
    x,y,tangent=gate
    near=[math.hypot(p[3]-x,p[4]-y)<=radius for p in run]
    if not any(near):return {'state':'unseen'}
    spans=[]
    for i,on in enumerate(near):
        if on:
            if not i or not near[i-1]:spans.append([])
            spans[-1].append(run[i])
    nearest=min((math.hypot(p[3]-x,p[4]-y),i) for i,p in enumerate(run) if near[i])[1]
    nearest_span=next(pts for pts in spans if pts[0][0]<=run[nearest][0]<=pts[-1][0])
    sdk=[p[5] for p in nearest_span if p[5] is not None]
    best={'state':'near_only','sdk':round(median(sdk),2) if sdk else None,'n':len(nearest_span)}
    rank={'near_only':0,'partial':1,'through':2,'turn_like':3}
    for pts in spans:
        if len(pts)<3:continue
        # Local vectors span >=0.35 s to reduce position jitter. Each window
        # uses sensor elapsed time and positions of this exact local object.
        angles=[];speeds=[];turn=False
        j=0
        for i,b in enumerate(pts):
            while j+1<i and b[1]-pts[j+1][1]>=.35:j+=1
            a=pts[j];dt=b[1]-a[1]
            if not .35<=dt<=.85:continue
            dx,dy=b[3]-a[3],b[4]-a[4]
            displacement=math.hypot(dx,dy)
            if displacement<1:continue
            h=math.degrees(math.atan2(dy,dx));v=displacement/dt
            angles.append(h);speeds.append(v)
            role=mouth['outflow'] if departure else mouth['inflow']
            if role and abs(dy)>=2.5 and v<=12 and angle_error(h,tangent+(0 if departure else 180))<=35:
                turn=True
        if not angles:continue
        sdk=[p[5] for p in pts if p[5] is not None]
        through=(pts[0][3]<=x-6 and pts[-1][3]>=x+6 and len(angles)>=3 and
                 all(angle_error(h,0)<=25 for h in angles) and min(speeds)>=3 and max(speeds)<=35)
        state='turn_like' if turn else 'through' if through else 'partial'
        if rank[state]>rank[best['state']]:
            best={'state':state,'speed':round(median(speeds),1),'heading':round(median(angles),1),
                  'sdk':round(median(sdk),2) if sdk else None,'n':len(pts)}
    return best


def close_motion(left,right):
    """Check actual extended endpoints. Use only overlapping measured samples for an overlap."""
    if not left or not right:return False
    a,b=left[-1],right[0]
    if b[0]>a[0]:
        dt=b[0]-a[0]
        dx=b[3]-a[3]
        return dx>0 and dx/dt<=35 and abs(b[4]-a[4])<=5
    times=[p[0] for p in right]; errors=[];overlap=[]
    for p in left:
        i=bisect.bisect_left(times,p[0])
        if not 0<i<len(right):continue
        q,r=right[i-1],right[i]
        if r[0]-q[0]>.35:continue
        u=(p[0]-q[0])/(r[0]-q[0])
        errors.append(math.hypot(*(p[k]-(q[k]+u*(r[k]-q[k])) for k in (3,4))))
        overlap.append(p[0])
    return len(errors)>=4 and overlap[-1]-overlap[0]>=.5 and median(errors)<=3 and max(errors)<=6


def association_ok(p,up,down):
    r=p['review'];m=r['margin']
    if not r['sameClass']:return False
    if not p['recovery']:return p['association_cost']<=1.5 and (m is None or m>=.5)
    a,b=up.get('shape_end') or {},down.get('shape_start') or {}
    return (p['association_cost']<=1 and (m is None or m>=1) and r['elapsedSeconds']<=6 and
            abs(p['points'][0][2]-p['points'][-1][2])<=4 and all(
                abs(a[k]-b[k])<=limit for k,limit in [('length_m',1),('width_m',.4)]
                if isinstance(a.get(k),(float,int)) and isinstance(b.get(k),(float,int))))


def audit(root, peak, output, ledger_dir):
    cap=PEAKS[peak]
    folder=root/'data/frozen/florida'/cap
    manifest=read_json(folder/'manifest.json')
    raw=(folder/'snapshot.json').read_bytes()
    assert digest(raw)==manifest['checksums']['snapshot.json']
    snapshot=json.loads(raw);del raw
    ledger_file=ledger_dir/(peak+'.json.gz')
    with gzip.open(ledger_file,'rt') as f:ledger=json.load(f)
    assert ledger['source_sha256']==manifest['checksums'] and ledger['capture']==cap
    paths=[p for p in ledger['paths'] if tuple(p['sites'])==IDS and p['direction']=='eastbound']
    assert paths and all(p['review']['tier']=='ambiguous' and not p['kpi_eligible'] for p in paths)
    start,end=snapshot['start'],snapshot['end']
    inventory=read_json(root/'dashboard/static/sr436-access.json')
    pair=inventory['sites'].index(IDS[0])
    assert inventory['sites'][pair+1]==IDS[1]
    mouths=sorted([m for m in inventory['mouths'] if m['pair']==pair and m['direction']=='eastbound'],key=lambda m:m['position'][1])
    sites=[next(s for s in snapshot['sites'] if s['id']==site_id) for site_id in IDS]
    streams=[];gates=[];inputs={};frames={}
    for site,side in zip(sites,('departure','arrival')):
        tr=snapshot['transform_manifest']['sites'][site['id']]
        keys={tuple(map(str,p['endpoint_provenance'][side]['source_key'][:2])) for p in paths}
        tracks,n,hashes=read_tracks(root/'data/sr436'/manifest['derived_from']['capture'],site,tr,keys,start,end)
        assert n==manifest['derived_from']['counts'][site['id']]['received']
        streams.append(tracks);inputs.update(hashes);frames[site['id']]=n
        gates.append([project_mouth(m,site,tr) for m in mouths])
    rows={};tallies=Counter();per_mouth=[Counter() for _ in mouths];controls=Counter()
    for p in paths:
        idx=[p['endpoint_provenance'][side]['source_fragment_indices'][0] for side in ('departure','arrival')]
        tracks=[site['tracks'][i] for site,i in zip(sites,idx)]
        for i,(side,track) in enumerate(zip(('departure','arrival'),tracks)):
            assert list(track['source_key'])==p['endpoint_provenance'][side]['source_key']
            assert p['points'][0 if i==0 else -1][:2]==track['points'][-1 if i==0 else 0][:2]
        lo,hi=tracks[0]['original_receipt_start'],tracks[1]['original_receipt_end']
        runs=[anchored(tr,stream.get(tuple(map(str,tr['source_key'][:2])),[]),i==0,lo,hi)
              for i,(tr,stream) in enumerate(zip(tracks,streams))]
        relaxed=[anchored(tr,stream.get(tuple(map(str,tr['source_key'][:2])),[]),i==0,lo,hi,2)
                 for i,(tr,stream) in enumerate(zip(tracks,streams))]
        relaxed_all=True
        passed=association_ok(p,*tracks)
        a,b=p['points'][0][1],p['points'][-1][1]
        details=[];evidence=[];veto=False
        for j,m in enumerate(mouths):
            xs=[g[j][0] for g in gates]
            exposed=min(xs)-18<=b and max(xs)+18>=a
            sides=[near_gate(run,g[j],i==0,m) for i,(run,g) in enumerate(zip(runs,gates))]
            if len(rows)%20==0:
                for i,side in enumerate(sides):
                    if side['state']!='through':continue
                    gate=gates[i][j]
                    for label,keep in [('before',lambda p:p[3]<gate[0]),('after',lambda p:p[3]>gate[0])]:
                        # Only take contiguous prefix/suffix from the real trace.
                        points=list(takewhile(keep,runs[i] if label=='before' else reversed(runs[i])))
                        if label=='after':points.reverse()
                        assert near_gate(points,gate,i==0,m)['state']!='through'
                        controls[label+'_only_cannot_clear']+=1
            states={s['state'] for s in sides}
            state=('turn_like' if 'turn_like' in states else 'through' if 'through' in states else
                   'partial' if states!={'unseen'} else 'unseen')
            veto|=state=='turn_like'
            if exposed:
                evidence.append(state)
                # Sensitivity only. Try a wider radius and tolerate one missing
                # raw frame per step, still subject to the half-second time limits.
                relaxed_states=[near_gate(run,g[j],i==0,m,24)['state'] for i,(run,g) in enumerate(zip(relaxed,gates))]
                relaxed_through='through' in relaxed_states and 'turn_like' not in relaxed_states
                if relaxed_through:per_mouth[j]['sensitivity_exposed_through']+=1
                relaxed_all &= relaxed_through
            per_mouth[j][state]+=1
            if exposed:per_mouth[j]['exposed_'+state]+=1
            details.append([exposed,*sides])
        assert evidence
        reasons=[]
        if veto:reasons.append('turn_like')
        if not all(runs):reasons.append('anchor')
        if 'unseen' in evidence:reasons.append('unseen')
        if 'partial' in evidence:reasons.append('partial')
        if not passed:reasons.append('rivals_or_fit')
        if not reasons and not close_motion(*runs):reasons.append('extended_motion')
        tier='ambiguous' if reasons else 'stronger'
        key=str(idx[0])+'|'+str(idx[1])
        assert key not in rows
        rows[key]={'tier':tier,'reasons':reasons,'gates':details,'anchor':[p['points'][0][:2],p['points'][-1][:2]]}
        if relaxed_all:tallies['sensitivity_all_exposed_through']+=1
        tallies.update([tier]);tallies.update(reasons)
        if passed:tallies['ordinary_criteria_pass']+=1
        if all(v=='through' for v in evidence):tallies['all_exposed_through']+=1
        if p['recovery']:tallies['previously_added']+=1
    pack={'method':ledger['method'],'capture':cap,'snapshot':manifest['checksums']['snapshot.json'],'sites':IDS,'mouths':mouths,'rows':rows}
    summary={'capture':cap,'recorded_pairs':len(paths),'frames':frames,'results':dict(dict.fromkeys(['stronger','ambiguous','all_exposed_through','sensitivity_all_exposed_through','turn_like','anchor'],0),**tallies),'mask_checks':controls,
             'mouths':[dict(node=m['node'],inflow=m['inflow'],outflow=m['outflow'],counts=c) for m,c in zip(mouths,per_mouth)],
             'source_sha256':manifest['checksums'],'raw_sha256':{sid:[v for k,v in inputs.items() if k.startswith(sid+'-')] for sid in IDS},'ledger_sha256':hashlib.sha256(ledger_file.read_bytes()).hexdigest()}
    for j,info in enumerate(summary['mouths']):
        measured=[side for row in rows.values() for side in row['gates'][j][1:] if 'speed' in side]
        info['measured_flanks']=len(measured)
        info['median_speed_mps']=round(median(s['speed'] for s in measured),1) if measured else None
        info['median_heading_deg_from_eastbound']=round(median(s['heading'] for s in measured),1) if measured else None
    for name,obj in [('evidence',pack),('summary',summary)]:
        with tempfile.TemporaryDirectory(dir=output) as staging:
            file=Path(staging)/name
            with file.open('w') as stream:
                os.fchmod(stream.fileno(),0o600)
                json.dump(obj,stream,separators=(',',':'),allow_nan=False)
                stream.write('\n')
            file.replace(output/(peak+'-'+name+'.json'))
    print(peak,dict(tallies),flush=True)


def publish(root, peak, output):
    """Publish through the existing local checksum-verified frozen-layer reader."""
    capture=PEAKS[peak]
    base=root/'data/frozen/florida'/capture
    manifest=read_json(base/'manifest.json')
    evidence=read_json(output/(peak+'-evidence.json'))
    if evidence['capture']!=capture or evidence['snapshot']!=manifest['checksums']['snapshot.json']:
        raise ValueError('Evidence refers to a different recorded snapshot')
    raw=(base/'reconstruction.json').read_bytes()
    if digest(raw)!=manifest['checksums']['reconstruction.json']:
        raise ValueError('Frozen reconstruction checksum mismatch')
    dest=root/'data/reconstruction/frozen'/capture/'same-id.json'
    dest.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if dest.exists():
        previous=read_json(dest)
        if previous.get('base_hashes')==manifest['checksums'] and previous.get('layers',{}).get('palm_boston_access')==evidence:
            return
        raise FileExistsError(f'Another published layer already occupies {dest}')
    layers=json.loads(raw)
    layers['palm_boston_access']=evidence
    with tempfile.NamedTemporaryFile(dir=dest.parent,mode='w') as tmp:
        json.dump({'base_hashes':manifest['checksums'],'layers':layers},tmp,separators=(',',':'),allow_nan=False)
        tmp.flush()
        os.link(tmp.name,dest)


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root',type=Path);parser.add_argument('peak',choices=PEAKS)
    parser.add_argument('output',type=Path);parser.add_argument('--ledger-dir',type=Path)
    parser.add_argument('--publish',action='store_true',help='Attach the checked evidence to the local peak dashboard')
    args=parser.parse_args()
    audit(args.root,args.peak,args.output,args.ledger_dir or args.root/'data/reconstruction/corridor-access-peaks-20261203')
    if args.publish:publish(args.root,args.peak,args.output)
