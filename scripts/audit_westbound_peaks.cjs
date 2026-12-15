'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),z=require('node:zlib'),crypto=require('node:crypto');
const lib='../dashboard/static/',{build}=require(lib+'uncertain-connections.js'),{review}=require(lib+'florida-access.js'),inventory=require(lib+'sr436-access.json');
const [archive,out,privateFolder]=process.argv.slice(2);
if(!archive||!out)throw Error('Usage: node scripts/audit_westbound_peaks.cjs FROZEN_ROOT REPORT [NEW_LEDGER_FOLDER]');
if(privateFolder)fs.mkdirSync(privateFolder,{recursive:false,mode:0o700});
const ids=['OBC-AG-SA-C251068','OBC-AG-SA-C257223'],report={};
for(const [peak,capture] of [['am','20261113T140000Z'],['pm','20261113T230000Z']]){
 const dir=path.join(archive,capture),manifest=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
 const read=name=>{
  const raw=fs.readFileSync(path.join(dir,name));assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),manifest.checksums[name]);
  return JSON.parse(raw);
 };
 const s=read('snapshot.json'),l=read('reconstruction.json'),access=review(s,l,inventory);
 const v5=build(s,l,{access,curbRecovery:false}),v6=build(s,l,{access});
 const key=p=>JSON.stringify(p.endpoint_provenance),existing=new Set(v5.paths.map(key));
 const additions=v6.paths.filter(p=>!existing.has(key(p)));
 const keys=new Set(v6.paths.map(key));assert.equal(keys.size,v6.paths.length);
 assert(v5.paths.every(p=>keys.has(key(p))));assert.deepEqual(v5.overlaps,v6.overlaps);
 assert(additions.every(p=>p.recovery && p.sites.join()===ids.join()));
 const link=v6.links.find(o=>o.continuousCurb),chosen=v6.paths.filter(p=>p.sites.join()===ids.join());
 const stores=new Map(s.sites.map(site=>[site.id,site])),used={departure:new Set(),arrival:new Set()};
 const moved=additions.map(p=>p.review);
 for(const p of v6.paths){
  for(const side of ['departure','arrival']){
   const r=p.endpoint_provenance[side],n=r.source_fragment_indices[0],id=r.site+'|'+n;
   assert(!used[side].has(id));used[side].add(id);
   if(!p.recovery)continue;
   const tr=stores.get(r.site).tracks[n],d=side==='departure';
   assert.deepEqual((d?p.points[0]:p.points.at(-1)).slice(0,2),(d?tr.points.at(-1):tr.points[0]).slice(0,2));
  }
  if(!p.recovery)continue;
  assert.equal(p.kpi_eligible,false);assert(p.review.peakAcceleration<=6);
  for(let i=1;i<p.points.length;i++){
   const [t,x,v]=p.points[i],[t0,x0,v0]=p.points[i-1],dt=t-t0;
   assert(dt>0 && x<=x0+1e-8 && v>=-1e-8 && v<=35+1e-8);
   assert(Math.abs(v-v0)<=6*dt+1e-8);
   assert(Math.abs(x0-x-dt*(v+v0)/2)<1e-7);
  }
 }
 for(const o of v6.overlaps){
  assert(!used.departure.has(o.sites[0]+'|'+o.departure_index));assert(!used.arrival.has(o.sites[1]+'|'+o.arrival_index));
 }
 const stronger=ps=>ps.filter(p=>p.review.tier==='stronger').length;
 const audit={window:[s.start,s.end],source_sha256:manifest.checksums,link,
  oldUnmatched:link.departures-link.baseline-link.overlaps,
  higherEvidence:stronger(chosen),ambiguous:chosen.length-stronger(chosen),
  additionalHigherEvidence:stronger(additions),additionalAmbiguous:additions.length-stronger(additions),
  additional_duration_s:[Math.min(...moved.map(r=>r.elapsedSeconds)),Math.max(...moved.map(r=>r.elapsedSeconds))],
  sampledSensorDiagnostics:ids.map(id=>{
   const t=stores.get(id);return {site:id,sampledFrames:t.frames,gapsOver1_5s:t.receipt_gaps.length,
    maxGap_s:Math.max(0,...t.receipt_gaps.map(([a,b])=>b-a)),fragmentBreaks:t.fragment_break_reasons};
  })};
 assert.equal(Object.values(link.baselineRejections).reduce((sum,v)=>sum+v,0)+link.baselineCompetition,audit.oldUnmatched);
 report[peak]=audit;
 if(privateFolder){
  const payload={capture,start:s.start,end:s.end,method:v6.method,source_sha256:manifest.checksums,
   paths:chosen,overlaps:v6.overlaps.filter(o=>o.sites.join()===ids.join())};
  fs.writeFileSync(path.join(privateFolder,peak+'.json.gz'),z.gzipSync(JSON.stringify(payload)),{flag:'wx',mode:0o600});
 }
 console.log(peak,link.added,link.recovered,audit.additionalHigherEvidence,audit.additionalAmbiguous);
}
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
