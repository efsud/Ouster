'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const {values,summary,decision,modes,tolerance}=WestboundMetrics;
 const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
 const sum=arr=>arr.reduce((s,x)=>s+x,0);
 const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
 const label=d=>d==='westbound'?'Westbound':'Eastbound';
 const names={west:'Westbound entries',east:'Eastbound entries',delay:'Corridor delay'};
 const stages={full:'Gate + arrival timing',gate:'Gate only',timing:'Arrival timing only',original:'Including phase recovery'};
 const text={
   full:'Both runs use the same signal reports. The new run counts Boston arrivals on the mapped road and retains part of their recorded timing.',
   timing:'The five-minute demand totals and signals are identical. Only the distribution of Boston arrivals within each interval changes.',
   gate:'Both runs spread arrivals evenly over five minutes. Only Boston’s westbound demand changes from the original strip to the mapped road.',
   original:'The original CTM is compared with the revised Boston input, arrival timing and any recoverable signal reports.'
 };
 const beforeInput=r=>{
   if(r.i!==6||r.direction!=='westbound'||mode==='timing')return r.ref.count;
   return gate[$('date').value].rows.find(x=>x.i===6&&x.direction===r.direction&&x.bin===r.bin).original.count;
 };
 function entryTotals(list){
   if(list[0].boundary)return [sum(list.map(beforeInput)),sum(list.map(r=>r.ref.count))];
   return modes[mode].map(k=>sum(list.map(r=>r[k].count)));
 }
 const controls=['date','mode','dir','metric','bin','layer','site'];
 const tone=delta=>delta===null||Math.abs(delta)<tolerance?'neutral':delta<0?'low':'high';
 const fmt=(s,d=2)=>s.n?num(s.before,d)+' → '+num(s.after,d):'—';
 const table=(columns,rows)=>'<table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+
    '</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
 const row=items=>'<tr>'+items.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const cell=s=>'<td class="'+tone(s.change)+'">'+fmt(s)+' <small>(' +s.n+')</small></td>';
 let data,gate,p,mode,dir,bin,metric,site,map,cells,markers,mesh,locations;
 const windowRows=()=>p.rows.filter(r=>!bin||r.bin===bin);
 const siteRows=(i,k=dir)=>windowRows().filter(r=>r.i===i&&r.direction===k);
 const coord=g=>[g.origin.lat,g.origin.lng];
 const activeTime=()=>bin?time(p.start+300*(bin-1))+'–'+time(p.start+300*bin):'Full hour';
 function select(i){
   $('site').value=String(i);
   update();
 }
 function chooseBin(n){
   $('bin').value=String(bin===n?0:n);
   update();
 }
 function setBins(){
   const start=data.periods[$('date').value].start,prior=$('bin').value;
   $('bin').replaceChildren(new Option('Full hour','0'),...Array.from({length:12},(_,j)=>
     new Option(time(start+j*300)+'–'+time(start+(j+1)*300),String(j+1))));
   $('bin').value=prior||'0';
 }
 function scores(){
   const s=p.scores[mode],start=time(p.start);
   $('decision').innerHTML='<b>'+start+'–'+time(p.start+3600)+' · Full-hour mean absolute errors.</b> '+text[mode];
   $('scores').innerHTML=Object.entries(names).map(([key,title])=>{
     const v=s[key],d=key==='delay',active=d?metric==='delay':metric==='count'&&dir===key+'bound';
     const amount=Math.abs(v.change);
     const note=amount<tolerance?'Unchanged':num(amount,amount<.01?4:2)+(v.change<0?' lower':' higher');
     return '<button data-key="'+key+'" class="score'+(active?' active':'')+'" aria-pressed="'+active+'"><span class="title">'+title+
       '</span><strong>'+fmt(v,amount>tolerance&&amount<.01?3:2)+'</strong><small>'+(d?'s/vehicle · both directions':'vehicles / 5 min')+
       ' · '+v.n+' pairs</small><small class="'+(v.change>tolerance?'bad':'ok')+'">'+note+'</small></button>';
   }).join('');
 }
 function markerText(rows,s){
   if(metric==='entries'){
     const a=entryTotals(rows),digits=rows[0].boundary?0:1;
     return a.map(v=>num(v,digits)).join(' → ');
   }
   if(metric==='count'&&rows[0].boundary)return 'Demand input';
   if(!s.n)return rows.every(r=>r.reasons[metric].includes('weak two-gate visibility'))?'Low visibility':'No paired score';
   const digits=s.before.toFixed(2)===s.after.toFixed(2)&&Math.abs(s.change)>tolerance?3:2;
   return fmt(s,digits);
 }
 function drawMarkers(){
   markers.clearLayers();
   const width=map.getSize().x;
   const extent=Math.abs(map.latLngToContainerPoint(coord(data.geometry[6])).x-map.latLngToContainerPoint(coord(data.geometry[0])).x);
   data.geometry.forEach((g,i)=>{
     const list=siteRows(i),s=summary(list,metric==='entries'?'count':metric,mode);
     const tag=markerText(list,s),active=i===site,small=(width<790||extent<600)&&!active;
     const origin=coord(g),point=map.latLngToContainerPoint(origin);
     const w=small?24:140,h=small?24:(metric==='entries'&&!s.n?70:54);
     if(!small){
       point.y+=i%2?57:-57;
       if(point.x>=0&&point.x<=width)point.x=Math.max(w/2+3,Math.min(point.x,width-w/2-3));
     }
     const center=map.containerPointToLatLng(point);
     if(!small){
       L.polyline([origin,center],{color:'#718d81',weight:1.2,interactive:false}).addTo(markers);
       L.circleMarker(origin,{radius:4,weight:1.5,color:'white',fillColor:'#153f40',fillOpacity:1}).addTo(markers);
     }
     const entries=metric==='entries',input=entries&&list[0].boundary;
     const title=g.name+' · '+tag+' · '+(entries?(input?'Demand input':'Modeled entries')+' · '+sum(list.map(r=>r.ref.count))+' detected':'Error · '+s.n+' pairs');
     const html=small?String(i+1):'<b>'+g.name+'</b>'+(input?'Input':entries&&!s.n?'CTM only':'')+'<span>'+tag+'</span>';
     const icon=L.divIcon({html,className:'pinWB '+(entries?(input||!s.n?'neutral':'vol'):tone(s.change))+(small?' compact':'')+(active?' active':''),iconSize:[w,h]});
     const pin=L.marker(center,{icon,title,keyboard:true,zIndexOffset:active?500:0,autoPanOnFocus:false})
       .bindTooltip(title).on('click',()=>select(i)).addTo(markers);
     pin.getElement().setAttribute('aria-label',title);
   });
 }
 function fit(){
   map.fitBounds(data.geometry.map(coord),{padding:[map.getSize().x<790?26:88,96],animate:false,maxZoom:19});
   drawMarkers();
 }
 function drawMap(){
   cells.clearLayers();
   const field=modes[mode][$('layer').value==='before'?0:1],bands=p.density[field];
   for(const c of mesh.cells){
     if(c.approach.endsWith(dir==='westbound'?'W':'E'))continue;
     const v=bin?bands[bin-1][c.id]:sum(bands.map(a=>a[c.id]))/12;
     const f=locations(c),color=['#aecbd7','#82adc1','#5187ab','#24618b','#163954'][[10,25,50,90].filter(t=>v>=t).length];
     L.polyline(f.coords,{weight:c.inside?5:4,color,opacity:.96})
       .bindTooltip(f.site.name+' · '+c.group+' · '+num(c.dx,1)+' m · '+c.lanes+' lanes<br>'+num(v,1)+' veh/km/lane · '+f.basis)
       .on('click',()=>select(parseInt(c.approach,10))).addTo(cells);
   }
   const entries=metric==='entries';
   $('maptitle').textContent=label(dir)+' '+(entries?'entries':metric==='count'?'entry error':'delay error')+' · '+activeTime();
   $('legend').hidden=entries;
   $('units').textContent=(bin?'Absolute':'Mean absolute')+' error before → after · '+(metric==='count'?'vehicles / 5 min':'seconds / vehicle');
   $('mapnote').textContent='Select a marker for details. Blue cells show simulated density. Geometry is approximate.';
   if(entries){
     $('units').textContent='CTM entries before → after · vehicles per '+(bin?'5 minutes':'hour');
     $('mapnote').textContent='Inputs supply demand. CTM only means no paired count score. Blue cells show density on approximate streets.';
   }
   drawMarkers();
 }
 function matrix(){
   const rows=windowRows();
   const metricCell=(rr,k)=>{
     const s=summary(rr,k,mode);
     if(k==='count'&&rr[0].boundary)return '<td class="neutral">Demand input</td>';
     if(!s.n)return '<td class="neutral">No pairs</td>';
     return cell(s);
   };
   $('matrix').innerHTML=table(['Intersection','WB entry error','EB entry error','WB delay error','EB delay error'],
     data.geometry.map((g,i)=>{
       const groups=['westbound','eastbound'].map(d=>rows.filter(r=>r.i===i&&r.direction===d));
       return '<tr data-i="'+i+'" class="'+(i===site?'current':'')+'"><td><button>'+(i+1)+' · '+g.name+'</button></td>'+
         ['count','delay'].flatMap(k=>groups.map(rr=>metricCell(rr,k))).join('')+'</tr>';
     }));
 }
 function chart(rows,k){
   const width=520,h=202,left=42,step=39,base=170;
   const series=rows.map(r=>values(r,k,mode));
   const valid=series.flatMap(v=>[v.x,v.y,v.obs]).filter(Number.isFinite);
   const peak=Math.max(5,Math.ceil(Math.max(...valid)/5)*5),min=Math.min(...valid,0);
   const y=v=>base-(v-min)*(base-12)/(peak-min);
   const title=k==='count'?'Entries · vehicles / 5 min':'Delay · seconds / vehicle';
   let svg='<svg role="group" aria-label="'+title+'" viewBox="0 0 '+width+' '+h+'">';
   for(const f of [0,.5,1]){
     const v=min+f*(peak-min);
     svg+='<path d="M'+left+' '+y(v)+' H510" stroke="#dde6e1"/><text x="35" y="'+(y(v)+4)+'" text-anchor="end">'+num(v,Number.isInteger(v)?0:1)+'</text>';
   }
   series.forEach((v,j)=>{
     const x=left+step*j,mid=x+step/2,r=rows[j],a=time(r.start);
     if(v.change===null)svg+='<rect x="'+x+'" y="10" width="'+step+'" height="162" fill="#d8dddb" opacity=".51"/>';
     if(bin===j+1)svg+='<rect x="'+x+'" y="10" width="'+step+'" height="162" fill="#fae8bf" opacity=".54" stroke="#ca8a33"/>';
     for(const [val,dx,color] of [[v.x,-9,'#af6c30'],[v.y,1,'#276ca3']]){
       if(!Number.isFinite(val))continue;
       svg+='<rect x="'+(mid+dx)+'" y="'+Math.min(y(val),y(0))+'" width="8" height="'+Math.abs(y(val)-y(0))+'" fill="'+color+'"/>';
     }
     if(Number.isFinite(v.obs))svg+='<circle cx="'+mid+'" cy="'+y(v.obs)+'" r="4.1" fill="#143f41" stroke="white" stroke-width="1.2"/>';
     if(j%2===0)svg+='<text x="'+mid+'" y="190" text-anchor="middle">'+a.slice(0,5)+'</text>';
     const hint=a+' · Recorded '+num(v.obs)+' · Before '+num(v.x)+' · After '+num(v.y)+(v.why.length?' · '+v.why.join(', '):'');
     svg+='<rect tabindex="0" role="button" aria-label="'+hint+'" data-bin="'+(j+1)+'" x="'+x+'" y="4" width="'+step+'" height="174" fill="transparent"><title>'+hint+'</title></rect>';
   });
   return '<div><h3>'+title+'</h3>'+svg+'</svg></div>';
 }
 function detail(){
   const current=siteRows(site),all=p.rows.filter(r=>r.direction===dir&&r.i===site);
   const g=data.geometry[site],selectedMetric=metric==='entries'?'count':metric,s=summary(current,selectedMetric,mode);
   const total=k=>sum(current.map(r=>r[k].count));
   const [a,b]=modes[mode],boundary=current[0].boundary;
   const why=Array.from(new Set(current.flatMap(r=>values(r,selectedMetric,mode).why)));
   const input=boundary&&selectedMetric==='count';
   const line=s.n?(selectedMetric==='count'?'Entry':'Delay')+' error '+fmt(s)+' across '+s.n+' paired interval'+(s.n===1?'':'s')+'.':
     (input?'Boundary counts supply demand and cannot earn prediction credit.':'No paired score. '+why.join(' · ')+'.');
   const supplied=sum(current.map(beforeInput));
   const counts=boundary?'Supplied entries '+num(supplied,0)+' → '+num(total('ref'),0)+'.':
     'Modeled entries '+num(total(a),1)+' → '+num(total(b),1)+' · '+num(total('ref'),0)+' detected'+(s.n<current.length?' (includes unscored intervals).':'.');
   $('selected').innerHTML='<b>'+g.name+' · '+label(dir)+'</b> &nbsp; '+line+' '+counts;
   $('place').textContent=g.name+' · '+label(dir);
   const notes=[];
   if(boundary)notes.push('External demand. Only eligible delays can be scored.');
   if(site===1&&dir==='westbound')notes.push('In every interval, fewer than half of downstream detections could be followed back to the entry gate.');
   if(current[0].assumed||site===2||site===4)notes.push('The through-phase assignment is assumed.');
   const delay=summary(all,'delay',mode);
   if(delay.n&&delay.change>tolerance)notes.push('Local delay error rose from '+num(delay.before)+' to '+num(delay.after)+' s/vehicle.');
   notes.push('Charts show all 12 intervals in America/New_York.');
   $('support').textContent=notes.join(' ');
   $('plots').innerHTML=chart(all,'count')+chart(all,'delay');
   $('rows').innerHTML=table(['Start','Entries observed','Before','After','Delay observed','Before','After','Exclusions'],
     all.map(r=>{
       const c=values(r,'count',mode),d=values(r,'delay',mode);
       const notes=[c.why.length?'Entries · '+c.why.join(', '):'',d.why.length?'Delay · '+d.why.join(', '):''].filter(Boolean);
       return '<tr class="'+(r.bin===bin?'current':'')+'"><td><button data-bin="'+r.bin+'">'+time(r.start)+'</button></td>'+
         [c.obs,c.x,c.y,d.obs,d.x,d.y].map(v=>'<td>'+num(v)+'</td>').join('')+'<td>'+(notes.join('<br>')||'—')+'</td></tr>';
     }));
 }
 function method(){
   const sel=data.selection;
   $('method').textContent='Boston’s westbound input rose from '+p.demand.before.toLocaleString('en-US')+' to '+
     p.demand.after.toLocaleString('en-US')+' detected crossings in this hour. We compared '+sel.tried+
     ' arrival profiles on November 24, and '+sel.qualified+' met both checks. The selected run keeps '+
     (sel.share*100)+'% of the observed '+sel.width+'-second arrival pattern and distributes the remaining '+
     ((1-sel.share)*100)+'% evenly within each five-minute interval. The same rule was used on December 10.';
   $('stages').innerHTML=table(['Full hour · lower is better','WB entry MAE','EB entry MAE','Delay MAE','Checks'],
     ['gate','timing','full','original'].map(k=>{
       const s=p.scores[k];return row([stages[k],fmt(s.west),fmt(s.east,3),fmt(s.delay),s.passes?'Pass':'Review']);
     }));
   const check=(field,length,lo)=>Array.from({length},(_,j)=>decision(p.rows.filter(r=>r[field]!==j+lo),mode)).filter(s=>s.passes).length;
   const omitting=decision(p.rows.filter(r=>!(r.i===6&&r.direction==='westbound')),mode).delay;
   $('sensitivity').textContent='With one intersection omitted at a time, '+check('i',7,0)+' of 7 full-hour comparisons still meet all three checks. '+
     'Omitting one five-minute interval at a time gives '+check('bin',12,1)+' of 12. Excluding Boston westbound from delay scoring gives '+
     fmt(omitting)+' s/vehicle. These checks measure sensitivity to coverage.';
 }
 function update(){
   p=data.periods[$('date').value];site=Number($('site').value);bin=Number($('bin').value);
   mode=$('mode').value;dir=$('dir').value;metric=$('metric').value;
   const query=new URLSearchParams(controls.map(id=>[id,$(id).value]));
   history.replaceState(null,'','?'+query+location.hash);
   scores();drawMap();matrix();detail();method();
 }
 async function start(){
   async function get(name){
     const response=await fetch('/'+name+'.json',{cache:'no-store'});
     if(!response.ok)throw Error('Missing '+name);
     return response.json();
   }
   const [report,roads,audit]=await Promise.all([get('florida-simulation-westbound.local'),get('sr436-heatmap-roads'),get('florida-simulation-gate-audit.local')]);
   gate=audit.periods;
   for(const [day,period] of Object.entries(report.periods)){
     if(gate[day].start!==period.start)throw Error('Gate archive changed');
   }
   if(report.version!==1||report.geometry.length!==7)throw Error('Unexpected CTM comparison');
   data=report;
   $('site').replaceChildren(...data.geometry.map((g,i)=>new Option(g.name,String(i))));
   const params=new URLSearchParams(location.search);
   for(const id of controls){
     if(id==='bin')setBins();
     const value=params.get(id)??(id==='site'?'5':null);
     if([...$(id).options].some(o=>o.value===value))$(id).value=value;
     $(id).onchange=()=>{if(id==='date')setBins();update();};
   }
   $('report').hidden=false;
   map=L.map('map',{zoomSnap:.1,minZoom:13,maxZoom:21,scrollWheelZoom:false}).setView([28.663,-81.378],16);
   map.attributionControl.setPrefix(false);
   map.attributionControl.addAttribution('Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
   for(const [kind,line] of roads.roads)L.polyline(line,{weight:kind==='main'?5:1.5,color:'#d2dacf',interactive:false}).addTo(map);
   cells=L.layerGroup().addTo(map);markers=L.layerGroup().addTo(map);
   mesh=FloridaSimulation.network({sites:data.geometry},data.physics);
   locations=FloridaCellMap.geometry(data.geometry,roads);
   $('scores').onclick=e=>{
     const key=e.target.closest('button')?.dataset.key;if(!key)return;
     $('metric').value=key==='delay'?'delay':'count';
     if(key!=='delay')$('dir').value=key+'bound';
     update();
   };
   $('matrix').onclick=e=>{const tr=e.target.closest('[data-i]');if(tr)select(Number(tr.dataset.i));};
   function interval(e){
     const id=e.target.closest('[data-bin]')?.dataset.bin;
     if(id)chooseBin(Number(id));
   }
   $('plots').onclick=$('rows').onclick=interval;
   $('plots').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();interval(e);}};
   $('fit').onclick=fit;
   $('download').onclick=()=>{
     const url=URL.createObjectURL(new Blob([data.csv],{type:'text/csv;charset=utf-8'}));
     const a=document.createElement('a');a.href=url;a.download='SR436-westbound-replay.csv';a.click();
     setTimeout(()=>URL.revokeObjectURL(url),1000);
   };
   update();fit();map.on('zoomend',drawMarkers);map.on('resize',fit);
   $('download').disabled=false;$('status').hidden=true;
 }
 start().catch(error=>{$('status').textContent='Cannot display the local replay. '+error.message;$('report').hidden=true;console.error(error);});
})();
