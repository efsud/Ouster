'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {network,evaluate,crossing} = require('./florida_hour_kpis.cjs');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const inventory = require('../dashboard/static/sr436-access.json');

const identity = (site,key) => JSON.stringify([site,...key.slice(0,2)]);
const linkKey = (block,indices) => JSON.stringify([block,...indices]);
const positiveOverlap = (a,b,c,d) => Math.max(a,c) < Math.min(b,d);

function initEnds(records, snapshot) {
  const byId = new Map(snapshot.sites.map(s => [s.id,s]));
  const groups = new Map();
  for (const e of records) {
    const dep = e.side === 'departure';
    const site = byId.get(e.block.split('|')[dep ? 0 : 1]);
    const parent = e.indices[dep ? 0 : 1];
    const track = site.tracks[parent];
    assert(!track.method && track.source_key.slice(0,2).every((v,i) => v === e.key[i]));
    const anchor = e.points[0];
    assert.equal(track[dep ? 'original_receipt_end' : 'original_receipt_start'], anchor[1]);
    assert(anchor[3] && Math.abs(anchor[2]-track.points.at(dep ? -1 : 0)[1]) <= .00501);
    const last = e.points.at(-1), id = identity(site.id,e.key);
    e.site = site.id;
    e.parent = parent;
    e.lo = Math.min(anchor[1],last[1]);
    e.hi = Math.max(anchor[1],last[1]);
    e.samples = e.points.slice(1);
    const sign = dep ? 1 : -1;
    assert(e.samples.length && e.samples.every((p,i) =>
      sign*(p[0]-e.points[i][0])>0 && sign*(p[1]-e.points[i][1])>0));
    e.visible = new Set();
    e.shared = new Set();
    e.otherSpan = false;
    e.sharedSpan = false;
    const anchorTime = e.curve.at(dep ? 0 : -1)[0];
    e.timeOrder = e.samples.some(p => dep ? p[0]-snapshot.start <= anchorTime : p[0]-snapshot.start >= anchorTime);
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(e);
  }
  return groups;
}

function checkOwnership(records,snapshot) {
  const groups = initEnds(records,snapshot);
  for (const site of snapshot.sites) {
    for (const [index,tr] of site.tracks.entries()) {
      if (tr.method || !tr.source_key) continue;
      const ends = groups.get(identity(site.id,tr.source_key)) || [];
      for (const e of ends) {
        if (index === e.parent) continue;
        const a = tr.original_receipt_start, b = tr.original_receipt_end;
        assert(Number.isFinite(a) && Number.isFinite(b) && a <= b);
        if (b < e.lo || a > e.hi) continue;
        if (positiveOverlap(e.lo,e.hi,a,b)) e.otherSpan = true;
        for (const [t,r,x,sampled] of e.samples) {
          if (!sampled || r < a || r > b) continue;
          // Sampled frames in a session are >=0.49 s apart. The plotted centisecond
          // therefore selects at most one sampled receipt on the correct display clock.
          const i = tr.points.findIndex(p => Math.abs(p[0]-(t-snapshot.start)) <= .00501);
          if (i < 0) continue;
          assert(Math.abs(tr.points[i][1]-x) <= .00501);
          if (i===0) assert.equal(a,r);
          if (i===tr.points.length-1) assert.equal(b,r);
          if (tr.original_receipt_offsets_s) {
            assert(Math.abs(tr.original_receipt_offsets_s[i]-(r-snapshot.start)) <= .00000051);
          }
          e.visible.add(r);
        }
      }
    }
  }
  for (const ends of groups.values()) {
    const owners = new Map();
    for (const e of ends) {
      for (const [,receipt] of e.samples) {
        if (!owners.has(receipt)) owners.set(receipt,[]);
        owners.get(receipt).push(e);
      }
    }
    for (const [r,claimants] of owners) {
      if (claimants.length > 1) for (const e of claimants) e.shared.add(r);
    }
    const ordered = [...ends].sort((a,b)=>a.lo-b.lo);
    for (let i=0;i<ordered.length;i++) {
      const a=ordered[i];
      for(let j=i+1;j<ordered.length && ordered[j].lo<a.hi;j++){
        if(positiveOverlap(a.lo,a.hi,ordered[j].lo,ordered[j].hi)) a.sharedSpan=ordered[j].sharedSpan=true;
      }
    }
  }
}

function isClear(e) {
  return !e.otherSpan && !e.sharedSpan && !e.visible.size && !e.shared.size && !e.timeOrder;
}

function at(curve,t) {
  const i=curve.findIndex(p=>p[0]>=t);
  assert(i>=0);
  if (curve[i][0]===t) return curve[i][1];
  assert(i>0);
  const [a,b]=curve.slice(i-1,i+1);
  return a[1]+(b[1]-a[1])*(t-a[0])/(b[0]-a[0]);
}

function corrected(curve, changes, start) {
  const middle=(curve[0][0]+curve.at(-1)[0])/2;
  const center=[middle,at(curve,middle)];
  function half(dep) {
    const e=changes[dep?'departure':'arrival'];
    const outer=curve.at(dep?0:-1);
    if(!e) return curve.filter(p=>dep?p[0]<middle:p[0]>middle);
    const [a,m,offset]=e.fit;
    assert.equal(m,middle);
    const raw=e.samples.map(p=>[p[0]-start,p[2]]);
    assert.equal(raw.at(-1)[0],a);
    const inner=curve.filter(p=>dep?a<p[0] && p[0]<middle:middle<p[0] && p[0]<a)
      .map(([t,x])=>[t,x+offset*(m-t)/(m-a)]);
    return dep?[outer,...raw,...inner]:[...inner,...raw.reverse(),outer];
  }
  const out=[...half(true),center,...half(false)];
  assert(out.every((p,i)=>i===0 || p[0]>out[i-1][0]));
  return out;
}

// These are the KPI engine's deduplicated upstream entry events before publication coverage filters.
function entries(snapshot,net,trace) {
  if(trace) trace.indexNetwork(net);
  const seconds=snapshot.end-snapshot.start;
  const events=new Map();
  for(const site of snapshot.sites) for(const d of ['eastbound','westbound']) events.set(site.id+'|'+d,new Map());
  evaluate(snapshot,net,{},true,null,seconds,undefined,(k,id,t)=>{
    assert(!events.get(k).has(id) && t>=0 && t<=seconds);
    if(t<seconds) events.get(k).set(id,t);
  },trace);
  return events;
}

function compareEvents(before,after,seconds) {
  const rows=[];
  for(const [key,old] of before) {
    const next=after.get(key);
    const bins=Array.from({length:seconds/300},()=>[0,0]);
    let gained=0,lost=0,movedBin=0,shifted=0,maxShiftS=0;
    for(const [id,t] of old){
      bins[Math.floor(t/300)][0]++;
      if(!next.has(id)){lost++;continue;}
      const u=next.get(id);
      const delta=Math.abs(t-u);
      maxShiftS=Math.max(maxShiftS,delta);
      if(delta>.01) shifted++;
      if(Math.floor(t/300)!==Math.floor(u/300)) movedBin++;
    }
    for(const [id,u] of next){bins[Math.floor(u/300)][1]++;if(!old.has(id))gained++;}
    assert.equal(next.size-old.size,gained-lost);
    const [site,direction]=key.split('|');
    rows.push({site,direction,before:old.size,after:next.size,gained,lost,movedBin,shifted,maxShiftS,bins});
  }
  return rows;
}

function row() {
  return {prefixes:0,addedSamples:0,visibleSamples:0,sharedSampleClaims:0,touchVisible:0,overlapVisible:0,
    overlapCandidates:0,timeOrder:0,clear:0,rawGatePrefixes:0,rawGateIdAlreadyCounted:0,rawGateArrivalEnds:0,multipleGatePassages:0,
    baselineInRawBracket:0,candidateInRawBracket:0,kpiApplied:0,kpiDifferentPath:0};
}

function processRun(snapshot,layers,records,traces) {
  checkOwnership(records,snapshot);
  const net=network(snapshot,layers), baseline=entries(snapshot,net,traces?.baseline), admitted=new Map();
  for(const [a,edge] of net.next) {
    if(edge.kind!=='Adjacent hypotheses') continue;
    const indices=[net.nodes[a].sourceIndex,net.nodes[edge.b].sourceIndex];
    admitted.set(linkKey(edge.sites.join('|'),indices),edge);
  }
  const bySite=new Map(snapshot.sites.map(s=>[s.id,s]));
  const rows=new Map(), edits=new Map(), gateChecks=[];
  const directions=['eastbound','westbound'];
  for(let i=1;i<inventory.sites.length;i++) for(const d of directions){
    const sites=inventory.sites.slice(i-1,i+1);
    if(d==='westbound')sites.reverse();
    rows.set(sites.join('|'),{block:sites.join('|'),direction:d,...row()});
  }
  for(const e of records) {
    const s=rows.get(e.block);
    s.prefixes++;s.addedSamples+=e.samples.length;s.visibleSamples+=e.visible.size;s.sharedSampleClaims+=e.shared.size;
    s.touchVisible+=Number(e.visible.size>0);s.overlapVisible+=Number(e.otherSpan);
    s.overlapCandidates+=Number(e.sharedSpan||e.shared.size>0);s.timeOrder+=Number(e.timeOrder);
    if(!isClear(e))continue;
    s.clear++;
    const sign=e.direction==='eastbound'?1:-1;
    const pts=e.points.map(p=>[p[0]-snapshot.start,sign*(p[2]-bySite.get(e.site).station_m)]);
    if(e.side==='arrival')pts.reverse();
    const intervals=[];
    for(let i=1;i<pts.length;i++) {
      if(crossing(pts[i-1],pts[i],-70)!==null) intervals.push([pts[i-1][0],pts[i][0]]);
    }
    if(intervals.length) {
      const approach=e.site+'|'+e.direction, localId=e.key.join('|');
      s.rawGatePrefixes++;
      if(e.side==='arrival') s.rawGateArrivalEnds++;
      if(intervals.length>1) s.multipleGatePassages++;
      if(baseline.get(approach).has(localId)) s.rawGateIdAlreadyCounted++;
      gateChecks.push({s,approach,localId,intervals});
    }
    const id=linkKey(e.block,e.indices), edge=admitted.get(id);
    if(!edge || edge.path.points.length!==e.curve.length ||
       edge.path.points.some((p,i)=>p[0]!==e.curve[i][0] || p[1]!==e.curve[i][1])){
      s.kpiDifferentPath++;continue;
    }
    if(!edits.has(edge))edits.set(edge,{});
    assert(!edits.get(edge)[e.side]);
    edits.get(edge)[e.side]=e;
    s.kpiApplied++;
  }
  for(const [edge,changes] of edits){
    edge.path={...edge.path,points:corrected(edge.path.points,changes,snapshot.start)};
    if(traces) traces.candidate.changed.set(edge.path,changes);
  }
  const after=entries(snapshot,net,traces?.candidate);
  for(const {s,approach,localId,intervals} of gateChecks) {
    const compatible=t=>Number.isFinite(t) && intervals.some(([a,b])=>a<=t && t<=b);
    if(compatible(baseline.get(approach).get(localId))) s.baselineInRawBracket++;
    if(compatible(after.get(approach).get(localId))) s.candidateInRawBracket++;
  }
  return {start:snapshot.start,end:snapshot.end,changedPaths:edits.size,coverage:[...rows.values()],
    entries:compareEvents(baseline,after,snapshot.end-snapshot.start)};
}

function main(root,folder,output) {
  const ids=['20261113T140000Z','20261113T230000Z','20261124T194525Z','20261210T203920Z'];
  const reference=readVerified(path.join(root,'docs/validation/florida-observed-edges.json'));
  const runs=ids.map((id,i)=>{
    const dir=path.join(root,i===3?'data/reconstruction/flank-reference':'data/frozen/florida',id);
    const {checksums}=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
    const snap=readVerified(path.join(dir,'snapshot.json'),checksums['snapshot.json']);
    const layers=readVerified(path.join(dir,'reconstruction.json'),checksums['reconstruction.json']);
    const old=reference.data.runs[i];
    assert.equal(old.start,snap.data.start);
    assert.equal(old.end,snap.data.end);
    const records=JSON.parse(fs.readFileSync(path.join(folder,id+'.local.json')));
    assert.equal(records.length,old.rows.reduce((n,r)=>n+(r.decisions.used||0),0));
    return {snapshotSha256:snap.sha256,layersSha256:layers.sha256,...processRun(snap.data,layers.data,records)};
  });
  fs.writeFileSync(output,JSON.stringify({method:'exclusive_source_receipt_and_entry_replay_v1',
    previousReportSha256:reference.sha256,runs},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)main(...process.argv.slice(2));
module.exports={checkOwnership,isClear,corrected,compareEvents,processRun};
