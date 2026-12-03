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
workspaceHistory.append(workspaceFrame);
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
const westPeak=document.getElementById('westbound-peak');
const requestedPeak=new URLSearchParams(location.search).get('westboundPeak');
if(Object.hasOwn(peakCodes,requestedPeak))westPeak.value=requestedPeak;
let historicalLayer=null,historicalCaption=null,lastCapture=null;
function clearHistoricalLayer(){
 if(historicalLayer){historicalLayer.remove();historicalLayer=null;}
 if(historicalCaption){historicalCaption.remove();historicalCaption=null;}
}
window.addEventListener('message',event=>{
 if(event.origin!==location.origin || event.source!==workspaceFrame.contentWindow ||
    event.data?.type!=='sr436-westbound-review' || document.getElementById('region').value!=='Florida' ||
    !westPeak.value || event.data.capture!==peakCodes[westPeak.value] || state.publicLive)return;
 clearHistoricalLayer();
 const item=event.data.item;
 if(!map||!item||!Array.isArray(item.flanks)||item.flanks.length!==2)return;
 const [a,b]=item.flanks;
 if(![a,b].every(part=>Array.isArray(part)&&part.length>=1&&part.length<=64&&part.every(
  p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))))return;
 const tier=item.tier==='stronger'?'Higher evidence':item.overlap?'Co-observed':'Ambiguous';
 const color=item.tier==='stronger'?'#007c75':'#7925a8';
 historicalLayer=L.layerGroup().addTo(map);
 const end=a.at(-1),start=b[0];
 const label=(text)=>{const el=document.createElement('span');el.textContent=text;return el;};
 const title='Nov 13 '+item.clock+' EST · '+tier+' · identity unverified';
 for(const [points,site] of [[a,'Renaissance'],[b,'Hattaway']]){
  L.polyline(points,{color,weight:6,opacity:.95}).bindTooltip(label(title+' · '+site+' recorded flank')).addTo(historicalLayer);
 }
 if(!item.overlap)L.polyline([end,start],{color,weight:4,dashArray:'6 6'}).bindTooltip(label(title+' · schematic connection')).addTo(historicalLayer);
 for(const [point,text] of [[end,'Renaissance departure'],[start,'Hattaway arrival']]){
  L.circleMarker(point,{radius:5,color,fillColor:'white',fillOpacity:1,weight:3}).bindTooltip(label(title+' · '+text)).addTo(historicalLayer);
 }
 const mid=[(end[0]+start[0])/2,(end[1]+start[1])/2];
 historicalCaption=L.control({position:'bottomleft'});
 historicalCaption.onAdd=()=>{
  const caption=L.DomUtil.create('div','westbound-archive-label');
  caption.textContent='Nov 13 · '+item.clock+' EST · '+tier;
  return caption;
 };
 historicalCaption.addTo(map);
 if(lastCapture!==event.data.capture || !map.getBounds().contains(mid)){
  const bounds=L.latLngBounds([...a,...b]);
  for(const site of state.sites.filter(s=>['OBC-AG-SA-C251068','OBC-AG-SA-C257223'].includes(s.id))){
   if(site.reference_location)bounds.extend([site.reference_location.lat,site.reference_location.lng]);
  }
  map.fitBounds(bounds,{padding:[18,22],maxZoom:18,animate:false});
 }
 lastCapture=event.data.capture;
});
function syncWorkspaceFigures(){
 const region=document.getElementById('region').value,available=region==='Florida'&&!state.publicLive;
 document.getElementById('westbound-peak-control').hidden=!available;
 if(!available || !westPeak.value){clearHistoricalLayer();lastCapture=null;}
 if(state.publicLive){workspaceFrame.removeAttribute('src');return;}
 let url=region==='Florida'?'/florida_rolling.html?embed=workspace&between=1':'/finch_rolling.html?embed=workspace&between=1';
 if(available&&westPeak.value)url+='&frozen='+peakCodes[westPeak.value]+'&westbound=1';
 if(workspaceFrame.getAttribute('src')!==url){clearHistoricalLayer();workspaceFrame.src=url;}
 workspaceFrame.title=available&&westPeak.value?'Recorded westbound matches · Renaissance to Hattaway':
  region==='Florida'?'Florida corridor trajectories':'Toronto Finch corridor trajectories';
}
westPeak.onchange=()=>{
 const url=new URL(location.href);
 if(westPeak.value){url.searchParams.set('region','Florida');url.searchParams.set('westboundPeak',westPeak.value);}
 else url.searchParams.delete('westboundPeak');
 history.replaceState(null,'',url);
 syncWorkspaceFigures();
};
document.addEventListener('dashboard:networkchange',syncWorkspaceFigures);
document.getElementById('region').addEventListener('change',syncWorkspaceFigures);
if(new URLSearchParams(location.search).get('region')==='Florida')document.getElementById('region').value='Florida';
syncWorkspaceFigures();
const workspaceResize=new ResizeObserver(()=>{if(typeof map!=='undefined')map?.invalidateSize({pan:true,animate:false});});
workspaceResize.observe(document.getElementById('map'));
