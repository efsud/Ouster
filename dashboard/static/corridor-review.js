'use strict';

// Keep the regular site and direction controls as the source of the map selection.
const CorridorReview = (() => {
  let links=[], items=[], visible=[], matches=[], summaries=[], selected=null;
  const sites=new Map();
  const boxes=()=>[...el('sites').querySelectorAll('input')];
  const tierName=t=>({stronger:'Higher evidence',ambiguous:'Ambiguous',overlap:'Co-observed'})[t];
  const block=ids=>ids.slice().sort().join('|');
  const siteName=id=>sites.get(id).name.split(' &')[0];
  const origin=id=>data.transform_manifest?.sites?.[id]?.origin;
  const post=payload=>{
    if(parent!==window)parent.postMessage({type:'sr436-match-review',capture:frozenId,...payload},location.origin);
  };
  function flank(site,track,exit) {
    const o=origin(site.id),rad=site.projection_bearing_deg*Math.PI/180;
    if(!Number.isFinite(o?.lat)||!Number.isFinite(o?.lng)||!Number.isFinite(rad))return [];
    const lateral=track[exit?'lateral_end_context':'lateral_start_context']||[];
    if(!lateral.length)return [];
    const pts=exit?track.points.slice(-lateral.length):track.points.slice(0,lateral.length);
    if(lateral.length!==pts.length||pts.some((p,i)=>p[0]!==lateral[i][0]||!Number.isFinite(p[1])||
      !Number.isFinite(lateral[i][1])||(i&&!(p[0]>pts[i-1][0]&&p[0]-pts[i-1][0]<=1.5))))return [];
    return pts.map((p,i)=>{
      const x=p[1]-site.station_m,y=lateral[i][1];
      return [o.lat+(x*Math.sin(rad)+y*Math.cos(rad))/111320,
        o.lng+(x*Math.cos(rad)-y*Math.sin(rad))/(111320*Math.cos(o.lat*Math.PI/180))];
    });
  }
  function select(zoom=false) {
    const value=el('curb-item').value;
    selected=value===''?null:visible[Number(value)];
    focusedMatch=selected?.path||null;
    overlapExample=selected?.overlap||null;
    el('curb-inspect').disabled=!selected;
    const detail=el('curb-detail');
  const active=el('curb-pair').value===block(PalmBostonAccess.ids) && el('direction').value==='eastbound' &&
    el('uncertain-layer').checked && ['vehicles','all'].includes(el('objects').value);
  const pins=PalmBostonAccess.display(active,visible,selected);
    if(!selected) {
      detail.textContent='';
      post({summaries,pins,direction:el('direction').value});
    } else {
      const item=selected, info=item.path?.review;
      const flanks=item.sites.map((id,i)=>flank(sites.get(id),sites.get(id).tracks[item.indices[i]],i===0));
      const exposure={clear:'',near_mouth:' A mapped entry or exit is near the gap.',unknown:' Mouth location is uncertain.'};
      detail.textContent=info
        ? tierName(item.tier)+' · '+info.distanceMeters.toFixed(1)+' m in '+info.elapsedSeconds.toFixed(1)+' s · '+
          (info.margin==null?'no competing candidate':'rival margin '+info.margin.toFixed(2))+'.'+exposure[info.accessExposure]+' Identity unverified.'
        : 'Co-observed for '+(item.end-item.start).toFixed(1)+' s. Identity unverified.';
      if(item.path){
        const range=WestboundMotion.estimatedPositions(item.path.points,item.direction);
        if(range){
          const [low,high]=range.at((range.start+range.end)/2);
          detail.textContent+=' If these tracks belong to one vehicle, the shaded position range halfway through the gap is '+
            low.toFixed(1)+'–'+high.toFixed(1)+' m along the corridor (width '+(high-low).toFixed(1)+' m).';
          detail.textContent+=range.padding?' Includes a local-track allowance of up to '+range.padding.toFixed(1)+' m per side.':' Based on motion limits only.';
        }else detail.textContent+=' Position range unavailable for these endpoints.';
      }
      if(flanks.some(f=>!f.length))detail.textContent+=' Geographic flank data are incomplete.';
      post({summaries,pins,direction:el('direction').value,item:{sites:item.sites,names:item.sites.map(siteName),
        flanks,tier:item.tier,clock:clock(data.start+item.start),overlap:Boolean(item.overlap)}});
      if(zoom)view=[Math.max(data.start,data.start+item.start-8),Math.min(data.end,data.start+item.end+8)];
    }
    draw();
  }
  function filter() {
    if(!links.length)return;
    const direction=el('direction').value, pair=el('curb-pair').value;
    const checked=new Set(boxes().filter(b=>b.checked).map(b=>b.value));
    const enabled=el('uncertain-layer').checked && ['vehicles','all'].includes(el('objects').value);
    const active=links.filter(l=>enabled && l.direction===direction && l.sites.every(s=>checked.has(s)) &&
      (!pair||block(l.sites)===pair));
    const counts=new Map(active.map(l=>[block(l.sites),{sites:l.sites,names:l.sites.map(siteName),stronger:0,ambiguous:0,overlap:0,
      origins:l.sites.map(id=>{const o=origin(id);return o?[o.lat,o.lng]:null;})}]));
    const scope=el('curb-scope').value,tier=el('curb-tier').value;
    visible=items.filter(i=>{
      const group=counts.get(block(i.sites));
      if(!group||i.direction!==direction||(tier!=='all'&&i.tier!==tier)||(scope==='new'&&!i.added)||(scope==='west'&&!i.priorWest))return false;
      group[i.tier]++; return true;
    });
    matches=visible.filter(i=>i.path).map(i=>i.path);
    summaries=[...counts.values()].filter(g=>g.stronger+g.ambiguous+g.overlap);
    const total=t=>summaries.reduce((n,g)=>n+g[t],0);
    el('curb-counts').textContent=total('stronger')+' higher-evidence · '+total('ambiguous')+' ambiguous · '+total('overlap')+' co-observed';
    const picker=el('curb-item'),opts=document.createDocumentFragment();
    opts.append(new Option(pair?'Block overview':'Choose a block to inspect a match',''));
    if(pair)visible.forEach((i,n)=>opts.append(new Option(clock(data.start+i.start)+' · '+tierName(i.tier),String(n))));
    picker.replaceChildren(opts);picker.disabled=!pair||!visible.length;
    select();
  }
  function choosePair(key) {
    el('curb-pair').value=key;
    for(const box of boxes())box.checked=!key||key.split('|').includes(box.value);
    if(data)view=[data.start,data.end];
    updateGroupControls();filter();
  }
  function update(result) {
    links=result.links;
    PalmBostonAccess.attach(result,data,sourceLayers,frozenId);
    for(const site of data.sites)sites.set(site.id,site);
    items=result.paths.map(p=>({tier:p.review.tier,added:p.method==='corridor_bounded_acceleration_v1',
      priorWest:p.method==='westbound_bounded_acceleration_v1',path:p,sites:p.sites,direction:p.direction,start:p.points[0][0],end:p.points.at(-1)[0],
      indices:['departure','arrival'].map(side=>p.endpoint_provenance[side].source_fragment_indices[0])}));
    for(const o of result.overlaps)items.push({tier:'overlap',added:false,overlap:o,sites:o.sites,direction:o.direction,
      start:o.overlap_time[0],end:o.overlap_time[1],indices:[o.departure_index,o.arrival_index]});
    items.sort((a,b)=>a.start-b.start);
    const picker=el('curb-pair');
    picker.replaceChildren(new Option('All selected intersections',''));
    for(const l of links.filter(l=>l.direction==='eastbound'))picker.add(new Option(l.sites.map(siteName).join(' ↔ '),block(l.sites)));
    picker.onchange=()=>choosePair(picker.value);
    el('curb-tier').onchange=filter;el('curb-scope').onchange=filter;
    el('curb-item').onchange=()=>select(true);el('curb-inspect').onclick=()=>select(true);
    if(new URLSearchParams(location.search).get('block')==='palm-boston'){
      el('direction').value='eastbound';el('curb-review').open=true;
      choosePair(block(PalmBostonAccess.ids));
    } else if(new URLSearchParams(location.search).get('westbound')==='1') {
      el('direction').value='westbound';
      el('curb-review').open=true;
      choosePair(block(['OBC-AG-SA-C251068','OBC-AG-SA-C257223']));
    } else filter();
  }
  window.addEventListener('message',event=>{
    if(event.origin!==location.origin||event.source!==parent||event.data?.type!=='sr436-inspect-block'||
       event.data.capture!==frozenId||!links.some(l=>block(l.sites)===event.data.block))return;
    el('curb-review').open=true;choosePair(event.data.block);
  });
  return {update, paths:()=>matches, filter, clear:()=>post({summaries:[]}),
    sitesChanged:()=>{el('curb-pair').value='';filter();}};
})();
