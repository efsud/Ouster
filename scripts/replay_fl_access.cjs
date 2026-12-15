'use strict';
const fs=require('node:fs'), crypto=require('node:crypto'), assert=require('node:assert/strict');
const lib='../dashboard/static/';
const {build}=require(lib+'uncertain-connections.js'), {review}=require(lib+'florida-access.js');
const inventory=require(lib+'sr436-access.json');
const [snapshotFile,layersFile,out,ledgerFile]=process.argv.slice(2);
if(!out)throw Error('Usage: node scripts/replay_fl_access.cjs SNAPSHOT LAYERS REPORT');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const bytes=fs.readFileSync(snapshotFile),snapshot=JSON.parse(bytes);
const layerBytes=fs.readFileSync(layersFile),input=JSON.parse(layerBytes),layers=input.layers||input;
const original=hash(JSON.stringify([snapshot,layers]));
const access=review(snapshot,layers,inventory);
const previous=build(snapshot,layers,{legacy:true});
const current=build(snapshot,layers,{access});
const site=new Map(snapshot.sites.map(s=>[s.id,s]));
const signatures=paths=>paths.map(p=>JSON.stringify(p.endpoint_provenance));
const old=new Set(signatures(previous.paths)), now=new Set(signatures(current.paths));
const used={departure:new Set(),arrival:new Set()};
for(const p of current.paths){
 assert.equal(p.kpi_eligible,false);
 for(const role of ['departure','arrival']){
  const ref=p.endpoint_provenance[role],idx=ref.source_fragment_indices[0],key=ref.site+'|'+idx;
  assert(!used[role].has(key));used[role].add(key);
  assert(!access.blocked[role].has(key));
  const tr=site.get(ref.site).tracks[idx],d=role==='departure';
  assert.deepEqual((d?p.points[0]:p.points.at(-1)).slice(0,2),(d?tr.points.at(-1):tr.points[0]).slice(0,2));
 }
}
assert.equal(hash(JSON.stringify([snapshot,layers])),original);
for(const m of current.overlaps){
 assert.equal(m.kpi_eligible,false);
 for(const [role,id,i] of [['departure',m.sites[0],m.departure_index],['arrival',m.sites[1],m.arrival_index]]){
  const k=id+'|'+i;assert(!used[role].has(k));assert(!access.blocked[role].has(k));used[role].add(k);
 }
}
if(ledgerFile){
 const ledger={start:snapshot.start,end:snapshot.end,method:current.method,
   gated_endpoints:access.audit.endpoints,local:access.layers.within_intersection,
   primary_adjacent:access.layers.between_intersections,additional:current.paths,overlap:current.overlaps};
 fs.writeFileSync(ledgerFile,require('node:zlib').gzipSync(JSON.stringify(ledger)),{mode:0o600});
}
const summary={start:snapshot.start,end:snapshot.end,hashes:{snapshot:hash(bytes),layers:hash(layerBytes),inventory:hash(JSON.stringify(inventory))},
 sampled:snapshot.archive_provenance?.counts, local_continuity:layers.same_id_continuity?.added, overlap:current.overlaps.length, audit:access.audit,prev:old.size,current:now.size,retained:[...now].filter(k=>old.has(k)).length,
 stronger:current.paths.filter(p=>p.review.tier==='stronger').length,links:current.links.map((l,i)=>({...l,previous:previous.links[i]?.added}))};
fs.writeFileSync(out,JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({...summary,hashes:undefined,links:undefined,audit:{...access.audit,endpoints:access.audit.endpoints.length}}));
