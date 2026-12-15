'use strict';
(()=>{
 const body=document.body,view=body.dataset.floridaPage;
 const destinations=[['live','Live map & trajectories','/?region=Florida'],['kpis','Corridor KPIs','/florida-kpis.html'],['heat','KPI heatmap','/florida-heatmap.html'],['simulation','CTM map & signal timing','/florida-simulation.html?model=fit-check#ctm-map'],['validation','CTM validation','/florida-model-check.html'],['gates','Palm Springs gate check','/florida-palm-gates.html'],['accuracy','CTM accuracy study','/florida-accuracy.html'],['audit','Gate audit & errors','/florida-gate-audit.html'],['phases','Phase recovery','/florida-phase-study.html'],['westbound','Westbound CTM','/florida-westbound.html'],['sandbox','Signal coordination','/florida-sandbox.html#network']];
 const rail=document.createElement('aside');rail.className='fl-rail';rail.hidden=true;
 const brand=document.createElement('strong');brand.className='fl-brand';brand.textContent='Ouster';
 const place=document.createElement('small');place.className='fl-place';place.textContent='Florida / SR-436';
 const nav=document.createElement('nav');nav.setAttribute('aria-label','Florida dashboard views');
 for(const [i,[id,label,href]] of destinations.entries()){
  const a=document.createElement('a');a.href=href;a.title=label;a.dataset.short=['Live','KPIs','Heat','CTM','Check','Gates','Study','Audit','Phases','WB CTM','Plan'][i];a.setAttribute('aria-label',label);
  const number=document.createElement('span');number.textContent=String(i+1);number.setAttribute('aria-hidden','true');
  const name=document.createElement('b');name.textContent=label;a.append(number,name);
  if(id===view)a.setAttribute('aria-current','page');nav.append(a);
 }
 rail.append(brand,place,nav);body.prepend(rail);
 function update(){
  const show=view!=='live'||(document.getElementById('region')?.value==='Florida' && !body.classList.contains('public-live') && body.dataset.view==='live');
  const mapLink=document.getElementById('florida-ctm-map-link');if(mapLink)mapLink.hidden=!show;
  rail.hidden=!show;body.classList.toggle('fl-with-rail',show);
 }
 update();document.addEventListener('dashboard:networkchange',update);document.getElementById('region')?.addEventListener('change',update);
 if(view==='live')new MutationObserver(update).observe(body,{attributes:true,attributeFilter:['data-view']});
})();
