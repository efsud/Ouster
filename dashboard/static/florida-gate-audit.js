'use strict';
(()=>{
 const $=id=>document.getElementById(id),n=(x,k=2)=>Number.isFinite(x)?x.toFixed(k):'—';
 const {summarize,values}=GateMetrics;
 const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
 const sum=a=>a.reduce((x,y)=>x+y,0),opt=(key,label)=>new Option(label,key);
 const grid=(head,rows)=>'<table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
 const tr=(items,cls='')=>'<tr class="'+cls+'">'+items.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const teal='#117b70',red='#b94725',grey='#838c8e',blue='#365d88',dark='#143d40';
 const dot=(color,label)=>'<span><i class="swatch" style="--chip:'+color+'"></i>'+label+'</span>';
 const color=x=>x==null||Math.abs(x)<1e-7?grey:x<0?teal:red;
 const rows=(i,d=dir)=>period.rows.filter(r=>r.i===i&&r.direction===d);
 const label=d=>d==='eastbound'?'Eastbound':'Westbound';
 const flags=a=>a.entry?'Entry + delay':a.stop?'Delay only':a.mixed?'Mixed evidence':'No repeat flag';
 let report,peaks,checks,period,map,cells,marks,locations,roads,dir,mode,bin,idx,detail=false;
 function score(label,s,unit){
   const tag=s.delta===null?'Unavailable':Math.abs(s.delta)<1e-7?'Unchanged':n(Math.abs(s.delta))+(s.delta<0?' lower':' higher');
   return '<div class="score"><h3>'+label+'</h3><strong>'+n(s.before)+' → '+n(s.after)+'</strong><small>'+unit+' · '+s.n+
     ' pairs · <b style="color:'+color(s.delta)+'">'+tag+'</b></small></div>';
 }
 function overview(){
   const s=(k,d)=>summarize(period.rows.filter(r=>!d||d===r.direction),k,mode);
   const delay=s('delay'),eb=s('count','eastbound'),wb=s('count','westbound');
   const b=rows(6,'westbound'),c=period.sites[0].directions.eastbound;
   const total=(list,ref)=>sum(list.map(r=>r[ref].count));
   $('decision').textContent={
     demand:'Boston westbound supplied '+total(b,'original').toLocaleString()+' → '+total(b,'revised').toLocaleString()+' entries. Both simulations use the same revised observations for scoring. All other demand, phases and CTM settings are fixed.',
     combined:'Gates and Boston input both change. Compare the original sensor strips and original demand with the revised road measurements and revised Boston demand. Different references affect the errors. Use Boston input to isolate the model response.',
     gates:'Only the recorded reference changes. The original 18 m strip on each side of the sensor axis is compared with road-aligned measurements where clipping recurs. The simulated traffic stays fixed.',
     extra:'Exploratory only. With Boston corrected in both runs, change Cranes Roost eastbound demand from '+total(rows(0,'eastbound'),'original')+' to '+sum(c.road.rows.map(v=>v.count))+'. The additional detections are mostly outside classified through traffic.'
   }[mode];
   $('scores').innerHTML=score('Corridor delay error',delay,'s/vehicle')+score('Eastbound count error',eb,'vehicles / 5 min')+score('Westbound count error',wb,'vehicles / 5 min');
   $('support').textContent='Whole hour · Mean absolute error on identical supported approach intervals. '+(mode==='gates'||mode==='combined'?
     'Separately, '+(eb.gained+wb.gained)+' count and '+delay.gained+' delay intervals became usable. '+(eb.lost+wb.lost)+' count and '+delay.lost+' delay intervals lost support. ':
     'The two demand counts are excluded. ')+
     'This exploratory replay keeps the earlier CTM evaluation unchanged.';
   $('weights').innerHTML=GateChecks.comparisons(period.rows,mode,grid,tr);
   const ranges=[['delay',null],['count','eastbound'],['count','westbound']].map(([k,d])=>{
     const rows=period.rows.filter(r=>!d||r.direction===d);
     const range=(key,ids)=>{
       const changes=ids.map(id=>summarize(rows.filter(r=>r[key]!==id),k,mode).delta).filter(Number.isFinite);
       return changes.length?n(Math.min(...changes))+' to '+n(Math.max(...changes)):'—';
     };
     return tr([d?label(d)+' count (veh / 5 min)':'Corridor delay (s / vehicle)',
       n(s(k,d).delta),range('bin',Array.from({length:12},(_,j)=>j+1)),range('i',report.geometry.map((_,i)=>i))]);
   });
   $('sensitivity').innerHTML=grid(['Change in mean absolute error','All pairs','Omit one interval','Omit one site'],ranges);
 }
 function fit(){
   detail=false;
   map.fitBounds(report.geometry.map(s=>[s.origin.lat,s.origin.lng]),{padding:[62,62],maxZoom:18,animate:false});
   drawMap();
 }
 function gatePoint(i,d,g,y){
   const {lat,lng}=report.geometry[i].origin,theta=period.sites[i].bearing*Math.PI/180;
   const x=d==='eastbound'?-g:g,cs=Math.cos(theta),sn=Math.sin(theta);
   return [lat+(x*sn+y*cs)/111320,lng+(x*cs-y*sn)/(111320*Math.cos(lat*Math.PI/180))];
 }
 function zoom(){
   detail=true;
   const a=period.sites[idx].directions[dir];
   const points=[70,10].flatMap(g=>[-18,18,a.centers[g]-12,a.centers[g]+12].map(y=>gatePoint(idx,dir,g,y)));
   map.fitBounds(points,{padding:[54,38],maxZoom:20,animate:false});
   drawMap();
 }
 function choose(i){
   $('site').value=String(i);idx=i;
   $('gate').value=period.sites[i].directions[dir].flags.entry?'entry':period.sites[i].directions[dir].flags.stop?'stop':'entry';
   if(detail)zoom();
   refresh();
 }
 function drawMap(){
   if(!period)return;
   cells.clearLayers();marks.clearLayers();
   const k=$('metric').value,compact=map.getSize().x<765;
   const projected=report.geometry.map(s=>map.latLngToContainerPoint([s.origin.lat,s.origin.lng]));
   const dens=period.density[GateMetrics.modes[mode].after];
   const mesh=FloridaSimulation.network({sites:report.geometry},report.physics);
   for(const c of mesh.cells){
     if(c.approach.at(-1)!==(dir==='westbound'?'E':'W'))continue;
     const m=bin>=0?dens[bin][c.id]:sum(dens.map(t=>t[c.id]))/12;
     const geo=locations(c),shade=['#acc8d5','#84adc3','#547f9a','#355672','#1e4056'][[10,25,50,90].filter(x=>m>=x).length];
     L.polyline(geo.coords,{color:shade,weight:c.group==='link'||c.group==='shared'?8:4,opacity:detail ? .44 : .91})
       .bindTooltip(geo.site.name+' · '+c.group+' cell '+c.id+'<br>'+n(m,1)+' vehicles/km/lane · '+n(c.dx,1)+' m')
       .on('click',()=>choose(parseInt(c.approach,10))).addTo(cells);
   }
   const title=label(dir)+' · '+(k==='visibility'?'Two-gate visibility':k==='entries'?'Gate counts':k==='count'?'Count error':'Delay error');
   $('maptitle').textContent=detail?report.geometry[idx].name+' · '+label(dir):title;
   $('key').textContent=detail?'Original and mapped gate locations':k==='visibility'?'Share of exits with an intact entry':k==='entries'?'Original → revised entries':bin>=0?'Absolute error before → after':'Mean absolute error before → after';
   $('maplegend').innerHTML=detail?dot(red,'Original strip')+dot(teal,'Road strip'):k==='visibility'?
      dot(teal,'At least 50%')+dot(red,'Below 50%')+dot(grey,'No exits'):k==='entries'?
      dot(teal,'Entry gate moved')+dot(blue,'Delay only')+dot(grey,'Entry unchanged'):
      dot(teal,'Lower error')+dot(red,'Higher error')+dot(grey,'Unchanged or unavailable');
   const when=bin<0?'Full hour':time(period.start+300*bin)+'–'+time(period.start+300*bin+300);
   $('mapnote').textContent=when+' · '+(detail?'The orange dashed line spans 36 m. The teal line spans 24 m and follows the mapped carriageway. The projected positions are approximate.':
     k==='visibility'?'The revised delay measurements use intact observed tracks. The hour is pooled. The 50% rule is applied to five-minute bins. Blue shading shows simulated density.':
     'Blue shading shows simulated density after the change. Select a site for details. A dash means no paired score. Inputs are excluded from count error.');
   if(detail){
     const a=period.sites[idx].directions[dir];
     for(const g of [70,10]){
       const pts=(center,half)=>[center-half,center+half].map(y=>gatePoint(idx,dir,g,y));
       L.polyline(pts(0,18),{weight:7,dashArray:'5 5',color:red}).bindTooltip('Original · '+g+' m').addTo(marks);
       L.polyline(pts(a.centers[g],12),{weight:4,color:teal}).bindTooltip('Road-aligned · '+g+' m').addTo(marks);
       const mid=gatePoint(idx,dir,g,a.centers[g]);
       L.circleMarker(mid,{radius:4,weight:2,color:'white',fillColor:teal,fillOpacity:1}).addTo(marks);
       L.marker(mid,{interactive:false,icon:L.divIcon({className:'gate-label',html:g+' m',
         iconSize:[40,24],iconAnchor:[-7,12]})}).addTo(marks);
     }
     return;
   }
   report.geometry.forEach((site,i)=>{
     const a=period.sites[i].directions[dir],list=rows(i).filter(r=>bin<0||r.bin===bin+1);
     const small=compact&&idx!==i;
     let display,shade;
     if(k==='visibility'){
       const observation=GateChecks.reach(a,bin);
       display=observation.pct;
       shade=observation.pass===null?grey:observation.pass?teal:red;
     }else if(k==='entries'){
       display=sum(list.map(r=>r.original.count))+' → '+sum(list.map(r=>r.revised.count));
       shade=a.flags.entry?teal:a.flags.stop?blue:grey;
     }else{
       const v=summarize(list,k,mode);shade=color(v.delta);
       display=k==='count'&&list[0].boundary?'Demand input':v.n?n(v.before,1)+' → '+n(v.after,1):'—';
     }
     const width=small?24:116,point=projected[i].add([0,small?0:i%2?49:-49]);
     if(compact&&!small)point.x=Math.max(62,Math.min(point.x,map.getSize().x-62));
     const ll=map.containerPointToLatLng(point),origin=[site.origin.lat,site.origin.lng];
     if(!small){
       L.polyline([origin,ll],{color:'#748982',weight:1.2,interactive:false}).addTo(marks);
       L.circleMarker(origin,{radius:4,fillColor:dark,fillOpacity:1,color:'white',weight:1.5}).addTo(marks);
     }
     const html=small?String(i+1):'<b>'+site.name.replace(' Entrance','')+'</b><span>'+display+'</span>';
     const marker=L.marker(ll,{title:site.name,icon:L.divIcon({html,className:'gateMarker'+(small?' dot':'')+(i===idx?' selected':''),iconSize:[width,small?24:46]})})
       .bindTooltip(site.name+' · '+display+'<br>'+flags(a.flags)).on('click',()=>choose(i)).addTo(marks);
     marker.getElement().style.setProperty('--marker',shade);
   });
 }
 function evidence(){
   const s=period.sites[idx],a=s.directions[dir],k=$('gate').value,g=k==='entry'?70:10;
   const w=a.wide[k],p=a.pairs[g],full=a.full[k],center=a.centers[g];
   $('place').textContent=report.geometry[idx].name+' · '+label(dir);
   $('finding').textContent=(a.flags[k]?'Repeated clipping':a.flags.mixed&&g===70?'Mixed evidence':'No repeat flag')+' · '+w.clippedOnRoad.toLocaleString()+' of '+w.through.toLocaleString()+' through crossings';
   $('description').textContent='These crossings fell on the mapped carriageway outside the original strip. The mapped road centre is '+n(center,1)+' m from the sensor axis. The median through crossing was at '+n(w.median,1)+' m. '+(a.flags.entry?'Use the road strip for count and delay.':a.flags.stop?'Keep the original count. Use road-aligned trips for delay.':'Keep the original measurements.');
   $('raw').textContent='Across '+s.raw.toLocaleString()+' raw frames, '+p.outsideOnRoad.toLocaleString()+' of '+p.road.toLocaleString()+' qualifying road crossings fell outside the original strip. This check includes turns and unclassified movements. Among full-rate through fragments, the same pattern occurred in '+full.clippedOnRoad+' of '+full.through+'.';
   GateChecks.render({checks,day:$('date').value,period,idx,dir,bin,mode,gate:g,time,grid,tr});
   if(peaks){
     const table=['am','pm'].map(t=>{
       const record=peaks[t][idx],pair=record.directions[dir][g];
       return tr([time(record.start)+'–'+time(record.end),pair.road,pair.outsideOnRoad,
         pair.road?n(100*pair.outsideOnRoad/pair.road,1)+'%':'—',n(pair.median,1),
         pair.narrow+' / '+pair.wide,record.gaps,n(record.longest,1)]);
     });
     $('peakdata').innerHTML=grid(['New York time','On road','Outside original','Share','Median lateral (m)',
       'Road count ±10 / ±14 m','Gaps','Longest (s)'],table);
     $('earlier').hidden=false;
   }
   const x=y=>44+(y+34)*5.3;
   const peak=Math.max(1,...w.histogram),axis=164;
   let svg='<svg viewBox="0 0 520 200" role="img" aria-label="Through crossings and both gate strips">';
   for(const [y,half,at,shade,title] of [[0,18,7,red,'Original'],[center,12,30,teal,'Road']]){
     svg+='<rect x="'+x(y-half)+'" y="'+at+'" width="'+(half*10.6)+'" height="18" fill="'+shade+'" rx="3"/><text x="'+x(y)+'" y="'+(at+13)+'" text-anchor="middle" font-size="11" fill="white">'+title+'</text>';
     for(const v of [y-half,y+half])svg+='<path d="M'+x(v)+' '+(at+18)+'V164" stroke="'+shade+'" stroke-dasharray="3 3"/>';
   }
   for(const f of [0,.5,1]){
     const y=axis-100*f;
     svg+='<path d="M39 '+y+'H510" stroke="#d7e2df"/><text x="35" y="'+(y+4)+'" text-anchor="end" font-size="11">'+Math.round(f*peak)+'</text>';
   }
   w.histogram.forEach((v,i)=>{
     const left=2*i-60,h=100*v/peak;
     if(left>=-34&&left<=50&&v)svg+='<rect x="'+x(left)+'" y="'+(axis-h)+'" width="9.6" height="'+h+'" fill="'+(Math.abs(left+1)>18?red:dark)+'"><title>'+left+' to '+(left+2)+' m · '+v+' through crossings</title></rect>';
   });
   for(let t=-30;t<=50;t+=10)svg+='<text x="'+x(t)+'" y="181" text-anchor="middle" font-size="12">'+t+'</text>';
   $('histogram').innerHTML=svg+'</svg>';
 }
 function plot(list,k){
   const box=document.createElement('div'),s=summarize(list,k,mode);
   const vals=list.map(r=>values(r,k,mode));
   const top=Math.max(1,...vals.flatMap(v=>v.delta===null?[]:[Math.abs(v.oldError),Math.abs(v.newError)]));
   const max=Math.ceil(top/5)*5,x=i=>51+i*39.5,height=v=>Math.abs(v)*133/max;
   let svg='<svg viewBox="0 0 520 186" role="img" aria-label="'+k+' absolute errors by five-minute interval">';
   if(bin>=0)svg+='<rect x="'+(x(bin)-18)+'" y="5" width="36" height="146" fill="#e4eee9"/>';
   for(const f of [0,.5,1]){
     const y=149-133*f;
     svg+='<path d="M31 '+y+'H509" stroke="#d5dfdc"/><text x="28" y="'+(y+3)+'" font-size="11" text-anchor="end">'+n(max*f,max%2&&f===.5?1:0)+'</text>';
   }
   vals.forEach((v,i)=>{
     if(i%2===0)svg+='<text x="'+x(i)+'" y="169" text-anchor="middle" font-size="12">'+time(list[i].start).slice(0,5)+'</text>';
     if(v.delta!==null){
       for(const [amount,shift,shade] of [[v.oldError,-12,blue],[v.newError,1,teal]]){
         const h=height(amount);
         svg+='<rect x="'+(x(i)+shift)+'" y="'+(149-h)+'" width="11" height="'+h+'" fill="'+shade+'"/>';
       }
     }else svg+='<text x="'+x(i)+'" y="136" text-anchor="middle" fill="'+grey+'">—</text>';
     const tip=v.delta===null?[...new Set(v.before.concat(v.after))].join(', '):n(Math.abs(v.oldError))+' → '+n(Math.abs(v.newError));
     svg+='<rect x="'+(x(i)-18)+'" width="36" height="150" fill="transparent" data-bin="'+i+'"><title>'+time(list[i].start)+' · '+tip+'</title></rect>';
   });
   const title=k==='count'?'Count error · vehicles per 5 min':'Delay error · s/vehicle';
   box.innerHTML='<h3>'+title+'</h3><p>'+dot(blue,'Before')+dot(teal,'After')+' &nbsp; '+s.n+' paired intervals</p>'+
     (k==='count'&&list[0].boundary?'<p class="inputNote">This gate supplies demand. Its count is excluded from prediction error.</p>':svg+'</svg>');
   box.onclick=e=>{if(e.target.dataset.bin!==undefined){$('bin').value=e.target.dataset.bin;refresh();}};
   return box;
 }
 function tables(){
   const list=rows(idx);
   $('plots').replaceChildren(plot(list,'count'),plot(list,'delay'));
   $('rows').innerHTML=grid(['Start','Metric','Observed before','Observed after','CTM before','CTM after','Error before','Error after','Support'],
     list.flatMap((r,j)=>['count','delay'].map(k=>{
       const v=values(r,k,mode);
       return tr(['<button data-j="'+j+'">'+time(r.start)+'</button>',k,...[v.a,v.b,v.x,v.y,v.oldError,v.newError].map(x=>n(x)),
         [...new Set(v.before.concat(v.after))].join(', ')||'paired'],j===bin?'focus':'');
     })));
   $('rows').querySelectorAll('td:last-child').forEach(x=>x.classList.add('reason'));
   $('rows').querySelectorAll('button').forEach(b=>b.onclick=()=>{$('bin').value=b.dataset.j;refresh();});
   const all=[];
   for(const [i,site] of report.geometry.entries())for(const d of ['eastbound','westbound']){
     const a=period.sites[i].directions[d],rr=rows(i,d);
     const stats=['count','delay'].flatMap(k=>{
       const s=summarize(rr,k,mode);
       return [k==='count'&&rr[0].boundary?'Input':s.n?n(s.before)+' → '+n(s.after):'—',s.n];
     });
     all.push(tr(['<button>'+site.name+'</button>',d==='westbound'?'WB':'EB',flags(a.flags),sum(rr.map(r=>r.original.count)),
       sum(rr.map(r=>r.revised.count)),...stats],idx===i&&d===dir?'current':''));
   }
   $('matrix').innerHTML=grid(['Location','Dir.','Gate decision','Original','Revised','Count MAE','Pairs','Delay MAE','Pairs'],all);
   $('matrix').querySelectorAll('tbody tr').forEach((tr,i)=>{
     tr.dataset.i=i;tr.onclick=()=>{dir=$('dir').value=i%2?'westbound':'eastbound';choose(Math.floor(i/2));$('maptitle').scrollIntoView({block:'center'});};
   });
 }
 function refresh(){
   dir=$('dir').value;mode=$('mode').value;bin=+$('bin').value;idx=+$('site').value;
   overview();drawMap();evidence();tables();
 }
 function pickDate(){
   period=report.periods[$('date').value];
   $('bin').replaceChildren(opt('-1','Full hour · '+time(period.start)+'–'+time(period.end)),
     ...Array.from({length:12},(_,i)=>opt(i,time(period.start+i*300)+'–'+time(period.start+(i+1)*300))));
   $('auditnote').textContent='This hour contains '+sum(period.sites.map(s=>s.raw)).toLocaleString()+' archived frames through the published cutoffs. The dashboard measurement pipeline sampled '+sum(period.sites.map(s=>s.processed)).toLocaleString()+' frames. The separate frame-pair check uses the full stream. It requires adjacent sensor timestamps at most 0.35 s apart, plausible motion and the same local identity. Filters can affect track duration, turns and class assignment. Totals remain provisional.';
   refresh();
 }
 async function start(){
   const get=async url=>{const res=await fetch('/'+url,{cache:'no-store'});if(!res.ok)throw Error('Missing '+url);return res.json();};
   [report,roads]=await Promise.all([get('florida-simulation-gate-audit.local.json'),get('sr436-heatmap-roads.json')]);
   $('status').hidden=true;$('report').hidden=false;
   map=L.map('map',{zoomSnap:.2,minZoom:13,maxZoom:21,scrollWheelZoom:false}).setView([28.663,-81.378],16);
   map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('© OpenStreetMap contributors');
   for(const [kind,line] of roads.roads)L.polyline(line,{weight:kind==='main'?4:1.3,color:'#d3dacf',interactive:false}).addTo(map);
   cells=L.layerGroup().addTo(map);marks=L.layerGroup().addTo(map);locations=FloridaCellMap.geometry(report.geometry,roads);
   $('site').replaceChildren(...report.geometry.map((s,i)=>opt(i,(i+1)+' · '+s.name)));
   const params=new URLSearchParams(location.search);
   for(const [id,fallback] of Object.entries({site:'6',date:'dec',dir:'westbound',mode:'demand',metric:'count',gate:'entry'})){
     const value=params.get(id);
     $(id).value=[...$(id).options].some(o=>o.value===value)?value:fallback;
   }
   pickDate();
   // Shareable five-minute links count from one, like the CSV.
   const incoming=Number(params.get('bin'));
   if(Number.isInteger(incoming)&&incoming>=1&&incoming<=12){$('bin').value=incoming-1;refresh();}
   fit();map.on('zoomend resize',drawMap);
   $('storageBins').onclick=e=>{
     const jump=e.target.closest('button[data-stock]');
     if(!jump)return;
     const next=Number(jump.dataset.stock);
     $('bin').value=next===bin?-1:next;
     refresh();
     $('storageBins').querySelectorAll('button')[next]?.focus({preventScroll:true});
   };
   $('traceRows').onclick=e=>{
     const jump=e.target.closest('button[data-trace]');
     if(!jump)return;
     $('bin').value=Number(jump.dataset.trace)-1;
     $('metric').value='delay';
     detail=false;choose(3);fit();
     $('maptitle').scrollIntoView({block:'start'});
   };
   if(params.has('detail'))zoom();
   $('fit').onclick=fit;$('zoom').onclick=zoom;$('date').onchange=pickDate;
   $('site').onchange=()=>choose(+$('site').value);
   $('dir').onchange=()=>{dir=$('dir').value;choose(idx);};
   for(const id of ['bin','metric','mode','gate'])$(id).onchange=refresh;
   get('florida-simulation-gate-peaks.local.json').then(data=>{
     if(['am','pm'].every(p=>report.geometry.every((s,i)=>s.id===data[p]?.[i]?.id))){
       peaks=data;evidence();
     }
   }).catch(()=>{ /* The separate peak check is optional. */ });
   get('florida-simulation-gate-checks.local.json').then(async data=>{
     if(!await GateChecks.compatible(data,report))throw Error('Supplement mismatch');
     checks=data;evidence();
     if(['#gateStorage','#peakStorage','#equalWindows','#gateProportion'].includes(location.hash)&&!$('gateStorage').hidden){
       $('gateStorage').open=true;
       const target=$(location.hash.slice(1));
       if(['#equalWindows','#gateProportion'].includes(location.hash)&&!target.hidden)target.open=true;
       (target.hidden?$('gateStorage'):target).scrollIntoView();
     }
     if(location.hash==='#overlap'&&!$('reachSplit').hidden&&!$('overlap').hidden){
       $('reachSplit').open=true;$('reachSplit').scrollIntoView();
     }
   }).catch(()=>{
     $('supplementStatus').hidden=false;
     $('supplementStatus').textContent='The optional sampling, timing and continuity checks are unavailable for this local export. The original gate comparisons remain available.';
   });
   $('download').disabled=false;
   $('download').onclick=()=>{
     const a=document.createElement('a');
     a.href=URL.createObjectURL(new Blob([report.csv],{type:'text/csv'}));a.download='florida-gate-comparison.csv';
     a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
   };
 }
 start().catch(e=>{$('status').hidden=false;$('status').textContent='Gate comparison unavailable. '+e.message;console.error(e);});
})();
