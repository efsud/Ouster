'use strict';
// Private inputs, field-review forms, and source lookups belong in local storage.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {completeIn,supportedLonger} = require('./audit_florida_overlap_controls.cjs');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const root=path.resolve(__dirname,'..');
const vehicles=new Set(['1','2','3','4','5','6','7','8','9','15']);
const design='florida-overlap-review-v1';
const cap=5;
const digest=(...parts)=>crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(f));
const write=(f,obj)=>fs.writeFileSync(f,JSON.stringify(obj,null,2)+'\n',{mode:0o600,flag:'wx'});
const utc=t=>new Date(1000*t).toISOString();
function stratum(r){return JSON.stringify([r.start,r.from,r.to,r.longer]);}
function sample(rows,max=cap){
  return rows.slice().sort((a,b)=>digest(design,'draw',a.key).localeCompare(digest(design,'draw',b.key))).slice(0,max);
}
function sourceTrack(t,index,start){
  return {fragment:index,sourceKey:t.source_key,classType:t.class_type,
    originalReceipt:[t.original_receipt_start,t.original_receipt_end],
    plottedEpoch:[start+t.points[0][0],start+t.points.at(-1)[0]],
    firstStationM:t.points[0][1],lastStationM:t.points.at(-1)[1]};
}
function buildCase(r,up,down){
  const id=digest(design,'case',r.key).slice(0,16), track=up.tracks[r.departure];
  const focal=sourceTrack(track,r.departure,r.start);
  const lo=Math.min(focal.originalReceipt[0],focal.plottedEpoch[0])-2;
  const hi=Math.max(focal.originalReceipt[1],focal.plottedEpoch[1])+2;
  const options=[];
  let target;
  for(const [index,tr] of down.tracks.entries()){
    if(tr.method || !vehicles.has(String(tr.class_type)) || !tr.points?.length)continue;
    const item=sourceTrack(tr,index,r.start);
    if(![item.originalReceipt,item.plottedEpoch].some(([a,b])=>a<=hi && lo<=b))continue;
    const option=digest(design,'option',id,index).slice(0,12);
    options.push({option,...item});
    if(index===r.arrival)target=option;
  }
  options.sort((a,b)=>a.option.localeCompare(b.option));
  assert(target && new Set(options.map(o=>o.option)).size===options.length);
  return {review:{id,from:up.id,to:down.id,fromName:up.name,toName:down.name,direction:r.direction,snapshotSha256:r.key[0],recordingStartUTC:utc(r.start),
      windowUTC:[utc(lo),utc(hi)],focal,options},
    master:{id,stratum:stratum(r),target}};
}
function draw(){
  const reference=readVerified(path.join(root,'docs/validation/florida-overlap-controls.json'));
  const archives=['20261113T140000Z','20261113T230000Z','20261124T194525Z','20261210T203920Z'];
  const strata=[],cases=[],keys=[];
  for(const [i,w] of reference.data.runs.entries()){
    const folder=path.join(root,i===3?'data/reconstruction/flank-reference':'data/frozen/florida',archives[i]);
    const ref={start:w.start,end:w.end,snapshot_sha256:w.snapshotSha256,reconstruction_sha256:w.reconstructionSha256};
    const {assigned,sites}=readHandoffs(folder,ref,{corridorRecovery:i!==3});
    assert.equal(w.blocks.length,12);
    for(const block of w.blocks){
      const up=sites.get(block.from),down=sites.get(block.to);
      const groups=[[],[]], windows=new Map(block.rows.map(x=>[x.offsetSeconds,[0,0]]));
      const overlaps=assigned.overlaps.filter(m=>m.sites[0]===up.id && m.sites[1]===down.id);
      assert.equal(overlaps.length,block.fullCount);
      for(const m of overlaps){
        const departure=m.departure_index,arrival=m.arrival_index;
        const lo=600*Math.floor(up.tracks[departure].points[0][0]/600)+300;
        if(!windows.has(lo) || !completeIn(up,[{index:departure}],lo,lo+300,w.start).length ||
           !completeIn(down,[{index:arrival}],lo,lo+300,w.start).length)continue;
        assert.deepEqual(m.source_keys,[up.tracks[departure].source_key,down.tracks[arrival].source_key]);
        const longer=supportedLonger(m,up);
        groups[Number(longer)].push({start:w.start,from:up.id,to:down.id,direction:block.direction,longer,
          departure,arrival,key:[w.snapshotSha256,w.reconstructionSha256,up.id,departure,down.id,arrival]});
        windows.get(lo)[Number(longer)]++;
      }
      for(const wr of block.rows){
        const [short,long]=windows.get(wr.offsetSeconds);
        assert.equal(wr.nativeAlsoInFull,wr.fullInWindow);
        assert.equal(short+long,wr.nativeAlsoInFull);
        assert.equal(long,wr.longerAlsoInFull);
      }
      for(const [j,cohort] of groups.entries()){
        const chosen=sample(cohort);
        const row={start:w.start,from:up.id,to:down.id,direction:block.direction,longer:Boolean(j),
          eligible:cohort.length,sampled:chosen.length,optionCount:0,onlyOneOption:0};
        for(const chosenPair of chosen){
          const c=buildCase(chosenPair,up,down);
          cases.push(c.review);keys.push(c.master);
          row.optionCount+=c.review.options.length;
          if(c.review.options.length===1)row.onlyOneOption++;
        }
        strata.push(row);
      }
    }
  }
  cases.sort((a,b)=>a.id.localeCompare(b.id));keys.sort((a,b)=>a.id.localeCompare(b.id));
  assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
  const packet=digest(design,reference.sha256,cases);
  return {review:{packet,cases},master:{packet,keys,strata},plan:{design,referenceSha256:reference.sha256,
    maximumPerStratum:cap,analystKeyDigest:digest(packet,keys,strata),strata},labels:{packet,cases:cases.map(c=>({id:c.id,same:[],different:[],source:'',alignment:''}))}};
}
const instructions=`# Independent review of Florida overlap pairs

Each entry in cases.json identifies one upstream sensor fragment, its UTC observation window and downstream vehicle fragments present in the exported recording. The options include turns and possible competing cars. A fragment index is local to its archived snapshot. A source key is local to its sensor and session. The time zone for Florida is America/New_York.

Use independently synchronized observations that cover the two views. Locate the focal vehicle and consider all plausible alternatives, including a vehicle absent from the list. Use the local LiDAR references as locators. The matcher output and agreement of reconstructed curves cannot serve as identity evidence.

Edit labels.json. Put option tokens independently confirmed to depict the focal vehicle in "same", and tokens independently ruled out in "different". Several fragments may depict one vehicle. Leave every undecidable option unlisted. Record the independent source (clip or instrument, date and timecode) in "source" and how clocks and positions were registered in "alignment". Save the file locally. Keep the analyst’s answer key out of the review.

A blank entry is unresolved. Naming one vehicle does not rule out every other fragment. Cases are sampled accepted overlap proposals. They do not measure missed vehicles or the accuracy of gap bridges.
`;
const html=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const local=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'medium'});
function reviewIndex(cases){
  const rows=cases.map(c=>{
    const options=c.options.map(o=>`<tr><td><code>${html(o.option)}</code></td><td>${html(o.sourceKey?.slice(0,2).join(' / '))}</td><td>${html(o.classType)}</td><td>${html(o.firstStationM)} → ${html(o.lastStationM)}</td></tr>`).join('');
    return `<details><summary>${html(local.format(new Date(c.windowUTC[0])))} · ${html(c.fromName)} → ${html(c.toName)} · ${html(c.direction)} · ${c.options.length} options</summary>
<p>Case <code>${html(c.id)}</code>. UTC window <code>${html(c.windowUTC.join(' — '))}</code>.</p>
<p>Upstream session and object <code>${html(c.focal.sourceKey.slice(0,2).join(' / '))}</code>, fragment ${c.focal.fragment}. Snapshot SHA-256 <code>${html(c.snapshotSha256)}</code>.</p>
<table><thead><tr><th>Option</th><th>Downstream session / object</th><th>SDK class</th><th>Projected start → end (m)</th></tr></thead><tbody>${options}</tbody></table></details>`;
  });
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SR-436 independent overlap review</title>
<style>body{max-width:70rem;margin:2rem auto;padding:0 1rem;font:1rem/1.55 system-ui;color:#20272c}details{border-top:1px solid #bbc5c9;padding:.65rem 0}summary{cursor:pointer}td,th{text-align:left;padding:.3rem .7rem}th{border-bottom:1px solid #888}code{overflow-wrap:anywhere}</style>
<h1>SR-436 independent overlap review</h1><p>Times in the list use America/New_York. Open a case to find its UTC window and sensor-local references. Each downstream list includes all recorded road-vehicle fragments in that time window, including possible turns and other directions.</p>
<p>Use independent synchronized observations to identify the upstream vehicle and check alternatives. Record confirmed options, the source timecode and clock registration in <a href="labels.json">labels.json</a>. Leave unverified options blank. <a href="README.md">Review instructions</a> · <a href="cases.json">Case records</a></p>${rows.join('\n')}</html>`;
}

function prepare(out){
  const packet=draw();
  // Publish the finished packet as a new directory; preserve any existing annotations.
  const dest=path.resolve(out), parent=path.dirname(dest);
  fs.mkdirSync(parent,{recursive:true,mode:0o700});
  if(fs.existsSync(dest))throw Error('Review packet already exists at '+dest);
  const temp=fs.mkdtempSync(path.join(parent,'.overlap-review-'));
  try {
    fs.mkdirSync(path.join(temp,'reviewer'),{mode:0o700});
    write(path.join(temp,'reviewer','cases.json'),packet.review);
    fs.writeFileSync(path.join(temp,'reviewer','index.html'),reviewIndex(packet.review.cases),{mode:0o600,flag:'wx'});
    write(path.join(temp,'reviewer','labels.json'),packet.labels);
    fs.writeFileSync(path.join(temp,'reviewer','README.md'),instructions,{mode:0o600,flag:'wx'});
    write(path.join(temp,'analyst-key.json'),packet.master);
    write(path.join(temp,'aggregate-plan.json'),packet.plan);
    fs.renameSync(temp,dest);
  }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
function score(review,master,labels){
  assert.equal(review.packet,master.packet);assert.equal(labels.packet,master.packet);
  const cases=new Map(review.cases.map(c=>[c.id,c]));
  const forms=new Map(labels.cases.map(c=>[c.id,c]));
  assert.equal(forms.size,labels.cases.length,'Duplicate form');
  assert.equal(forms.size,cases.size,'Preserve one form for each sampled case');
  const rows=new Map(master.strata.map(r=>[stratum(r),{...r,same:0,different:0,unresolved:0}]));
  assert.equal(new Set(master.keys.map(k=>k.id)).size,cases.size);
  assert.equal(master.keys.length,cases.size);
  for(const key of master.keys){
    const form=forms.get(key.id), c=cases.get(key.id);
    assert(form && c,'Unknown or missing case');
    const options=new Set(c.options.map(o=>o.option)),seen=new Set();
    assert(options.has(key.target),'Predicted fragment missing from review options');
    for(const category of ['same','different']){
      assert(Array.isArray(form[category]));
      for(const token of form[category]){
        assert(options.has(token) && !seen.has(token),'Unknown, duplicate, or conflicting option');seen.add(token);
      }
    }
    if(seen.size)assert(form.source?.trim() && form.alignment?.trim(),'Record the independent reference and alignment');
    rows.get(key.stratum)[form.same.includes(key.target)?'same':form.different.includes(key.target)?'different':'unresolved']++;
  }
  return [...rows.values()].map(r=>{
    assert.equal(r.same+r.different+r.unresolved,r.sampled);
    return r;
  });
}
function weighted(rows){
  let population=0,reviewed=0,correct=0;
  for(const r of rows){
    if(!r.eligible)continue;
    assert(r.sampled>0);
    population+=r.eligible;reviewed+=(r.same+r.different)*r.eligible/r.sampled;correct+=r.same*r.eligible/r.sampled;
  }
  return {population,adjudicatedWeight:reviewed,resolvedFraction:population?reviewed/population:null,
    precisionAmongResolved:reviewed?correct/reviewed:null,
    lowerIfUnresolvedWrong:population?correct/population:null,
    upperIfUnresolvedCorrect:population?(correct+population-reviewed)/population:null};
}
function evaluate(dir,out){
  const review=read(path.join(dir,'reviewer','cases.json')),master=read(path.join(dir,'analyst-key.json'));
  const plan=read(path.join(dir,'aggregate-plan.json'));
  assert.equal(digest(design,plan.referenceSha256,review.cases),review.packet,'Case packet was edited');
  assert.equal(digest(master.packet,master.keys,master.strata),plan.analystKeyDigest,'Analyst key was edited');
  const strata=score(review,master,read(path.join(dir,'reviewer','labels.json')));
  const methods=rows=>({current:weighted(rows),longer:weighted(rows.filter(r=>r.longer))});
  const byWindow=[];
  for(const start of new Set(strata.map(r=>r.start)))for(const direction of ['eastbound','westbound']){
    byWindow.push({start,direction,...methods(strata.filter(r=>r.start===start && r.direction===direction))});
  }
  write(out,{design,sourceSha256:plan.referenceSha256,strata,byWindow,overall:methods(strata)});
}
if(require.main===module){
  const [mode,dir,out]=process.argv.slice(2);
  if(mode==='prepare' && dir && !out)prepare(dir);
  else if(mode==='score' && dir && out)evaluate(dir,out);
  else throw Error('Usage: prepare LOCAL_DIR | score LOCAL_DIR NEW_AGGREGATE_JSON');
}
module.exports={sample,buildCase,score,weighted,stratum};
