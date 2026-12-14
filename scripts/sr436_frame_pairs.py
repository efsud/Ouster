"""Independent full-rate gate check. No trajectory builder, signal logic or CTM."""
from collections import Counter
from datetime import datetime
import fcntl
import json
import math
import os
import sqlite3
from statistics import median
from contextlib import closing
from sr436_gate_scan import DEST, SOURCES, ARMS, VEHICLES, roads, sites
from deepctm.road_axes import road_contains


def probe(rows, meta, original, masks):
    angle=math.radians(meta['preview_rotation_deg']-original['projection_bearing_deg'])
    c,sn=math.cos(angle),math.sin(angle)
    mirror=-1 if meta.get('preview_mirror_y') else 1
    hits={(d,g):{} for d in ARMS for g in (70,10)}
    previous={}
    counts=Counter()
    last_stamp=None
    last_session=None
    for session,received,payload in rows:
        counts['frames']+=1
        frame=payload if isinstance(payload,dict) else json.loads(payload)
        try:
            stamp=datetime.fromisoformat(frame.get('frame',{}).get('timestamp') or frame['timestamp'])
        except (TypeError,ValueError,KeyError):
            previous={}
            counts['invalid']+=1
            continue
        # Require adjacent frames in one session. Never span an absent object.
        dt=(stamp-last_stamp).total_seconds() if last_stamp and session==last_session else 0
        if not 0<dt<=0.35:
            previous={}
            counts['timeBreak']+=1
        last_stamp,last_session=stamp,session
        now={}
        for o in frame.get('frame',{}).get('objects',[]):
            if not o.get('id') or str(o.get('classType')) not in VEHICLES:
                continue
            try:
                x=float(o['centerX'])
                y=mirror*float(o['centerY'])
            except (KeyError,TypeError,ValueError):
                continue
            if not math.isfinite(x+y):
                continue
            at,side=c*x-sn*y,sn*x+c*y
            key=(session,str(o['id']))
            now[key]=(at,side)
            if key not in previous:
                continue
            a,b=previous[key]
            step=at-a
            if abs(step)<0.001 or abs(side-b)>abs(step) or math.hypot(step,side-b)>60*dt:
                continue
            direction='eastbound' if step>0 else 'westbound'
            sign=ARMS[direction][0]
            for g in (70,10):
                line=-sign*g
                if not sign*a < -g <= sign*at:
                    continue
                lat=b+(side-b)*(line-a)/step
                if abs(lat)>60:
                    continue
                # First qualified crossing per local identity, direction and gate.
                hits[direction,g].setdefault(key,lat)
        previous=now
    result={}
    for (d,g),cross in hits.items():
        x=-ARMS[d][0]*g
        vals=list(cross.values())
        aligned=[y for y in vals if road_contains(x,y,masks[d])]
        result.setdefault(d,{})[g]=dict(total=len(vals),inside=sum(abs(y)<=18 for y in vals),
            road=len(aligned),outsideOnRoad=sum(abs(y)>18 for y in aligned),
            median=median(aligned) if aligned else None,
            narrow=sum(road_contains(x,y,masks[d],10) for y in vals),
            wide=sum(road_contains(x,y,masks[d],14) for y in vals))
    return dict(directions=result,raw=counts['frames'],timeBreaks=counts['timeBreak'],invalid=counts['invalid'])


def run(name,ids):
    folder=SOURCES[name]
    snapshot=json.loads((folder/'snapshot.json').read_bytes())
    inventory=sorted([s for s in sites() if s['region']=='Florida'],key=lambda s:s['reference_location']['lng'])
    with closing(sqlite3.connect((folder/'raw.sqlite3').as_uri()+'?mode=ro',uri=True)) as db:
        db.execute('BEGIN')
        for i in ids:
            dst=DEST/f'{name}-{i}-pairs.json'
            if dst.exists():
                continue
            meta=inventory[i]
            sid=meta['id']
            original=next(s for s in snapshot['sites'] if s['id']==sid)
            origin=snapshot['transform_manifest']['sites'][sid]['origin']
            masks={d:roads(original,origin,sign)[0] for d,(sign,_) in ARMS.items()}
            stream=db.execute('SELECT session,received,payload FROM frames WHERE site=? AND received BETWEEN ? AND ? ORDER BY received',
                              (sid,snapshot['start'],original['last_receipt']))
            result=probe(stream,meta,original,masks)
            assert result['raw']==original['raw_frames']
            result.update(id=sid,start=snapshot['start'])
            temp=dst.with_suffix('.part')
            temp.write_text(json.dumps(result,allow_nan=False))
            temp.replace(dst)
            print(name,i,result['directions']['westbound'][70],flush=True)


if __name__=='__main__':
    os.umask(0o077)
    DEST.mkdir(exist_ok=True)
    with (DEST/'pairs.lock').open('a') as f:
        fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)
        for name in SOURCES:
            run(name,[6,5,2,1,3,4,0])
