"""Trace the raw history of incomplete westbound crossings on November 24.

The Hattaway diagnostic is already available separately. For each other
site keep one in-memory frame window and store aggregates only. This audit
never modifies a source recording, CTM reference, or trajectory.
"""
from collections import Counter, defaultdict
from contextlib import closing, ExitStack
from datetime import datetime
from statistics import median
import fcntl
import json
import math
import os
import sqlite3
import subprocess

from sr436_gate_scan import (ROOT, DEST, VEHICLES, SOURCES, roads, road_contains,
                             read_frame_window, sites, build)

here = DEST

def load(path):
    return json.loads(path.read_bytes())


class Cache:
    def __init__(self,conn):
        self.conn=conn
    def execute(self,query,args):
        self.rows=self.conn.execute(query,args).fetchall()
        return self
    def fetchall(self):
        return self.rows


def observations(session, data, meta, angle):
    e=json.loads(data)
    stamp=datetime.fromisoformat(e.get('frame',{}).get('timestamp') or e['timestamp'])
    cs,sn=math.cos(angle),math.sin(angle)
    flip=-1 if meta.get('preview_mirror_y') else 1
    def items():
        for o in e['frame'].get('objects',[]):
            if not o.get('id'):continue
            k=(session,str(o['id']))
            x,y=float(o.get('centerX',0)),flip*float(o.get('centerY',0))
            if math.isfinite(x+y):
                yield k,str(o.get('classType','unknown')),cs*x-sn*y,sn*x+cs*y
    return stamp,items()


def reason(pts,i,segments):
    if not i:return 'no_prior_sample'
    t,r,c,x,y,_=pts[i]
    t0,r0,c0,x0,y0,_=pts[i-1]
    dt=(t-t0).total_seconds()
    dr=r-r0
    if c0!=c:return 'class_change'
    if abs(x0)>120:return 'outside_longitudinal'
    if not road_contains(x0,y0,segments):return 'outside_road'
    if dt>3 or dr>3:return 'gap_over_3s'
    if dt<=0 or dr<=0 or not .5<=dt/dr<=2:return 'clock_or_receipt'
    if math.hypot(x-x0,y-y0)>60*dt:return 'speed'
    return 'other'


# Use the KPI selector for the 10 m event and verify all sampled intervals.
# Only in-memory indices are returned by the child process.
EVENTS="""
const fs=require('node:fs'),assert=require('node:assert/strict');
const {evaluate,crossing}=require('./scripts/florida_hour_kpis.cjs');
const {measure}=require('./scripts/palm_gate_measurements.cjs');
const {site,direction}=JSON.parse(fs.readFileSync(0,'utf8'));
const indices=new Map(site.tracks.map((t,i)=>[t,i])),stops=new Map(),entries=[];
const trace={wants(){return true},selected(k,id,e,local,part,exit){
  stops.set(id,[indices.get(local[0].p),e.arrival,exit?.index??null,e.ent]);
}};
let current=-1;
function* nodes(){
 for(const [i,tr] of site.tracks.entries()){
  current=i;
  yield {tr,site:site.id,id:i};
 }
}
const onEntry=(k,id,t)=>{
 const pts=site.tracks[current].points, sign=direction==='eastbound'?1:-1;
 const proj=v=>[v[0],sign*(v[1]-site.station_m)];
 const j=pts.findIndex((p,i)=>i>0&&crossing(proj(pts[i-1]),proj(p),-70)===t);
 assert(j>0);entries.push([current,t,j,null]);
};
const r=evaluate({sites:[site]},{nodes:nodes()},{},false,null,3600,-70,onEntry,trace).get(site.id+'|'+direction);
const good=v=>Number.isFinite(v[1])&&v[1]>=0&&v[1]<3600;
const selected={70:entries.filter(good),10:[...stops.values()].filter(good)};
const rows=measure(site,direction,70,40*.44704);
for(const [i,row] of rows.entries()){
 const bin=v=>Math.floor(v[1]/300)===i;
 assert.equal(row.count,selected[70].filter(bin).length);
 assert.equal(row.stop,selected[10].filter(bin).length);
 assert.equal(row.n,selected[10].filter(v=>bin(v)&&Number.isFinite(v[3])&&v[3]<=v[1]).length);
}
process.stdout.write(JSON.stringify({selected,rows}));
"""


def diagnostic(i,snap,meta,db,inventory):
    sid=meta['id']
    s=next(v for v in snap['sites'] if v['id']==sid)
    before=load(here/f'nov-{i}.json')
    assert i!=1 and before['id']==sid and before['start']==snap['start']
    assert not snap.get('merge_vehicle_classes',False)
    transform=snap['transform_manifest']['sites'][sid]
    assert transform['rotation_deg']==meta['preview_rotation_deg'] and transform['mirror_y']==bool(meta.get('preview_mirror_y'))
    bearing=s['projection_bearing_deg']
    angle=math.radians(transform['rotation_deg']-bearing)
    seg,_=roads(s,transform['origin'],-1)
    raw=Cache(db)
    selected=read_frame_window(raw,sid,snap['start'],s['last_receipt'],snap['time_basis'],
          sid in snap['moderate_timing_sites'],0,snap['processing_interval_s'])
    assert len(selected[3])==before['processed'] and len(raw.rows)==before['raw']
    def source(conn,site,start,end,*rest):
        assert site==sid and conn is db and start==snap['start']
        return selected
    pts={}
    def observe(site,key,values):
        if key[2] in VEHICLES and values[0][1]>values[-1][1]:
            pts[key,values[0][0],values[-1][0]]=[(v[0],v[1],v[2],v[5]) for v in values]
    axes={'version':'gate-audit','sites':{sid:{'bearing_deg':bearing,'segments_xy':seg}}}
    built=build(db,inventory,snap['end'],track_observer=observe,only_sites={sid},road_axes=axes,
       processing_interval_s=snap['processing_interval_s'],observations_only=True,frame_reader=source,
       time_basis=snap['time_basis'],moderate_timing_sites=snap['moderate_timing_sites'],
       retain_stationary_context=snap.get('stationary_context_enabled',False),
       merge_vehicle_classes=False,clock_reorder_s=snap.get('clock_reorder_limit_s',0.))
    assert built['transform_manifest']==snap['transform_manifest']
    site=built['sites'][0]
    tracks=[t for t in site['tracks'] if t['direction']=='westbound' and t['class_type'] in VEHICLES
            and not t.get('method') and not t.get('stationary_context')]
    pack={k:site[k] for k in ('id','station_m','coverage')}
    pack['tracks']=[{k:t[k] for k in ('points','source_key','direction','class_type')} for t in tracks]
    events=json.loads(subprocess.check_output(['node','-e',EVENTS],cwd=ROOT,
            input=json.dumps({'site':pack,'direction':'westbound'},separators=(',',':')).encode()))
    assert events['rows']==before['directions']['westbound']['road']['rows']
    entries={tuple(tracks[j]['source_key'][:2]):time for j,time,_,_ in events['selected']['70']}
    assert len(entries)==len(events['selected']['70'])
    misses={}
    for j,t,b,entry in events['selected']['10']:
        tr=tracks[j]
        ident=tuple(tr['source_key'])
        key=ident[:2]
        if entry is not None and entry<=t:
            assert key in entries
            continue
        movement=(tr.get('movement') or {}).get('movement')
        tag='through' if movement=='EW' else ('other' if movement else 'unknown')
        fragment=pts[ident,tr['receipt_start'],tr['receipt_end']]
        assert key not in misses and len(fragment)==len(tr['points']) and b is not None
        misses[key]=(int(t//300),fragment[b][3],fragment[0],tag)
    assert len(misses)==sum(row['stop']-row['n'] for row in events['rows'])
    sampled=defaultdict(list)
    for session,receipt,payload,actual in selected[3]:
        stamp,items=observations(session,payload,meta,angle)
        for key,k,x,y in items:
            if key in misses:sampled[key].append((stamp,receipt,k,x,y,actual))

    # Unrestricted lateral search through the raw bracket of each missing
    # downstream crossing. Separately check a continuous same-class run.
    first={};maximum={};upstream_road=set()
    lasttime=lastsession=None;prev={};pair70=set();endrun={}
    for session,receipt,payload in raw.rows:
        stamp,items=observations(session,payload,meta,angle)
        dt=(stamp-lasttime).total_seconds() if lastsession==session else 0
        if not 0<dt<=.35:prev={}
        lasttime,lastsession=stamp,session
        curr={}
        for key,k,x,y in items:
            if key not in misses or k not in VEHICLES or receipt>misses[key][1]:continue
            first.setdefault(key,receipt)
            maximum[key]=max(maximum.get(key,-math.inf),x)
            if x>70 and abs(x)<=120 and road_contains(x,y,seg):upstream_road.add(key)
            flag=False
            if key in prev:
                a,b,cl,had=prev[key]
                if math.hypot(x-a,y-b)<=60*dt:
                    if cl==k:flag=had
                    if a>70>=x and a-x>=.001 and abs(y-b)<=a-x:
                        lat=b+(y-b)*(a-70)/(a-x)
                        if abs(lat)<=60 and road_contains(70,lat,seg):
                            pair70.add(key)
                            if cl==k:flag=True
            curr[key]=(x,y,k,flag)
            if receipt==misses[key][1]:endrun[key]=flag
        prev=curr
    assert set(endrun)==set(misses)==set(first)==set(maximum)
    rows=[Counter() for _ in range(12)]
    types=defaultdict(Counter);distances=[]
    for key,(j,end,fragment,tag) in misses.items():
        t,x0,lat0,actual=fragment
        points=sampled[key]
        at=next(idx for idx,p in enumerate(points) if p[1]==t and p[5]==actual)
        why=reason(points,at,seg)
        far=maximum[key]
        both=key in entries
        reach='no_above70' if far<=70 else ('raw_continuous' if endrun[key] else ('raw_pair' if key in pair70 else 'above_no_pair'))
        vals=Counter(missing=1,inside_start=int(10<x0<=70),sample_entry_key=int(both),
            raw_entry_pair=int(key in pair70),far_road=int(key in upstream_road),no_prior=int(at==0),
            first_three=int(first[key]<snap['start']+3),no_above70_first_three=int(far<=70 and first[key]<snap['start']+3),
            no_above70_through=int(far<=70 and tag=='through'),at_most_50=int(far<=50),
            no_above70_no_entry=int(far<=70 and not both),no_above70_no_prior=int(far<=70 and at==0),
            no_above70_no_entry_no_edge=int(far<=70 and not both and first[key]>=snap['start']+3))
        vals[reach]+=1
        vals[tag]+=1
        vals['reason_'+why]+=1
        assert (far>70 or key not in pair70) and (not endrun[key] or key in pair70)
        rows[j].update(vals);types[tag].update(vals);distances.append(far)
    total=sum(rows,Counter())
    for r,b in zip(rows,events['rows']):
        assert r['missing']==b['stop']-b['n']
        assert sum(r[k] for k in ('no_above70','raw_continuous','raw_pair','above_no_pair'))==r['missing']
    if i==6:
        verify=load(here/'boston-nov-identity.json')
        assert total['sample_entry_key']+verify['original_full']==verify['two_gate_keys']
    return dict(site=before['name'].split(' &')[0],raw=before['raw'],processed=before['processed'],
                median_max_m=median(distances),rows=rows,total=total,by_movement=types)

if __name__=='__main__':
    if not __debug__:
        raise ValueError('Validation checks must be enabled')
    os.umask(0o077)
    with ExitStack() as stack:
        for name in ('wb-reach','balance','hattaway','sample','pairs','boston-identity','gate-clock'):
            lock=stack.enter_context((here/(name+'.lock')).open('a'))
            fcntl.flock(lock,(fcntl.LOCK_EX if name=='wb-reach' else fcntl.LOCK_SH)|fcntl.LOCK_NB)
        if all((here/f'nov-wb-reach-{i}.json').exists() for i in (6,5,4,3,2,0)):
            print('Previously completed westbound summaries retained')
            raise SystemExit(0)
        snap=load(SOURCES['nov']/'snapshot.json')
        inventory=sorted((s for s in sites() if s['region']=='Florida'),key=lambda s:s['reference_location']['lng'])
        db=stack.enter_context(closing(sqlite3.connect((SOURCES['nov']/'raw.sqlite3').as_uri()+'?mode=ro',uri=True)))
        db.execute('PRAGMA query_only=ON')
        db.execute('BEGIN')
        for i in (6,5,4,3,2,0):
            dest=here/f'nov-wb-reach-{i}.json'
            if dest.exists():continue
            data=diagnostic(i,snap,inventory[i],db,inventory)
            with dest.with_suffix('.part').open('x') as out:json.dump(data,out,indent=2,allow_nan=False)
            dest.with_suffix('.part').replace(dest)
            r=data['total']
            print(data['site'],data['raw'],r['missing'],r['no_above70'],r['raw_entry_pair'],r['raw_continuous'],flush=True)
