'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),zlib=require('node:zlib');
const assert=require('node:assert/strict');
const {build,speedSupport,qualifiesForPromotion}=require('../dashboard/static/uncertain-connections.js');
const {review}=require('../dashboard/static/florida-access.js');
const inventory=require('../dashboard/static/sr436-access.json');
const [archive,recon,proxyDir,reportFile,supportFile,localDetailFile]=process.argv.slice(2);
if(!supportFile)throw Error('Supply frozen Florida root, local reconstruction root, proxy directory, aggregate report and support JSON destinations');
const read=f=>JSON.parse(fs.readFileSync(f));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const key=p=>p.sites.join('|')+'|'+[p.endpoint_provenance.departure,p.endpoint_provenance.arrival].map(x=>x.source_fragment_indices[0]).join('|');
function cluster(rows){
 const tracks=new Map();
 for(const r of rows){
  const id=r[3]+'|'+r[4];
  tracks.set(id,!!r[6] && (tracks.get(id)??true));
 }
 const correct=[...tracks.values()].filter(Boolean).length,n=tracks.size;
 const p=n?correct/n:0,z=1.96;
 const lower=n?(p+z*z/(2*n)-z*Math.sqrt((p*(1-p)+z*z/(4*n))/n))/(1+z*z/n):0;
 return {correct,wrong:n-correct,uniqueDepartures:n,lower95:lower};
}
function counts(rows){
 return rows.reduce((r,v)=>({correct:r.correct+v.correct,wrong:r.wrong+v.wrong,eligible:r.eligible+v.eligible}),{correct:0,wrong:0,eligible:0});
}
const details=[],report={},support={method:'endpoint_travel_time_rivals_v1',captures:{}};
for(const [peak,capture] of [['am','20261113T140000Z'],['pm','20261113T230000Z']]){
 const root=path.join(archive,capture),manifest=read(path.join(root,'manifest.json'));
 const checked=name=>{
  const bytes=fs.readFileSync(path.join(root,name));assert.equal(sha(bytes),manifest.checksums[name]);return JSON.parse(bytes);
 };
 const snap=checked('snapshot.json'),base=checked('reconstruction.json'),snapshot=manifest.checksums['snapshot.json'];
 const pack=read(path.join(recon,'frozen',capture,'same-id.json'));
 assert.deepEqual(pack.base_hashes,manifest.checksums);
 const mouth=pack.layers.palm_boston_access;
 assert.equal(mouth.snapshot,snapshot);assert.equal(mouth.capture,capture);
 const access=review(snap,base,inventory),model=build(snap,base,{access,corridorRecovery:true,endpointSpeeds:true});
 assert.equal(mouth.method,model.method);
 const ledger=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(recon,'corridor-access-peaks-20261203',peak+'.json.gz'))));
 assert.deepEqual(ledger.source_sha256,manifest.checksums);
 const previous=new Map(ledger.paths.map(p=>[key(p),p.review.tier]));
 assert.equal(model.paths.length,previous.size);
 assert.equal(new Set(model.paths.map(key)).size,previous.size);
 assert.deepEqual(model.overlaps,ledger.overlaps);
 const held=[],raw=[];
 for(const from of [3600,4800,6000]){
  const proxy=read(path.join(proxyDir,peak+'-'+from+'.json'));
  assert.equal(proxy.snapshot_sha256,snapshot);assert.deepEqual(proxy.relative_time_window_s,[from,from+1200]);
  held.push(...proxy.rows);raw.push(...proxy.speed_proxy);
 }
 const entry=report[peak]={capture,snapshot,window_seconds:[3600,7200],directions:{},blocks:[]};
 const approved=support.captures[capture]={snapshot,blocks:[]};
 for(const dir of ['eastbound','westbound']){
  const directionRows=raw.filter(r=>r[0]===dir);
  const passed=cluster(directionRows.filter(r=>r[5]==='passes'));
  const supported=passed.uniqueDepartures>=30 && passed.correct>=.95*passed.uniqueDepartures && passed.lower95>=.90;
  entry.directions[dir]={eligible_speed_tests:passed,other_ambiguous:cluster(directionRows.filter(r=>r[5]!=='passes')),supported,
   baseline:counts(held.filter(r=>r.model==='before'&&r.direction===dir)),
   speed_ranked:counts(held.filter(r=>r.model==='reranked'&&r.direction===dir))};
  for(const link of model.links.filter(l=>l.direction===dir)){
   const sites=link.sites,joined=sites.join('|');
   const local=cluster(directionRows.filter(r=>r[1]===sites[0]&&r[2]===sites[1]&&r[5]==='passes'));
   const admit=supported && local.uniqueDepartures>=12 && local.correct>=.90*local.uniqueDepartures;
   if(admit)approved.blocks.push(joined);
   const block={sites,names:sites.map(id=>snap.sites.find(s=>s.id===id).name.split(' &')[0]),direction:dir,
    local_holdout:local,supported:admit,previousHigher:0,previousAmbiguous:0,promoted:0,reasons:{}};
   for(const p of model.paths.filter(p=>p.sites[0]===sites[0]&&p.sites[1]===sites[1])){
    assert.equal(p.kpi_eligible,false);assert.equal(p.endpoint_provenance.cross_sensor_identity_verified,false);
    assert.equal(p.review.tier,previous.get(key(p)));
    const ref=p.endpoint_provenance,indices=[ref.departure,ref.arrival].map(r=>r.source_fragment_indices[0]);
    const rawRow=sites.join('|')===mouth.sites.join('|')?mouth.rows[indices.join('|')]:null;
    if(sites.join('|')===mouth.sites.join('|'))assert(rawRow);
    if((rawRow?.tier??p.review.tier)==='stronger'){block.previousHigher++;continue;}
    block.previousAmbiguous++;
    let reason=rawRow?'access':p.review.endpointSpeed.reason;
    if(reason==='passes')reason=admit?'promoted':'insufficient_holdout_support';
    block.reasons[reason]=(block.reasons[reason]||0)+1;
    assert.equal(qualifiesForPromotion({...p,mouthReview:rawRow},speedSupport(support,capture,snapshot)),reason==='promoted');
    if(reason==='promoted'){
     block.promoted++;
     details.push({peak,capture,sites:block.names,direction:dir,start:snap.start+p.points[0][0],end:snap.start+p.points.at(-1)[0],
      distance:p.review.distanceMeters,elapsed:p.review.elapsedSeconds,...p.review.endpointSpeed});
    }
   }
   entry.blocks.push(block);
  }
 }
}
fs.writeFileSync(reportFile,JSON.stringify(report,null,2)+'\n');
fs.writeFileSync(supportFile,JSON.stringify(support,null,2)+'\n');
if(localDetailFile)fs.writeFileSync(localDetailFile,JSON.stringify(details.sort((a,b)=>a.start-b.start),null,2)+'\n',{mode:0o600});
