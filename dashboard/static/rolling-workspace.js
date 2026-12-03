'use strict';
if(new URLSearchParams(location.search).get('embed')==='workspace'){
 document.body.classList.add('embedded-figure');
 const figureMain=document.querySelector('main'),figureControls=document.createElement('div');figureControls.className='embedded-controls';
 const figureSites=document.getElementById('sites'),figureChoices=document.createElement('div');figureChoices.className='embedded-choices';
 figureChoices.append(document.getElementById('direction').closest('label'),document.getElementById('objects').closest('label'));
 const figureLayers=document.createElement('div');figureLayers.className='embedded-layers';
 for(const id of ['within-layer','between-layer','uncertain-layer']){const input=document.getElementById(id);if(input)figureLayers.append(input.closest('label'));}
 if(corridor==='florida'&&figureLayers.childElementCount){
  const heading=document.createElement('strong');heading.className='embedded-layer-heading';
  heading.textContent='Trajectory estimates';figureLayers.prepend(heading);
  const availability=document.createElement('p');availability.className='embedded-layer-status';
  availability.setAttribute('role','status');figureLayers.append(availability);
  const reportAvailability=()=>{
   availability.textContent=figureLayers.querySelector('input:disabled')?
    'Estimate controls become available when reconstruction for this window is ready.':'';
   availability.hidden=!availability.textContent;
  };
  new MutationObserver(reportAvailability).observe(figureLayers,{subtree:true,attributes:true,attributeFilter:['disabled']});
  reportAvailability();
  if(westboundReview){
   figureControls.append(document.getElementById('curb-review'));
   const hiddenControls=document.createElement('div');hiddenControls.hidden=true;
   hiddenControls.append(figureLayers,figureSites,figureChoices);figureControls.append(hiddenControls);
  }else figureControls.append(figureLayers,figureSites,figureChoices);
 }else figureControls.append(figureSites,figureChoices,figureLayers);
 const figurePlot=document.createElement('div');figurePlot.className='embedded-plot';figurePlot.append(document.getElementById('plot'));
 const figureFooter=document.createElement('div');figureFooter.className='embedded-footer';
 const figureActions=document.createElement('div');figureActions.className='embedded-actions';
 for(const id of ['zoom-in','zoom-out','reset','fit-recorded'])figureActions.append(document.getElementById(id));
 const figureSource=document.createElement('select');figureSource.setAttribute('aria-label','Trajectory recording');
 if(corridor==='florida'){
  figureSource.add(new Option('Frozen hour · Nov 24','20261124T194525Z'));
  for(const [id,name] of Object.entries(peakTitles))figureSource.add(new Option(name,id));
 }
 figureSource.add(new Option('Latest rolling hour','rolling'));figureSource.value=frozenId||'rolling';
 figureSource.onchange=()=>{const url=new URL(location.href);if(figureSource.value==='rolling')url.searchParams.delete('frozen');else url.searchParams.set('frozen',figureSource.value);location.href=url;};
 const figureOpen=document.createElement('a');figureOpen.textContent='Full figures';figureOpen.target='_blank';figureOpen.rel='noopener';
 const fullURL=new URL(location.href);fullURL.searchParams.delete('embed');figureOpen.href=fullURL.href;
 const figureInfoButton=document.createElement('button');figureInfoButton.type='button';figureInfoButton.textContent='Details';
 if(corridor==='florida'&&westboundReview)figureActions.append(figureOpen,figureInfoButton);
 else figureActions.append(figureSource,figureOpen,figureInfoButton);
 const figureNote=document.createElement('p');figureNote.className='embedded-note';figureNote.textContent='Solid: observed · Dashed: estimated · Gray: uncertain. Scroll over the chart to zoom at the pointer.';
 if(corridor==='florida'&&westboundReview)figureNote.textContent='Recorded Nov 13 · Solid flanks show observations. Dashed links show hypotheses. Geographic placement is approximate.';
 const figureWindow=document.createElement('p');figureWindow.className='embedded-window';figureWindow.setAttribute('role','status');
 function reportFigureWindow(){
  figureWindow.textContent=data&&view?`${regionName} · ${clock(view[0])}–${clock(view[1])} · ${frozenId?'Frozen recording':'Rolling hour'}`:document.getElementById('message').textContent;
  figureWindow.title=document.getElementById('message').textContent;
 }
 const figureDialog=document.createElement('dialog');figureDialog.className='embedded-details';
 const figureClose=document.createElement('button');figureClose.type='button';figureClose.textContent='Close details';
 figureInfoButton.onclick=()=>figureDialog.showModal();figureClose.onclick=()=>figureDialog.close();figureDialog.append(figureClose);
 for(const child of [...figureMain.children])figureDialog.append(child);
 figureFooter.append(figureActions,figureWindow,figureNote);
 figureMain.append(figureControls,figurePlot,figureFooter);document.body.append(figureDialog);
 new MutationObserver(reportFigureWindow).observe(document.getElementById('coverage'),{childList:true,characterData:true,subtree:true});
 new MutationObserver(reportFigureWindow).observe(document.getElementById('message'),{childList:true,characterData:true,subtree:true});
 new ResizeObserver(()=>draw()).observe(figurePlot);
 reportFigureWindow();
}
