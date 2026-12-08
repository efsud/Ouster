'use strict';
(()=>{
 const metrics={
  control:['Control delay','s/vehicle','Circles show delay over the 60 m approach. Lines show excess travel time across the block, which can include delay from sources other than the signal.'],
  stopped:['Stopped delay','s/vehicle','Mean time at or below 2.5 m/s on complete traversals of the approach or block.'],
  queue:['Visible queue','m','95th percentile of the visible queue within 60 m of the virtual stop line.'],
  aog:['Arrivals on green','%','Share of classified through arrivals encountering green at the selected evaluation point.'],
  split:['Split failure','%','Share of complete cycles with a visible queue remaining at green end.'],
  volume:['Approach volume','veh/h','Circles count approach entries. Lines count trips traced across the complete block per hour.'],
  discharge:['Queue discharge','veh/green lane-h','Detected queued departures per covered lane-hour of green.']
 };
 const files={stream:'hour',stream5:'live-map',signal:'signal-hour',live:'hour',full:'full-hour',replay:'replay-hour',audited:'audited-hour'};
 const warm=['#f9dfb0','#f2b76f','#e68b51','#ce6340','#ac4140','#7b2734'];
 const cool=['#c7e4db','#93cdbf','#65ad9d','#408e82','#286d64','#164c49'];
 const $=id=>document.getElementById(id), e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const qs=new URLSearchParams(location.search);
 const select=(id,value)=>{if(Array.from($(id).options).some(o=>o.value===value))$(id).value=value;};
 select('window',qs.get('window'));select('direction',qs.get('direction'));select('arrival',qs.get('metric'));
 $('inclusive').checked=qs.get('mode')!=='observed';
 const requested=qs.get('metric');
 let metric=Object.hasOwn(metrics,requested)?requested:['upstreamAog','pairedStopAog'].includes(requested)?'aog':'control';
 let pin=qs.has('end')&&qs.has('generation')?[Number(qs.get('end')),Number(qs.get('generation'))]:null;
 let product=null,geometry=null,requestId=0,shownSlot=null,periodStart=null;
 const dateFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'});
 const timeFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const clock=t=>timeFormat.format(t*1000),fmt=n=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:1}):'—';
 const mode=()=>$('inclusive').checked?'inclusive':'observed';
 const nodeLabel=s=>s.name.split(' &')[0].replace(' (Altamonte Mall)','');
 const directions=['eastbound','westbound'];
 const names={eastbound:'Eastbound',westbound:'Westbound'};
 const views={};
 let initialBin=qs.get('bin');
 let livePeriod=qs.get('period')==='5m'?'5m':'-1';
 for(const direction of directions){
  const target=$('atlas-'+direction);
  const map=L.map(target,{zoomSnap:.25,zoomAnimation:false,fadeAnimation:false,scrollWheelZoom:false,minZoom:12,maxZoom:19}).setView([28.663,-81.378],16);
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
  L.control.scale({imperial:false}).addTo(map);
  const view={map,marks:L.layerGroup().addTo(map),roads:L.layerGroup().addTo(map),target,selected:null,firstFit:true};
  views[direction]=view;
  map.on('popupclose',()=>{view.selected=null;});
  new ResizeObserver(()=>{
   if(target.clientWidth){
    map.invalidateSize({pan:false});
    if(view.firstFit)fitView(view);
   }
  }).observe(target);
 }
 function loc(s){const o=product?.sites?.find(x=>x.id===s.id)?.origin;return Number.isFinite(o?.lat)&&Number.isFinite(o?.lng)?[o.lat,o.lng]:[s.lat,s.lng];}
 function fitView(view){
  if(!geometry||!view.target.clientWidth)return;
  view.map.invalidateSize({pan:false});
  view.map.fitBounds(geometry.sites.map(loc),{padding:[44,32],maxZoom:17,animate:false});
  view.firstFit=false;
 }
 function fit(){Object.values(views).forEach(fitView);}
 $('fit').onclick=fit;
 for(const [id,[label]] of Object.entries(metrics)){
  const b=e('button',label);b.type='button';b.dataset.metric=id;b.onclick=()=>{metric=id;render();};$('choices').append(b);
 }
 const selectPeriod=group=>product?.kind==='live-directional-heatmap'?group?.live:Number($('period').value)<0?group?.hour:group?.bins?.[Number($('period').value)];
 const linkMetric=()=>['control','stopped','volume'].includes(metric);
 function legacySite(id,key,scope){
  const p=selectPeriod(product?.modes?.[mode()]?.[scope]);if(!p)return null;
  const applies=r=>r.approach.split('|')[0]===id;
  if(key==='volume'){
   const turns=p.audit?.turns?.filter(applies);if(!turns?.length)return null;
   const entries=turns.reduce((n,r)=>n+r.left+r.right+r.straight+r.unknown,0);
   return {v:{volume:entries*(Number($('period').value)<0?1:12)},entries};
  }
  const fields={aog:['green','arrivals'],pairedStopAog:['pairedStopGreen','paired'],upstreamAog:['upstreamGreen','paired']}[key];
  if(!fields)return null;
  const rows=p.arrivalCounts?.filter(applies)||[];
  const sum=f=>rows.reduce((n,r)=>n+r[f],0),den=sum(fields[1]);
  return den?{v:{[key]:100*sum(fields[0])/den},arrivals:sum('arrivals'),pairedArrivals:sum('paired')}:null;
 }
 function support(p,key,block){
  if(!p||!Number.isFinite(p.v[key]))return 'No supported sample';
  if(block){
   const n=key==='control'?p.controlN:key==='stopped'?p.stoppedN:p.samples;
   return fmt(n)+' trips · '+fmt(p.estimated)+' of '+fmt(p.samples)+' complete trips used an estimate'+(p.used<p.expected?' · '+p.used+'/'+p.expected+' directions with trips':'');
  }
  const field={control:'controlN',stopped:'stoppedN',queue:'queueN',aog:'arrivals',pairedStopAog:'pairedArrivals',upstreamAog:'pairedArrivals',split:'cycles',volume:'entries',discharge:'laneGreen'}[key];
  const unit={control:'trips',stopped:'trips',queue:'approach-seconds',aog:'arrivals',pairedStopAog:'paired arrivals',upstreamAog:'paired arrivals',split:'cycles',volume:'entries',discharge:'green lane-seconds'}[key];
  let text=fmt(p[field])+' '+unit;
  if(p.expected>1&&p.used?.[key]<p.expected)text+=' · '+p.used[key]+'/'+p.expected+' directions';
  return text;
 }
 function scale(rows,colors){
  const nums=rows.map(r=>r.value).filter(Number.isFinite),min=Math.min(...nums),max=Math.max(...nums);
  return {min,max,colors,color:v=>!Number.isFinite(v)?'#e3e5df':colors[min===max?2:Math.min(colors.length-1,Math.floor(colors.length*(v-min)/(max-min)))]};
 }
 function keyItem(label,s){
  const box=e('div',null,'key-item');box.append(e('strong',label));
  if(!Number.isFinite(s.min))box.append(e('span','No data'));
  else{
   box.append(e('span',fmt(s.min)));const sw=e('span',null,'swatches');
   for(const c of s.min===s.max?[s.color(s.min)]:s.colors){const i=e('i');i.style.background=c;sw.append(i);}
   box.append(sw);if(s.max!==s.min)box.append(e('span',fmt(s.max)));
  }
  return box;
 }
 function showPopup(view,r){
  const popup=e('div',null,'hm-popup');
  popup.append(e('b',names[r.direction]+' · '+r.name),e('strong',Number.isFinite(r.value)?fmt(r.value)+' '+metrics[metric][1]:'Unavailable'),e('small',r.note));
  if(r.block)popup.append(e('small','From the upstream sensor origin to 70 m before the next origin in each travel direction.'));
  L.popup().setLatLng(r.pos).setContent(popup).openOn(view.map);view.selected=r.id;
 }
 function table(view,title,rows){
  const section=e('section',null,'data-block'),tbl=e('table'),head=tbl.createTHead().insertRow(),body=tbl.createTBody();
  section.append(e('h4',title),tbl);
  for(const name of ['Location',metrics[metric][1],'Sample']){const h=e('th',name);h.scope='col';head.append(h);}
  for(const r of rows){
   const tr=body.insertRow(),b=e('button',r.name);b.type='button';b.onclick=()=>{showPopup(view,r);view.target.scrollIntoView({block:'nearest'});};
   tr.insertCell().append(b);tr.insertCell().textContent=fmt(r.value);tr.insertCell().textContent=r.note;
  }
  return section;
 }
 function directionalRows(scope,key){
  const layer=product?.spatial?.[mode()], sites=geometry.sites, list=sites.map((s,i)=>{
   const p=selectPeriod(layer?.sites[s.id]?.[scope])||legacySite(s.id,key,scope);
   return {id:s.id,direction:scope,name:nodeLabel(s),pos:loc(s),value:p?.v[key],note:support(p,key,false),i};
  });
  const links=sites.slice(1).map((to,i)=>{
   const from=sites[i],id=from.id+'|'+to.id;
   const data=layer?.blocks.find(b=>b.from===from.id&&b.to===to.id);
   const line=geometry.links[id]?.[scope]||[loc(from),loc(to)],p=selectPeriod(data?.scopes[scope]);
   const ordered=scope==='westbound'?[to,from]:[from,to];
   return {id,block:true,direction:scope,name:ordered.map(nodeLabel).join(' → '),line,
    pos:line[Math.floor(line.length/2)],value:p?.v[key],note:support(p,key,true)};
  });
  return {list,links};
 }
 function draw(scope,rows,a,b){
  const view=views[scope],{map,marks}=view,{list,links}=rows;
  const reopen=view.selected;map.closePopup();marks.clearLayers();
  for(const r of links){
   const on=linkMetric()&&Number.isFinite(r.value);
   L.polyline(r.line,{color:on?'#fff':'#87968d',weight:on?11:2,opacity:on?.95:.6,dashArray:on?null:'4 6',interactive:false}).addTo(marks);
   if(linkMetric()){
    const path=L.polyline(r.line,{color:on?b.color(r.value):'#8a9891',weight:on?7:5,opacity:on?1:.35,dashArray:on?null:'4 6'}).addTo(marks);
    path.on('click',()=>showPopup(view,r));
    if(on){
     path.bindTooltip(fmt(r.value),{permanent:true,direction:'center',className:'hm-block-value'});
    }else{
     path.bindTooltip(r.name+' · No supported sample');
    }
   }
  }
  for(const r of list){
   const ok=Number.isFinite(r.value);
   const m=L.circleMarker(r.pos,{radius:9,weight:2,color:ok?'#5d4130':'#727e76',fillColor:a.color(r.value),fillOpacity:1,dashArray:ok?null:'2 3'}).addTo(marks);
   const label=e('div');label.append(e('span',r.name),e('b',fmt(r.value)));
   m.bindTooltip(label,{permanent:true,direction:r.i%2?'bottom':'top',offset:[0,r.i%2?10:-10],className:'hm-label'});m.on('click',()=>showPopup(view,r));
  }
  if(view.firstFit)fitView(view);
  if(reopen){const row=[...list,...(linkMetric()?links:[])].find(r=>r.id===reopen);if(row)showPopup(view,row);}
  const count=rows=>rows.filter(r=>Number.isFinite(r.value)).length;
  $('coverage-'+scope).textContent=count(list)+' of '+list.length+' intersections'+(linkMetric()?' · '+count(links)+' of '+links.length+' blocks':'')+' with a value';
  const panel=e('section',null,'direction-values');
  const ordered=rows=>scope==='westbound'?rows.slice().reverse():rows;
  panel.append(e('h3',names[scope]),table(view,'Intersections',ordered(list)));
  if(linkMetric())panel.append(table(view,'Between intersections',ordered(links)));
  return panel;
 }
 function render(){
  const focus=$('direction').value,key=metric==='aog'?$('arrival').value:metric;
  $('arrival-options').hidden=metric!=='aog';
  for(const b of $('choices').children)b.setAttribute('aria-pressed',String(b.dataset.metric===metric));
  $('metric-title').textContent=metrics[metric][0]+' · '+metrics[metric][1];$('definition').textContent=metrics[metric][2];
  $('maps').classList.toggle('one-direction',focus!=='corridor');
  $('values').classList.toggle('one-direction',focus!=='corridor');
  for(const scope of directions)$('panel-'+scope).hidden=focus!=='corridor'&&focus!==scope;
  if(!geometry)return;
  const rows=Object.fromEntries(directions.map(d=>[d,directionalRows(d,key)]));
  const a=scale(directions.flatMap(d=>rows[d].list),warm),b=scale(directions.flatMap(d=>rows[d].links),cool);
  $('values').replaceChildren(...directions.filter(d=>!$('panel-'+d).hidden).map(d=>draw(d,rows[d],a,b)));
  const empty=e('span',null,'key-item');empty.append(e('i',null,'empty-dot'),e('span','Unavailable'));
  $('legend').replaceChildren(keyItem('Intersections',a));if(linkMetric())$('legend').append(keyItem('Blocks',b));$('legend').append(empty);
  $('notice').textContent=!product?'Waiting for data for this window.':!product.spatial?'This older recording retains selected intersection counts. Other spatial values are unavailable.':linkMetric()?'Both maps share the same scales. Lines summarize complete block traversals. Cross-sensor identities are estimated.':'Both maps share the same intersection scale. This KPI is measured at intersection approaches.';
 }
 function valid(d,slot){
  if(!Number.isFinite(d?.start)||!Number.isFinite(d.end)||!Array.isArray(d.token))return false;
  if(slot==='stream5')return d.kind==='live-directional-heatmap'&&d.end-d.start===300&&d.spatial?.inclusive?.sites&&d.spatial?.observed?.sites;
  if(slot==='stream'&&(!d.spatial?.inclusive?.sites||!d.spatial?.observed?.sites))return false;
  return Math.abs(d.end-d.start-3600)<.01&&d.modes?.inclusive?.corridor?.bins?.length===12&&d.modes?.observed?.corridor?.bins?.length===12;
 }
 function matches(d){return !pin||(d?.token?.[0]===pin[0]&&d?.token?.[1]===pin[1]);}
 function status(note,state){
  $('fresh').textContent=note;$('fresh').dataset.state=state;
 }
 function show(p){
  product=p;
  const stream=$('window').value==='stream';
  const rangeId=[$('window').value,p?.start].join('|');
  if(periodStart!==rangeId){
   const period=$('period');
   if(stream){
    period.replaceChildren(new Option('Last hour','-1'),new Option('Last five minutes','5m'));
    period.value=livePeriod;
   }else{
    const prev=period.value;
    period.replaceChildren(new Option('Full hour','-1'));
    if(p)for(let i=0;i<12;i++)period.add(new Option(clock(p.start+i*300)+'–'+clock(p.start+(i+1)*300),String(i)));
    select('period',p&&initialBin!==null?initialBin:prev);
   }
   if(p)initialBin=null;
   periodStart=rangeId;
  }
  $('follow').hidden=stream;
  $('time').textContent=p?dateFormat.format(p.start*1000)+' · '+clock(p.start)+'–'+(dateFormat.format(p.end*1000)!==dateFormat.format(p.start*1000)?dateFormat.format(p.end*1000)+' · ':'')+clock(p.end):(stream?'Waiting for live recording':'Recording unavailable');
  render();
 }
 function freshness(slot,p){
  if(pin){status('Pinned to the selected KPI figure','pinned');return;}
  const age=Math.max(0,Math.floor(Date.now()/1000-p.end));
  if(slot==='stream'||slot==='stream5'){
   const lag=age<60?age+' s':Math.floor(age/60)+' min';
   const delayed=age>(slot==='stream5'?150:900);
   status((delayed?'Delayed':'Live')+' · window ended '+lag+' ago · checks every 10 s',delayed?'delayed':'live');
  }else{
   status(slot==='audited'||slot==='replay'?'Archived recording':'Published hour · ended '+Math.floor(age/60)+' min ago','saved');
  }
 }
 async function refresh(){
  const id=++requestId,source=$('window').value;
  const slot=source==='stream'&&livePeriod==='5m'?'stream5':source;
  if(shownSlot!==slot){shownSlot=slot;show(null);status('Loading recording…','pending');}
  try{
   let p=null;
   if(pin){try{const cached=JSON.parse(sessionStorage.getItem('sr436-map-hour'));if(valid(cached,slot)&&matches(cached))p=cached;}catch{}}
   if(!p){const res=await fetch('/florida-kpi-'+files[slot]+'.json',{cache:'no-store'});if(!res.ok)throw Error();p=await res.json();}
   if(id!==requestId)return;
   if(!valid(p,slot))throw Error();
   if(!matches(p)){show(null);status('The selected KPI recording has advanced.','pinned');return;}
   if(product?.token?.join('|')!==p.token.join('|')||product?.schemaVersion!==p.schemaVersion)show(p);
   freshness(slot,p);
  }catch{
   if(id!==requestId)return;
   const lag=product?' · last window ended '+Math.max(0,Math.floor((Date.now()/1000-product.end)/60))+' min ago':'';
   status('Update unavailable'+lag+' · retrying','delayed');
  }
 }
 function changeWindow(){
  pin=null;initialBin=null;
  const url=new URL(location.href);
  for(const key of ['end','generation','bin'])url.searchParams.delete(key);
  url.searchParams.set('window',$('window').value);
  if($('window').value==='stream'&&livePeriod==='5m')url.searchParams.set('period','5m');
  else url.searchParams.delete('period');
  history.replaceState(null,'',url);
  refresh();
 }
 $('window').onchange=changeWindow;
 $('follow').onclick=()=>{$('window').value='stream';changeWindow();};
 $('direction').onchange=()=>{render();fit();};
 $('period').onchange=()=>{
  if($('window').value!=='stream'){render();return;}
  livePeriod=$('period').value;
  changeWindow();
 };
 for(const id of ['inclusive','arrival'])$(id).onchange=render;
 fetch('/sr436-heatmap-roads.json').then(r=>{if(!r.ok)throw Error();return r.json();}).then(g=>{
  geometry=g;
  for(const view of Object.values(views)){
   for(const [type,points] of g.roads)L.polyline(points,{color:type==='local'?'#d6dcd3':type==='arterial'?'#fdfcf3':'#c7cec3',weight:type==='local'?1.4:type==='arterial'?4:2.3,interactive:false}).addTo(view.roads);
  }
  render();
 }).catch(()=>{$('notice').textContent='Local road map unavailable. Reload to retry.';});
 render();refresh();
 let ticks=0;
 setInterval(()=>{ticks++;if(!document.hidden&&($('window').value==='stream'||ticks%3===0))refresh();},10000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
})();
