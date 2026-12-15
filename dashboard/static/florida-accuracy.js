'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const n=(x,k=1)=>Number.isFinite(x)?x.toFixed(k):'—';
 const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour12:false});
 const colors={observed:'#163e40',baseline:'#b54e28',model:'#137f77',inclusive:'#737886'};
 const palette=['#93beca','#5aa7a1','#208880','#dcad46','#d47937','#a33e2c'];
 const sum=xs=>xs.reduce((x,y)=>x+y,0);
 const opt=(value,label)=>new Option(label,value);
 const grid=(columns,rows)=>'<table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
 const tr=(items,index=null)=>'<tr'+(index===null?'':' data-i="'+index+'"')+'>'+items.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 const chip=(key,name)=>'<i style="background:'+colors[key]+'"></i>'+name;
 let data,map,group,roads,period,candidate,showTrial=false;
 function reasons(r,k){
   const why=r[k+'Reasons'].slice();
   if(k==='count'&&r.boundary)why.push('boundary demand');
   if(k==='delay'&&r.baseline.delay===null)why.push('baseline under one completed traversal');
   if(k==='delay'&&showTrial&&r.model.delay===null)why.push('trial under one completed traversal');
   return why;
 }
 function filtered(i,dir=$('direction').value){
   return period.rows.filter(r=>r.id===data.geometry[i].id&&r.direction===dir);
 }
 function visibleSeries(){
   return ['observed','baseline',...(showTrial?['model']:[]),...($('estimates').checked?['inclusive']:[])];
 }
 function scored(label,s,unit){
   const nearly=showTrial&&Math.abs(s.base-s.candidate)<.01;
   return '<div class="score"><h3>'+label+'</h3><strong>'+n(s.base,nearly?5:2)+
    (showTrial?' → '+n(s.candidate,nearly?5:2):'')+'</strong><small>'+unit+' · '+s.n+' intervals'+
    (showTrial?' · <b class="'+(s.pass?'ok':'bad')+'">'+(s.pass?'Pass':'Fail')+'</b>':'')+'</small></div>';
 }
 function selectPeriod(){
   const key=$('period').value;
   const diagnostic=key==='valid'&&data.rejected;
   period=diagnostic?data.rejected:data.periods[key];
   showTrial=!!diagnostic||data.advanced;
   candidate=diagnostic?data.rejectedPhysics:data.choice;
   const scores=period.scores;
   $('decision').innerHTML=diagnostic?'<b class="bad">Rejected trial.</b> This is the lowest-delay validation result. It failed the count safeguard. The existing CTM stays in use.':
     !showTrial?'<b>Existing CTM retained.</b> No trial qualified on December 8. Only the baseline is shown.':
     '<b>'+ (scores.pass?'All three checks passed.':'The comparison failed at least one check.')+'</b> '+(key==='test'?'Retrospective test.':'Development recording.');
   $('scores').innerHTML=scored('Corridor delay error',scores.delay,'s/vehicle')+
     scored('Eastbound count error',scores.eb,'vehicles/5 min')+scored('Westbound count error',scores.wb,'vehicles/5 min');
   $('support').textContent=(showTrial?'Baseline → trial. ':'')+'Mean absolute errors on observed trips. '+scores.delay.missing+
     ' otherwise eligible delay intervals had too few baseline completions. '+(showTrial?scores.delay.recovered+' recovered by trial. ':'')+
     'Delay MAE by direction (s/vehicle): '+['delayEB','delayWB'].map((k,i)=>
       (i?'WB ':'EB ')+n(scores[k].base,2)+(showTrial?' → '+n(scores[k].candidate,2):'')).join(' · ')+'. America/New_York.';
   $('bin').replaceChildren(...Array.from({length:12},(_,i)=>opt(i,time(period.start+i*300)+' – '+time(period.start+(i+1)*300))));
   $('layer').value=showTrial?'1':'0';$('layer').disabled=!showTrial;
   $('layer').options[0].textContent=diagnostic?'Rejected trial':'Candidate';
   $('method').textContent=data.grid+' parameter combinations tested on November 24. '+data.validation.length+
     ' candidates compared on December 8. '+data.validation.filter(r=>r.scores.pass).length+' passed. '+
     (showTrial?'Displayed trial uses '+candidate.arterialCapacityVph+' vehicles/hour/lane, '+Math.round(100*candidate.laneRelease)+
      '% of spare green discharge capacity, '+candidate.startupSeconds+' s of start-up loss and '+(candidate.inventoryLinks?'FDOT inventory':'original')+' link widths. ':'')+
     'Palm Springs westbound entries with the original filter: '+period.gate.old+'. '+
     (period.gate.mapped===null?'Raw positions are unavailable for a correction. All 12 intervals are excluded there.':'The road-aligned filter counted '+period.gate.mapped+'. Its matched reference is unavailable because the gate changed.');
   const boston=sum(filtered(6,'Westbound').map(r=>r.observed.count));
   const palm=sum(filtered(5,'Westbound').map(r=>r.baseline.count));
   $('boundary').textContent='Boston supplied '+boston+' westbound entries to the model over this hour. '+
     'The baseline simulated '+n(palm,0)+' at Palm Springs. '+(period.gate.mapped===null?
       'The original Palm Springs count of 23 is incomplete. No corrected volume is available for this hour.':
       'The road-aligned Palm Springs gate counted '+period.gate.mapped+'. Check boundary visibility, local traffic entering and leaving, and fragmentation before attributing the difference to model physics.');
   $('training').replaceChildren();
   if(key==='train'&&data.probe){
     const b=data.probe;
     $('training').innerHTML='<h3>Training diagnostic only · Boston westbound gate</h3><p>Using a strip centred on the mapped road changes boundary entries from '+
       b.original+' to '+b.mapped+'. The sensitivity run excludes delay at that boundary. It did not change the validation or test runs.</p>'+
       grid(['Error','Original gate','Mapped gate','Scored intervals'],[['delay','Delay (s/vehicle)'],['eb','Eastbound count'],['wb','Westbound count']].map(([k,label])=>{
         const v=b.scores[k];return tr([label,n(v.base,2),n(v.candidate,2),v.n]);
       }));
   }
   const joint=period.rows.filter(r=>!reasons(r,'delay').length && Number.isFinite(r.inclusive.delay));
   const mae=ref=>joint.length?sum(joint.map(r=>Math.abs(r.baseline.delay-r[ref].delay)))/joint.length:null;
   $('sensitivity').textContent='For the same '+joint.length+' intervals with both references, baseline delay error is '+n(mae('observed'),2)+
      ' s/vehicle against observed trips and '+n(mae('inclusive'),2)+' against trips including estimates. A closer match to inferred trips cannot verify the vehicle connections.';
   render();
 }
 function fit(){
   map.fitBounds(data.geometry.map(s=>[s.origin.lat,s.origin.lng]),{padding:[65,54],maxZoom:18,animate:false});
 }
 function drawMap(){
   group.clearLayers();
   const arm=$('direction').value==='Eastbound'?'W':'E',j=+$('bin').value,metric=$('metric').value;
   const layer=+$('layer').value;
   const mesh=FloridaSimulation.network({sites:data.geometry},layer?candidate:data.base);
   const coords=FloridaCellMap.geometry(data.geometry,roads);
   for(const c of mesh.cells){
     if(c.approach.at(-1)!==arm)continue;
     const f=coords(c),v=period.density[layer][j][c.id];
     const color=palette[[10,30,50,75,100].filter(x=>x<=v).length];
     L.polyline(f.coords,{color,weight:c.group==='left'||c.group==='right'?4:8,opacity:.94})
       .bindTooltip(f.site.name+' · '+c.group+' · cell '+c.id+'<br>'+n(c.dx)+' m · '+c.lanes+' lanes · '+n(v)+' veh/km/lane')
       .on('click',()=>choose(Number.parseInt(c.approach))).addTo(group);
   }
   const points=data.geometry.map(s=>map.latLngToContainerPoint([s.origin.lat,s.origin.lng]));
   const compact=map.getSize().x<730;
   data.geometry.forEach((s,i)=>{
     const r=filtered(i)[j],flag=reasons(r,metric).length;
     const list=visibleSeries().map(k=>n(r[k][metric],metric==='count'?0:1)+(k==='observed'&&flag?'*':''));
     const label='<b>'+s.name.replace(' Dr','').replace(' Entrance','').replace(' Ave','')+'</b><span>'+list.join(' / ')+'</span>';
     const y=i%2?23:-67;
     if(compact && i!==+$('site').value){
       const pin=L.marker(map.containerPointToLatLng(points[i]),{title:s.name,icon:L.divIcon({
         className:'station pin',html:String(i+1),iconSize:[23,23]})});
       pin.bindTooltip(label).on('click',()=>choose(i)).addTo(group);
       return;
     }
     const width=$('estimates').checked&&showTrial?145:118;
     const point=points[i].add([0,y+20]);
     if(compact)point.x=Math.max(width/2+2,Math.min(map.getSize().x-width/2-2,point.x));
     const loc=map.containerPointToLatLng(point);
     const start=[s.origin.lat,s.origin.lng];
     L.polyline([start,loc],{color:'#748982',weight:1.2,interactive:false}).addTo(group);
     L.circleMarker(start,{radius:4,color:'#fff',fillColor:'#153e40',fillOpacity:1,weight:1.5}).addTo(group);
     L.marker(loc,{title:s.name,icon:L.divIcon({className:'station'+(i===+$('site').value?' active':''),
       html:label,iconSize:[width,43]})}).on('click',()=>choose(i)).addTo(group);
   });
   $('legend').innerHTML=chip('observed','Observed')+' / '+chip('baseline','Baseline')+(showTrial?' / '+chip('model','Trial'):'')+
     ($('estimates').checked?' / '+chip('inclusive','With matches'):'');
   $('chartkey').innerHTML=$('legend').innerHTML;
   $('mapnote').textContent=$('direction').value+' · '+time(period.start+300*j)+'–'+time(period.start+300*j+300)+
     ' · * Excluded from error score. Select a marker to inspect a site. Hover over a cell for density and lane details. Geometry is approximate.';
 }
 function plot(rows,k){
   const keys=visibleSeries(),width=520,base=188,x=i=>49+i*40;
   const max=Math.max(1,...rows.flatMap(r=>keys.map(key=>r[key][k])).filter(Number.isFinite));
   const low=Math.min(0,...rows.flatMap(r=>keys.map(key=>r[key][k])).filter(Number.isFinite));
   const high=Math.ceil(max/5)*5,y=v=>base-(v-low)/(high-low)*161;
   const box=document.createElement('div'),title=k==='count'?'Entries · vehicles per 5 min':'Delay · seconds per vehicle';
   let svg='<svg viewBox="0 0 520 224" role="img" aria-label="'+title+'"><rect x="'+(x(+$('bin').value)-17)+'" y="16" width="34" height="174" fill="#e6eee8"/>';
   for(let j=0;j<=4;j++){
     const v=low+(high-low)*j/4;
     svg+='<path d="M42 '+y(v)+'H504" stroke="#dce4df"/><text x="37" y="'+(y(v)+4)+'" text-anchor="end" fill="#536963" font-size="12">'+n(v,high<8?1:0)+'</text>';
   }
   rows.forEach((r,i)=>{if(i%2===0)svg+='<text x="'+x(i)+'" y="210" font-size="12" text-anchor="middle" fill="#536963">'+time(r.start).slice(0,5)+'</text>';});
   for(const key of keys){
     let path='',marks='',prev=false;
     rows.forEach((r,i)=>{
       const v=r[key][k];
       if(!Number.isFinite(v)){prev=false;return;}
       const excluded=key==='observed'&&reasons(r,k).length;
       path+=(prev?'L':'M')+x(i)+' '+y(v);prev=true;
       marks+='<circle cx="'+x(i)+'" cy="'+y(v)+'" r="'+(key==='observed'?4:2.7)+'" stroke="'+colors[key]+'" stroke-width="1.6" fill="'+(excluded?'white':colors[key])+'"/>';
     });
     svg+='<path d="'+path+'" stroke="'+colors[key]+'" fill="none" stroke-width="2.1" '+(key==='baseline'?'stroke-dasharray="6 3"':key==='inclusive'?'stroke-dasharray="2 4"':'')+'/>'+marks;
   }
   rows.forEach((r,i)=>{svg+='<rect x="'+(x(i)-19)+'" y="10" width="39" height="184" fill="transparent" data-point="'+i+'"><title>'+
     time(r.start)+' · '+keys.map(key=>key+' '+n(r[key][k],2)).join(' / ')+'</title></rect>';});
   box.innerHTML='<h3>'+title+'</h3>'+svg+'</svg>';
   box.onclick=e=>{if(e.target.dataset.point!==undefined){$('bin').value=e.target.dataset.point;render();}};
   return box;
 }
 function choose(i){$('site').value=String(i);render();}
 function render(){
   const i=+$('site').value,j=+$('bin').value,rows=filtered(i),row=rows[j];
   drawMap();
   $('place').textContent=row.site+' · '+row.direction;
   const k=$('metric').value,why=reasons(row,k);
   const dirScore=period.scores[row.direction==='Eastbound'?'delayEB':'delayWB'];
   $('place').title='Directional delay MAE '+n(dirScore.base,2)+(showTrial?' → '+n(dirScore.candidate,2):'')+' s/vehicle';
   $('selected').textContent=time(row.start)+' · '+(k==='delay'?'Delay (s/vehicle)':'Entries')+' · '+
    visibleSeries().map(key=>({model:'Trial',inclusive:'With matches',observed:'Observed',baseline:'Baseline'})[key]+' '+n(row[key][k],2)).join('  /  ')+
    ' · '+row.observed.n+' observed trips · '+row.knownSeconds+' s known phase'+(row.assumed?' (assumed assignment)':'')+
    (why.length?' · Excluded: '+why.join(', '):' · Scored');
   $('plots').replaceChildren(plot(rows,'count'),plot(rows,'delay'));
   $('intervals').innerHTML=grid(['Start','Entries','Baseline',...(showTrial?['Trial']:[]),'Delay','Baseline',...(showTrial?['Trial']:[]),'Trips','Known s','Exclusions'],
     rows.map((r,idx)=>tr(['<button>'+time(r.start)+'</button>',...['count','delay'].flatMap(m=>[n(r.observed[m]),n(r.baseline[m]),...(showTrial?[n(r.model[m])]:[])]),
       r.observed.n,r.knownSeconds,[...new Set([...reasons(r,'count'),...reasons(r,'delay')])].join(', ')||'—'],idx)));
   $('intervals').querySelectorAll('tbody tr').forEach((el,h)=>{el.classList.toggle('current',h===j);el.lastElementChild.className='reason';el.onclick=()=>{$('bin').value=h;render();};});
   const all=[];
   for(const [h,s] of data.geometry.entries())for(const dir of ['Eastbound','Westbound']){
     const a=filtered(h,dir),values=[];
     for(const m of ['count','delay']){
       const good=a.filter(r=>!reasons(r,m).length);
       for(const key of (showTrial?['baseline','model']:['baseline']))
         values.push(good.length?n(sum(good.map(r=>Math.abs(r[key][m]-r.observed[m])))/good.length,2):'—');
       values.push(good.length);
     }
     all.push(tr(['<button>'+s.name+'</button>',dir,...values],h));
   }
   $('sites').innerHTML=grid(['Intersection','Direction','Count MAE',...(showTrial?['Trial']:[]),'Bins','Delay MAE',...(showTrial?['Trial']:[]),'Bins'],all);
   $('sites').querySelectorAll('tbody tr').forEach((el,h)=>{
     const dir=h%2?'Westbound':'Eastbound';
     el.classList.toggle('current',dir===row.direction&&Math.floor(h/2)===i);
     el.onclick=()=>{$('direction').value=dir;choose(Math.floor(h/2));$('map').scrollIntoView({block:'center'});};
   });
 }
 async function start(){
   const get=async f=>{const r=await fetch('/'+f,{cache:'no-store'});if(!r.ok)throw Error(f+' unavailable');return r.json();};
   [data,roads]=await Promise.all([get('florida-simulation-accuracy.local.json'),get('sr436-heatmap-roads.json')]);
   $('status').hidden=true;$('results').hidden=false;
   map=L.map('map',{zoomSnap:.2,maxZoom:21,minZoom:13,scrollWheelZoom:false}).setView([28.663,-81.378],16);
   map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('© OpenStreetMap contributors · FDOT');
   for(const [kind,line] of roads.roads)L.polyline(line,{weight:kind==='main'?4:1.3,color:'#d3dacf',interactive:false}).addTo(map);
   group=L.layerGroup().addTo(map);fit();
   $('site').replaceChildren(...data.geometry.map((s,i)=>opt(i,(i+1)+' · '+s.name)));
   $('site').value='1';
   const params=new URLSearchParams(location.search);
   const initial=params.get('period');
   $('period').value=['train','valid','test'].includes(initial)?initial:data.rejected?'valid':'test';
   $('period').onchange=selectPeriod;
   for(const id of ['site','metric','direction','bin','layer','estimates'])$(id).onchange=render;
   $('fit').onclick=fit;
   $('download').disabled=false;$('download').onclick=()=>{const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([data.csv],{type:'text/csv'}));
     a.download='sr436-five-minute-errors.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);};
   $('inventory').innerHTML=grid(['Site','FDOT signal','Road inventory name','Origin offset','Posted speed','EB / WB lanes at gate'],
     data.publicData.signals.map(s=>tr([s.name,s.signal,s.fdot,n(s.distance)+' m',s.mph+' mph',s.lanes.W+' / '+s.lanes.E])));
   selectPeriod();map.on('zoomend resize',drawMap);
 }
 start().catch(e=>{$('status').hidden=false;$('status').textContent='Study unavailable. '+e.message;console.error(e);});
})();
