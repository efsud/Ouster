'use strict';

// Keep the regular site and direction controls as the source of the map selection.
const CorridorReview = (() => {
  let links=[], items=[], visible=[], matches=[], summaries=[], selected=null;
  const sites=new Map();
  const queryParams=new URLSearchParams(location.search);
  const comparisonKey=queryParams.get('compare')==='1' && queryParams.get('block')==='palm-boston'
    ? queryParams.get('match') : null;
  let savedComparison=null;
  async function loadComparison(){
    savedComparison=null;
    if(!comparisonKey || !/^\d+-\d+$/.test(comparisonKey))return;
    try{
      const response=await fetch('/florida-match-comparisons/'+frozenId+'-'+comparisonKey+'.json');
      if(!response.ok)return;
      const report=await response.json();
      const scenarios=['A','B','Unmatched'];
      if(!Array.isArray(report.results) || report.results.length!==scenarios.length ||
         !report.results.every((r,i)=>r.name===scenarios[i] && Number.isInteger(r.entries) && r.entries>=0 &&
           Number.isInteger(r.traversals) && r.traversals>=0 && Number.isFinite(r.meanDelay)))return;
      if(!Array.isArray(report.objectIds) || report.objectIds.length!==3 ||
         report.objectIds[1]===report.objectIds[2] || !Number.isFinite(report.from) ||
         !Number.isFinite(report.to) || report.from<data.start || report.to>data.end || report.from>=report.to)return;
      if(report.capture===frozenId && report.snapshotHash===data.version &&
         report.generation===sourceLayers.generated_at && report.match.join('-')===comparisonKey &&
         PalmBostonAccess.isPair(report.sites))savedComparison=report;
    }catch{/* The selected ordinary match is available even without a saved replay. */}
  }
  function displayComparison(item){
    const panel=el('curb-comparison'),table=el('comparison-table');
    panel.hidden=!(comparisonKey && item?.path && PalmBostonAccess.isPair(item.sites) && item.indices.join('-')===comparisonKey);
    if(panel.hidden)return null;
    const period=el('comparison-period'),report=savedComparison;
    table.hidden=true;
    period.textContent='A three-case replay is unavailable for this recording and match.';
    if(!report)return null;
    const origin=sites.get(item.sites[0]),destination=sites.get(item.sites[1]);
    const tracks=[origin.tracks[item.indices[0]],destination.tracks[item.indices[1]],destination.tracks[report.alternative]];
    if(!tracks.every((track,i)=>track && track.direction===item.direction &&
      String(track.source_key?.[1])===report.objectIds[i]))return null;
    const body=table.tBodies[0];body.replaceChildren();
    for(const result of report.results){
      const row=body.insertRow();
      const scenario=result.name==='Unmatched'?'Leave unmatched':'Match to '+result.name+' · '+report.objectIds[result.name==='A'?1:2];
      for(const text of [scenario,result.entries,result.traversals,result.meanDelay.toFixed(4)])row.insertCell().textContent=text;
    }
    table.hidden=false;
    period.textContent=clock(report.from)+'–'+clock(report.to)+' (America/New_York). Each case changes only this departure.';
    return {ids:report.objectIds.slice(1),rivalFlank:flank(destination,tracks[2],false)};
  }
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
  let supportedBlocks=null;
  function showSpeedEvidence(path){
    if(UncertainConnections.qualifiesForPromotion(path,supportedBlocks)){
      path.review.tier='stronger';
      path.review.speedPromoted=true;
    }
  }
  function speedDetails(path){
    const test=path.review.endpointSpeed;
    if(!test)return '';
    const times=test.predictedSeconds==null?'':', speed-implied '+test.predictedSeconds.toFixed(2)+' s versus '+path.review.elapsedSeconds.toFixed(2)+' s elapsed';
    const margins=test.rivalMargins.map(x=>x==null?'no rival':x.toFixed(2)).join(' / ');
    let note=' Endpoint speeds '+test.departureMps.toFixed(1)+' → '+test.arrivalMps.toFixed(1)+' m/s'+times+'. Rival score margins (departure / arrival) '+margins+'.';
    if(path.review.speedPromoted)return ' Promoted from ambiguous by the endpoint-speed test.'+note;
    if(path.review.tier==='stronger')return ' Higher-evidence before the speed test.'+note;
    const reason={access:'Mapped-access evidence prevents promotion.',prior_evidence:'Earlier fit, class, size or rival checks limit the evidence.',
      flank_or_duration:'Flank quality, speed or gap duration falls outside the test limits.',speed_agreement:'Endpoint speeds or travel time disagree.',
      rivals:'Speeds do not separate this pair from rivals on the tested clock offsets, or there is no rival to compare.',
      passes:'This peak and direction or block has insufficient validation support.'};
    return note+' '+(!supportedBlocks?'Speed validation is unavailable for this recording.':(reason[test.reason]||'No speed promotion.'));
  }
  function select(zoom=false) {
    const value=el('curb-item').value;
    selected=value===''?null:visible[Number(value)];
    focusedMatch=selected?.path||null;
    overlapExample=selected?.overlap||null;
    el('curb-inspect').disabled=!selected;
    const detail=el('curb-detail');
    const comparison=displayComparison(selected);
  const active=el('curb-pair').value===block(PalmBostonAccess.ids) && el('direction').value==='eastbound' &&
    el('uncertain-layer').checked && ['vehicles','all'].includes(el('objects').value);
  const pins=PalmBostonAccess.display(active,visible,selected);
    if(!selected) {
      detail.textContent='';
      post({summaries,pins,speedOnly:el('curb-scope').value==='speed',speedReady:!!supportedBlocks,direction:el('direction').value});
    } else {
      const item=selected, info=item.path?.review;
      const flanks=item.sites.map((id,i)=>flank(sites.get(id),sites.get(id).tracks[item.indices[i]],i===0));
      const exposure={clear:'',near_mouth:' A mapped entry or exit is near the gap.',unknown:' Mouth location is uncertain.'};
      detail.textContent=info
        ? tierName(item.tier)+' · '+info.distanceMeters.toFixed(1)+' m in '+info.elapsedSeconds.toFixed(1)+' s · '+
          (info.margin==null?'no competing candidate':'rival margin '+info.margin.toFixed(2))+'.'+exposure[info.accessExposure]+' Identity unverified.'
        : 'Co-observed for '+(item.end-item.start).toFixed(1)+' s. Identity unverified.';
      if(item.path){
        detail.textContent+=speedDetails(item.path);
        const range=WestboundMotion.estimatedPositions(item.path.points,item.direction);
        if(range){
          const [low,high]=range.at((range.start+range.end)/2);
          detail.textContent+=' If these tracks belong to one vehicle, the shaded position range halfway through the gap is '+
            low.toFixed(1)+'–'+high.toFixed(1)+' m along the corridor (width '+(high-low).toFixed(1)+' m).';
          detail.textContent+=range.padding?' Includes a local-track allowance of up to '+range.padding.toFixed(1)+' m per side.':' Based on motion limits only.';
        }else detail.textContent+=' Position range unavailable for these endpoints.';
      }
      if(flanks.some(f=>!f.length))detail.textContent+=' Geographic flank data are incomplete.';
      post({summaries,pins,speedOnly:el('curb-scope').value==='speed',speedReady:!!supportedBlocks,direction:el('direction').value,item:{sites:item.sites,names:item.sites.map(siteName),
        flanks,comparison,tier:item.tier,speedPromoted:Boolean(item.path?.review.speedPromoted),clock:clock(data.start+item.start),overlap:Boolean(item.overlap)}});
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
      if(!group||i.direction!==direction||(tier!=='all'&&i.tier!==tier)||(scope==='speed'&&!i.path?.review.speedPromoted)||(scope==='new'&&!i.added)||(scope==='west'&&!i.priorWest))return false;
      group[i.tier]++; return true;
    });
    matches=visible.filter(i=>i.path).map(i=>i.path);
    summaries=[...counts.values()].filter(g=>g.stronger+g.ambiguous+g.overlap);
    const total=t=>summaries.reduce((n,g)=>n+g[t],0);
    el('curb-counts').textContent=total('stronger')+' higher-evidence · '+total('ambiguous')+' ambiguous · '+total('overlap')+' co-observed'+(scope==='speed'?' · promoted by endpoint speeds':'');
    if(scope==='speed'&&!supportedBlocks)el('curb-counts').textContent='Endpoint-speed validation unavailable for this recording.';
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
  function update(result,support) {
    links=result.links;
    PalmBostonAccess.attach(result,data,sourceLayers,frozenId);
    supportedBlocks=UncertainConnections.speedSupport(support,frozenId,data.version);
    for(const p of result.paths)showSpeedEvidence(p);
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
    const query=new URLSearchParams(location.search);
    if(query.get('review')==='speed'){
      const direction=query.get('direction')==='westbound'?'westbound':'eastbound';
      el('direction').value=direction;el('curb-scope').value='speed';el('curb-review').open=true;
      const n=Number(query.get('speedMatch'));
      const chosen=Number.isSafeInteger(n)&&n>0?items.filter(i=>i.direction===direction&&i.path?.review.speedPromoted)[n-1]:null;
      choosePair(chosen?block(chosen.sites):'');
      if(chosen){el('curb-item').value=String(visible.indexOf(chosen));select(true);}
    }else if(query.get('block')==='palm-boston'){
      el('direction').value='eastbound';el('curb-review').open=true;
      choosePair(block(PalmBostonAccess.ids));
      const match=query.get('match');
      if(match){
        const index=visible.findIndex(item=>item.path && item.indices.join('-')===match);
        if(index>=0){el('curb-item').value=String(index);select(true);}
      }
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
  return {loadComparison,update, paths:()=>matches, filter, clear:()=>post({summaries:[]}),
    sitesChanged:()=>{el('curb-pair').value='';filter();}};
})();
