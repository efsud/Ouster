'use strict';
// Keep the live and analytical components intact; arrange them as the supplied
// slide, with the full viewport devoted to the map, phase cards and trajectories.
const workspaceMain=document.querySelector('body > main');
const workspaceLive=document.getElementById('live');
const workspaceMenu=document.querySelector('.sidebar');
workspaceMenu.id='workspace-menu';workspaceMenu.hidden=true;
const workspaceTop=document.createElement('div');workspaceTop.className='workspace-topbar';
const workspaceBrandBox=document.createElement('div');workspaceBrandBox.className='workspace-brand-box';
const workspaceBrand=document.querySelector('.brand');
workspaceBrand.setAttribute('href','#workspace-menu');workspaceBrand.setAttribute('role','button');
workspaceBrand.setAttribute('aria-label','Ouster workspace menu');workspaceBrand.setAttribute('aria-expanded','false');
workspaceBrand.setAttribute('aria-controls','workspace-menu');
workspaceBrandBox.append(workspaceBrand,document.getElementById('approximate-objects').closest('label'));
const workspaceRotation=document.getElementById('preview-rotation').closest('label');workspaceRotation.classList.add('workspace-rotation');
const workspaceRegion=document.getElementById('region').closest('.select-wrap');workspaceRegion.classList.add('workspace-network');
workspaceTop.append(workspaceBrandBox,workspaceRotation,workspaceRegion);
document.body.insertBefore(workspaceTop,workspaceMenu);
function closeWorkspaceMenu(){workspaceMenu.hidden=true;workspaceBrand.setAttribute('aria-expanded','false');}
workspaceBrand.addEventListener('click',event=>{event.preventDefault();workspaceMenu.hidden=!workspaceMenu.hidden;workspaceBrand.setAttribute('aria-expanded',String(!workspaceMenu.hidden));});
workspaceBrand.addEventListener('keydown',event=>{if(event.key===' '){event.preventDefault();workspaceBrand.click();}});
document.addEventListener('click',event=>{if(!workspaceMenu.contains(event.target)&&!workspaceBrand.contains(event.target))closeWorkspaceMenu();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeWorkspaceMenu();});
document.querySelectorAll('[data-tab]').forEach(button=>button.addEventListener('click',()=>{
 document.body.dataset.view=button.dataset.tab;closeWorkspaceMenu();
 if(workspaceDialog.open)workspaceDialog.close();
 if(button.dataset.tab==='live')requestAnimationFrame(()=>map?.invalidateSize());
}));

const workspaceLeft=document.createElement('div');workspaceLeft.className='workspace-left';
const workspaceNetwork=document.querySelector('.network-grid');
const workspacePhases=document.getElementById('live-phase-panel');
const workspacePhaseHead=document.createElement('div');workspacePhaseHead.className='workspace-phase-head';
workspacePhaseHead.append(document.getElementById('live-phase-title'));
const workspaceDetailsButton=document.createElement('button');workspaceDetailsButton.type='button';workspaceDetailsButton.className='workspace-details-button';workspaceDetailsButton.textContent='Details';
workspaceDetailsButton.setAttribute('aria-label','Open sensor and phase details');workspacePhaseHead.append(workspaceDetailsButton);
workspacePhases.prepend(workspacePhaseHead);
workspaceLeft.append(workspaceNetwork,workspacePhases);

const workspaceHistory=document.createElement('article');workspaceHistory.className='workspace-history';
workspaceHistory.setAttribute('aria-label','Corridor trajectory figures');
const workspaceFrame=document.createElement('iframe');workspaceFrame.id='workspace-trajectories';workspaceFrame.title='Florida corridor trajectories';
const kpiLink=document.createElement('a');
kpiLink.className='florida-kpi-link';kpiLink.href='/florida-kpis.html';kpiLink.target='_blank';kpiLink.rel='noopener';
kpiLink.textContent='Florida corridor KPIs ↗';workspaceHistory.append(kpiLink,workspaceFrame);
// Diagnostics and existing KPI tools remain reachable, but do not displace the
// panels shown in the reference. They retain their original IDs and handlers.
const workspaceDialog=document.createElement('dialog');workspaceDialog.id='workspace-details';
workspaceDialog.setAttribute('aria-labelledby','workspace-details-heading');
const workspaceDialogHead=document.createElement('div');workspaceDialogHead.className='workspace-dialog-head';
const workspaceDialogTitle=document.createElement('h2');workspaceDialogTitle.id='workspace-details-heading';workspaceDialogTitle.textContent='Sensor & phase details';
const workspaceClose=document.createElement('button');workspaceClose.type='button';workspaceClose.textContent='Close';workspaceClose.className='secondary';
workspaceDialogHead.append(workspaceDialogTitle,workspaceClose);workspaceDialog.append(workspaceDialogHead);
workspaceDetailsButton.onclick=()=>workspaceDialog.showModal();workspaceClose.onclick=()=>workspaceDialog.close();
for(const item of [...workspaceLive.children]){
 if(item.classList.contains('section-intro')||item.classList.contains('filters'))item.hidden=true;
 workspaceDialog.append(item);
}
for(const item of [...workspacePhases.children]){
 if(item.tagName==='DETAILS'||item.id==='phase-direction-evidence'||(item.tagName==='P'&&item.id!=='live-phase-health'))workspaceDialog.append(item);
}
workspaceDialog.append(workspaceNetwork.querySelector('.map-footer'));
workspaceDialog.prepend(document.getElementById('global-notice'));
workspaceLive.append(workspaceLeft,workspaceHistory);
document.body.append(workspaceDialog);
const originalHeader=workspaceMain.querySelector(':scope > header');originalHeader.classList.add('workspace-original-header');

const peakCodes={am:'20261113T140000Z',pm:'20261113T230000Z'};
const recordings={...peakCodes,study:'20261124T194525Z',rolling:'rolling'};
const initialQuery=new URLSearchParams(location.search);
let oldWestLink=!initialQuery.has('peak') && ['am','pm'].includes(initialQuery.get('westboundPeak'));
const requested=initialQuery.get('peak') || (oldWestLink && initialQuery.get('westboundPeak'));
let recording=Object.hasOwn(recordings,requested)?requested:'rolling';
let historicalLayer=null,historicalCaption=null,lastHistoricalView=null;
function clearHistoricalLayer(){
 document.body.classList.remove('show-match-comparison');
 if(historicalLayer){historicalLayer.remove();historicalLayer=null;}
 if(historicalCaption){historicalCaption.remove();historicalCaption=null;}
}
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
function mapText(text){
 const span=document.createElement('span');span.textContent=text;return span;
}
function archiveCaption(text){
 historicalCaption=L.control({position:'bottomleft'});
 historicalCaption.onAdd=()=>{
  const caption=L.DomUtil.create('div','westbound-archive-label');
  caption.textContent=text;return caption;
 };
 historicalCaption.addTo(map);
}
function displayMatches(message){
 clearHistoricalLayer();
 if(!map)return;
 if(!message.summaries?.length && !message.pins?.length){
  if(message.speedOnly)archiveCaption('Nov 13 · '+(recording==='am'?'7–9 AM':'4–6 PM')+' EST · '+message.direction+(message.speedReady?' · 0 endpoint-speed promotions in this selection':' · endpoint-speed validation unavailable'));
  return;
 }
 const item=message.item, direction=message.direction, bounds=L.latLngBounds([]);
 const comparing=Boolean(item?.comparison);
 document.body.classList.toggle('show-match-comparison',comparing);
 const focus=(comparing?item.comparison.ids.join('-'):'')+'|'+recording+'|'+direction+'|'+message.summaries.map(g=>g.sites.join()).join('/');
 historicalLayer=L.layerGroup().addTo(map);
 for(const group of message.summaries){
  if(!group.origins?.every(validPoint)||group.origins.length!==2)continue;
  group.origins.forEach(p=>bounds.extend(p));
  if(item && group.sites.join()===item.sites.join() && item.flanks.every(f=>f.length))continue;
  const [a,b]=group.origins,center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const chip=document.createElement('span');chip.className='block-match-totals';
  for(const [tier,desc] of [['stronger','higher evidence'],['ambiguous','ambiguous'],['overlap','co-observed']]){
   if(!group[tier])continue;
   const n=mapText(String(group[tier]));n.className=tier;n.title=desc;chip.append(n);
  }
  const title=group.names.join(' → ')+' · '+direction+' · '+(message.speedOnly?group.stronger+' promoted by endpoint speeds':group.stronger+' higher-evidence, '+group.ambiguous+' ambiguous, '+group.overlap+' co-observed');
  L.marker(center,{icon:L.divIcon({html:chip,className:'block-match-marker',iconSize:null}),title,alt:title})
   .bindTooltip(mapText(title)).on('click',()=>workspaceFrame.contentWindow.postMessage({type:'sr436-inspect-block',
     capture:message.capture,block:group.sites.slice().sort().join('|')},location.origin)).addTo(historicalLayer);
 }
 const period=recording==='am'?'7–9 AM':'4–6 PM';
 let caption='Nov 13 · '+period+' EST · '+direction+' · teal higher evidence · gray ambiguous · blue-gray co-observed';
 if(message.speedOnly)caption='Nov 13 · '+period+' EST · '+direction+' · promoted by endpoint speeds';
 if(item){
  const [a,b]=item.flanks, tier=item.speedPromoted?'Higher evidence · endpoint speeds':item.tier==='stronger'?'Higher evidence':item.overlap?'Co-observed':'Ambiguous';
  const color=item.tier==='stronger'?'#007c75':item.overlap?'#536c76':'#666666';
  const title='Nov 13 '+item.clock+' EST · '+tier+' · identity unverified';
  caption='Nov 13 · '+item.clock+' EST · '+item.names.join(' → ')+' · '+tier;
  for(const [part,i] of [[a,0],[b,1]]){
   if((i===1 && item.comparison) || !part.length||part.length>64||!part.every(validPoint))continue;
   for(const p of part)bounds.extend(p);
   L.polyline(part,{color,weight:6,opacity:.95}).bindTooltip(mapText(title+' · '+item.names[i]+' observed')).addTo(historicalLayer);
   L.circleMarker(i?part[0]:part.at(-1),{radius:5,color,fillColor:'white',fillOpacity:1,weight:3})
    .bindTooltip(mapText(item.names[i]+(i?' arrival':' departure'))).addTo(historicalLayer);
  }
  if(item.comparison && b.length){
   const other=item.comparison.rivalFlank;
   const arrivals=[
    {label:'A',points:b,color:'#226a8a',direction:'bottom',id:item.comparison.ids[0]},
    {label:'B',points:other,color:'#b45120',direction:'top',id:item.comparison.ids[1]}
   ];
   for(const car of arrivals){
    if(!car.points.length || car.points.length>64 || !car.points.every(validPoint))continue;
    car.points.forEach(p=>bounds.extend(p));
    const label='Car '+car.label+' · Boston track '+car.id;
    L.polyline(car.points,{color:car.color,weight:5})
     .bindTooltip(mapText(label+' · observed')).addTo(historicalLayer);
    L.circleMarker(car.points[0],{radius:4,color:car.color,weight:2,fillColor:'white',fillOpacity:1})
     .bindTooltip(mapText('Car '+car.label),{permanent:true,direction:car.direction})
     .bindPopup(mapText(label+' · first sampled position')).addTo(historicalLayer);
   }
   caption='Nov 13 · '+item.clock+' EST · Gray dashed gap to A';
  }
  if(a.length && b.length && !item.overlap)L.polyline([a.at(-1),b[0]],{color,weight:4,dashArray:'6 6'})
   .bindTooltip(mapText(title+' · schematic gap')).addTo(historicalLayer);
 }
 if(message.pins?.length){
  const statusNames={through:'Observed through',partial:'Partial view',turn_like:'Possible turn',unseen:'Unseen',inventory:'Mapped access'};
  for(const pin of message.pins){
   if(!validPoint(pin.point)||!statusNames[pin.status])continue;
   bounds.extend(pin.point);
   const title=pin.title+' · '+statusNames[pin.status], label=mapText(String(pin.number));
   label.className='access-number '+pin.status;
   const popup=document.createElement('div');popup.append(mapText(title),document.createElement('br'),mapText(pin.description));
   L.marker(pin.point,{title,alt:title,icon:L.divIcon({html:label,className:'palm-access-marker',iconSize:[20,20],iconAnchor:[10,10]})})
    .bindTooltip(mapText(title)).bindPopup(popup).addTo(historicalLayer);
  }
  if(!item)caption='Nov 13 · '+period+' EST · Palm Springs → Boston · '+(message.summaries[0]?.stronger||0)+' higher-evidence · numbered accesses';
 }
 archiveCaption(caption);
 const focusBounds=comparing?L.latLngBounds([...item.flanks[1],...item.comparison.rivalFlank]):bounds;
 if(focusBounds.isValid() && focus!==lastHistoricalView){
  map.invalidateSize({pan:false});
  map.fitBounds(focusBounds,{padding:[32,40],maxZoom:comparing?20:18,animate:false});
  if(comparing && location.hash==='#map' && window.matchMedia('(max-width:620px)').matches)window.scrollTo(0,0);
 }
 lastHistoricalView=focus;
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin||event.source!==workspaceFrame.contentWindow||
    document.getElementById('region').value!=='Florida'||state.publicLive)return;
 const msg=event.data;
 if(msg?.type==='sr436-select-recording'){
  const next=Object.keys(recordings).find(k=>recordings[k]===msg.capture);
  if(!next)return;
  const url=new URL(location.href);url.searchParams.delete('westboundPeak');url.searchParams.set('region','Florida');
  if(next!==recording){
   for(const field of ['match','compare']){url.searchParams.delete(field);initialQuery.delete(field);}
  }
  recording=next;oldWestLink=false;
  if(next==='rolling')url.searchParams.delete('peak');else url.searchParams.set('peak',next);
  history.replaceState(null,'',url);syncWorkspaceFigures();
 } else if(msg?.type==='sr436-match-review' && peakCodes[recording]===msg.capture)displayMatches(msg);
});
function syncWorkspaceFigures(){
 const region=document.getElementById('region').value,available=region==='Florida'&&!state.publicLive;
 kpiLink.hidden=!available;
 if(state.publicLive){clearHistoricalLayer();workspaceFrame.removeAttribute('src');return;}
 let url=region==='Florida'?'/florida_rolling.html?embed=workspace&between=1':'/finch_rolling.html?embed=workspace&between=1';
 if(available && recording!=='rolling')url+='&frozen='+recordings[recording]+(oldWestLink?'&westbound=1':peakCodes[recording] && initialQuery.get('block')==='palm-boston'?'&block=palm-boston':'');
 // Fragment indices refer to the frozen recording in the incoming link.
 const match=initialQuery.get('match');
 if(available && peakCodes[recording] && recording===requested && initialQuery.get('block')==='palm-boston' &&
    /^\d+-\d+$/.test(match||'')){
  url+='&match='+match;
  if(initialQuery.get('compare')==='1')url+='&compare=1';
 }
 if(available&&peakCodes[recording]&&initialQuery.get('review')==='speed'){
  url+='&review=speed&direction='+(initialQuery.get('direction')==='westbound'?'westbound':'eastbound');
  const n=Number(initialQuery.get('speedMatch'));
  if(Number.isSafeInteger(n)&&n>0)url+='&speedMatch='+n;
 }
 if(workspaceFrame.getAttribute('src')!==url){
  clearHistoricalLayer();lastHistoricalView=null;workspaceFrame.src=url;
 }
 workspaceFrame.title=available && peakCodes[recording]?'Recorded SR-436 corridor trajectories':
  region==='Florida'?'Florida corridor trajectories':'Toronto Finch corridor trajectories';
}

document.addEventListener('dashboard:networkchange',syncWorkspaceFigures);
document.getElementById('region').addEventListener('change',syncWorkspaceFigures);
if(new URLSearchParams(location.search).get('region')==='Florida')document.getElementById('region').value='Florida';
syncWorkspaceFigures();
const workspaceResize=new ResizeObserver(()=>{if(typeof map!=='undefined')map?.invalidateSize({pan:true,animate:false});});
workspaceResize.observe(document.getElementById('map'));
