'use strict';
// Historical review of a single direction. The map receives only the selected
// observed flanks and an explicitly schematic link between their endpoints.
const WestReview=(()=>{
 const ids=['OBC-AG-SA-C251068','OBC-AG-SA-C257223'];
 let items=[],visible=[],selected=null;
 const label=t=>t==='stronger'?'Higher evidence':t==='ambiguous'?'Ambiguous':'Co-observed';
 function mapFlank(site,track,exit){
  const o=data.transform_manifest?.sites?.[site.id]?.origin;
  const rad=site.projection_bearing_deg*Math.PI/180;
  if(!Number.isFinite(o?.lat)||!Number.isFinite(o?.lng)||!Number.isFinite(rad))return [];
  const flank=track[exit?'lateral_end_context':'lateral_start_context']||[];
  const p=exit?track.points.slice(-flank.length):track.points.slice(0,flank.length);
  if(!flank.length || flank.length!==p.length || p.some((v,i)=>v[0]!==flank[i][0]||
    !Number.isFinite(v[1])||!Number.isFinite(flank[i][1])||(i&&!(v[0]>p[i-1][0] && v[0]-p[i-1][0]<=1.5))))return [];
  return p.map((v,i)=>{
   const x=v[1]-site.station_m,y=flank[i][1],east=x*Math.cos(rad)-y*Math.sin(rad),north=x*Math.sin(rad)+y*Math.cos(rad);
   return [o.lat+north/111320,o.lng+east/(111320*Math.cos(o.lat*Math.PI/180))];
  });
 }
 function notify(item){
  if(parent===window)return;
  let message=null;
  if(item){
   const flanks=ids.map((id,i)=>{
    const site=data.sites.find(s=>s.id===id);
    return mapFlank(site,site.tracks[item.indices[i]],i===0);
   });
   message={flanks,tier:item.tier,clock:clock(data.start+item.start),added:item.added,overlap:item.tier==='overlap'};
  }
  parent.postMessage({type:'sr436-westbound-review',capture:frozenId,item:message},location.origin);
 }
 function select(zoom){
  const picker=el('curb-item');
  selected=picker.value===''?null:visible[Number(picker.value)];
  focusedMatch=selected?.path||null;overlapExample=selected?.overlap||null;
  el('curb-inspect').disabled=!selected;
  if(selected){
   const item=selected,r=item.path?.review,margin=r?.margin;
   el('curb-detail').textContent=r?
    `${label(item.tier)} · ${item.added?'additional bounded-acceleration match':'previous cubic match'} · ${r.distanceMeters.toFixed(1)} m in ${r.elapsedSeconds.toFixed(1)} s · cost ${item.path.association_cost.toFixed(2)} · rival margin ${margin==null?'no feasible rival':margin.toFixed(2)}. Identity unverified.`:
    `Co-observed for ${(item.end-item.start).toFixed(1)} s. Median station difference ${item.overlap.median_position_error_m.toFixed(1)} m. Identity unverified.`;
   if(zoom)view=[Math.max(data.start,data.start+item.start-8),Math.min(data.end,data.start+item.end+8)];
  }else el('curb-detail').textContent='No candidates in this selection.';
  notify(selected);draw();
 }
 function filter(){
  const tier=el('curb-tier').value,newOnly=el('curb-scope').value==='new';
  visible=items.filter(i=>(tier==='all'||i.tier===tier)&&(!newOnly||i.added));
  const picker=el('curb-item'),opts=document.createDocumentFragment();
  visible.forEach((i,n)=>opts.append(new Option(`${clock(data.start+i.start)} · ${label(i.tier)}${i.added?' · added':''}`,String(n))));
  picker.replaceChildren(opts);picker.disabled=!visible.length;
  if(data)view=[data.start,data.end];
  select(false);
 }
 function update(result){
  const link=result.links.find(l=>l.continuousCurb);
  if(!link)return;
  const paths=result.paths.filter(p=>p.sites[0]===ids[0] && p.sites[1]===ids[1]);
  items=paths.map(p=>({tier:p.review.tier,added:Boolean(p.recovery),path:p,start:p.points[0][0],end:p.points.at(-1)[0],
   indices:['departure','arrival'].map(s=>p.endpoint_provenance[s].source_fragment_indices[0])}));
  for(const o of result.overlaps.filter(o=>o.sites[0]===ids[0] && o.sites[1]===ids[1])){
   items.push({tier:'overlap',added:false,overlap:o,start:o.overlap_time[0],end:o.overlap_time[1],indices:[o.departure_index,o.arrival_index]});
  }
  items.sort((a,b)=>a.start-b.start);
  const n=items.filter(i=>i.tier==='stronger').length;
  el('curb-counts').textContent=`${n} higher-evidence · ${paths.length-n} ambiguous · ${link.overlaps} co-observed. ${link.recovered} additional gap matches.`;
  el('direction').value='westbound';el('objects').value='vehicles';
  for(const box of el('sites').querySelectorAll('input'))box.checked=ids.includes(box.value);
  el('curb-tier').onchange=filter;el('curb-scope').onchange=filter;el('curb-item').onchange=()=>select(true);
  el('curb-inspect').onclick=()=>select(true);
  filter();
 }
 return {update,paths:()=>visible.filter(i=>i.path).map(i=>i.path),clear:()=>notify(null)};
})();
