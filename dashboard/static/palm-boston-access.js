'use strict';
// The audit comes from the private, checksum-bound frozen reconstruction.
const PalmBostonAccess=(()=>{
 const ids=['OBC-AG-SA-C257225','OBC-AG-SA-C257206'];
 const states={through:'Observed through',turn_like:'Possible turn',partial:'Partial view',near_only:'Partial view',unseen:'Unseen'};
 const reasons={anchor:'Raw endpoint unavailable',turn_like:'Motion aligns with a possible turn',
  unseen:'At least one exposed access was unseen',partial:'Only a partial view at an exposed access',
  rivals_or_fit:'Endpoint agreement or separation from competing matches falls below threshold',
  extended_motion:'Raw extensions lack compatible timing or position'};
 let audit=null;
 const isPair=sites=>sites?.[0]===ids[0] && sites[1]===ids[1];
 function attach(result,snapshot,layers,capture) {
  audit=null;
  const pack=layers?.palm_boston_access;
  if(!pack || pack.capture!==capture || pack.snapshot!==snapshot.version || pack.method!==result.method ||
     !isPair(pack.sites)||!pack.rows||!pack.mouths?.length)return;
  const paths=result.paths.filter(p=>isPair(p.sites) && p.direction==='eastbound');
  if(Object.keys(pack.rows).length!==paths.length)return;
  const refs=paths.map(p=>{
   const ref=p.endpoint_provenance, key=ref.departure.source_fragment_indices[0]+'|'+ref.arrival.source_fragment_indices[0];
   return pack.rows[key];
  });
  if(!refs.every((r,i)=>r && ['ambiguous','stronger'].includes(r.tier) && r.gates.length===pack.mouths.length &&
    r.anchor?.every((a,j)=>a[0]===paths[i].points.at(j?-1:0)[0] && a[1]===paths[i].points.at(j?-1:0)[1])))return;
  audit=pack;
  for(const [i,p] of paths.entries()){p.mouthReview=refs[i];p.review.tier=refs[i].tier;}
 }
 function observation(s){
  if(s.state==='unseen')return 'No sample within 18 m';
  const kinematics=s.speed==null?'heading unavailable':s.speed.toFixed(1)+' m/s, '+s.heading.toFixed(1)+'°';
  return states[s.state]+' · '+kinematics+' · '+s.n+' samples'+(s.sdk==null?'':' · SDK speed '+s.sdk);
 }
 function combined(sides){
  for(const state of ['turn_like','through','partial','near_only'])if(sides.some(s=>s.state===state))return state==='near_only'?'partial':state;
  return 'unseen';
 }
 function display(active,items,selected) {
  const panel=el('palm-access'),body=el('palm-access-rows'),note=el('palm-access-note');
  panel.hidden=!active;body.replaceChildren();
  if(!active)return null;
  if(!audit){note.textContent='Full-rate access evidence is unavailable for this recording.';return null;}
  const row=selected?.path?.mouthReview;
  const candidates=items.filter(i=>i.path?.mouthReview);
  const higher=candidates.filter(i=>i.tier==='stronger').length;
  note.textContent=row?row.reasons.map(k=>reasons[k]).join('. ')+(row.reasons.length?'. ':'')+'Heading is relative to eastbound.':
   candidates.length+' selected gap matches · '+higher+' higher-evidence. Select a recorded link for its speeds and headings.';
  const pins=audit.mouths.map((m,j)=>{
   const role=m.inflow&&m.outflow?'entry and exit':m.inflow?'entry only':'exit only';
   const name='Access '+(j+1)+' · '+role, title=name+' · OSM '+m.node;
   const counts={through:0,partial:0,turn_like:0,unseen:0};
   for(const i of candidates)counts[combined(i.path.mouthReview.gates[j].slice(1))]++;
   const sides=row?.gates[j].slice(1);
   const status=sides?combined(sides):'inventory';
   const description=sides?(row.gates[j][0]?'Exposed gap. ':'Outside the gap allowance. ')+
    'Palm Springs: '+observation(sides[0])+'. Boston: '+observation(sides[1])+'.':
    counts.through+' observed through · '+counts.partial+' partial · '+counts.turn_like+' possible turns · '+counts.unseen+' unseen';
   const tr=body.insertRow();tr.insertCell().textContent=name;tr.insertCell().textContent=description;
   return {point:m.position,number:j+1,title,status,description};
  });
  return pins;
 }
 return {attach,display,ids,isPair};
})();
