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
 let plazaStudy,arrivalStudy,coverageStudy,cellZoom=null,cellModel;
 let turnStudy,accessView=null,choices,choiceSpan='full',mixKey=null;
 const plazaGates=()=>[locations(mesh.cells[134]).coords.at(-1),locations(mesh.cells[132]).coords[0]];
 let rightPacket,rightMode=false;
 let movementStudy,sharedPacket,shared=false,jointStudy,graphPacket,graphMode=false;
 let localStudy,hattawayBounds,local=false,gateDistance=30,defaultKey;
 let packet,clockPacket,roadTime,missingStudy,clock=false,isTrial=false,previousDate=null,plazaBias;
 const atHattaway=()=>local&&dir==='westbound'&&site===1;
 const beforeInput=r=>{
   if(local||isTrial||r.i!==6||r.direction!=='westbound'||mode==='timing')return r.ref.count;
   return gate[$('date').value].rows.find(x=>x.i===6&&x.direction===r.direction&&x.bin===r.bin).original.count;
 };
 function entryTotals(list){
   if(list[0].boundary)return [sum(list.map(beforeInput)),sum(list.map(r=>r.ref.count))];
   return modes[mode].map(k=>sum(list.map(r=>r[k].count)));
 }
 const controls=['date','mode','dir','metric','bin','layer','site'];
 // Use neutral ink for sub-display changes. The actual decision uses the
 // archived 1e-8 tolerance, and the CSV retains full precision.
 const tone=delta=>delta===null||Math.abs(delta)<(isTrial ? .0001 : tolerance)?'neutral':delta<0?'low':'high';
 const fmt=(s,d=2)=>s.n?num(s.before,d)+' → '+num(s.after,d):'—';
 const table=(columns,rows)=>'<table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+
    '</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
 const row=items=>'<tr>'+items.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
 const cell=s=>'<td class="'+tone(s.change)+'">'+fmt(s,isTrial&&Math.abs(s.change)>tolerance&&Math.abs(s.change)<.01?4:2)+' <small>(' +s.n+')</small></td>';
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
   $('decision').innerHTML=rightMode?RightTurn.headline(p):graphMode?GraphPilot.headline(p):shared?SharedTurn.headline(p):clock?PlazaClock.headline(p):isTrial?DischargeReview.headline(p):'<b>'+start+'–'+time(p.start+3600)+' · Full-hour mean absolute errors.</b> '+(local?'Plaza’s calibrated delay is shown alongside the current CTM. Physical flows and densities stay fixed. Hattaway’s short segments are scored separately.':text[mode]);
   $('scores').innerHTML=Object.entries(names).map(([key,title])=>{
     const v=s[key],d=key==='delay',active=d?metric==='delay':metric==='count'&&dir===key+'bound';
     const amount=Math.abs(v.change);
     const note=amount<tolerance?'Unchanged':((shared||graphMode||rightMode)&&amount<.00001?amount.toExponential(2):num(amount,isTrial?5:amount<.01?4:2))+(v.change<0?' lower':' higher');
     return '<button data-key="'+key+'" class="score'+(active?' active':'')+'" aria-pressed="'+active+'"><span class="title">'+title+
       '</span><strong>'+fmt(v,isTrial?4:amount>tolerance&&amount<.01?3:2)+'</strong><small>'+(d?'s/vehicle · both directions':'vehicles / 5 min')+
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
   if(isTrial&&Math.abs(s.change)>=tolerance&&Math.abs(s.change)<.0001)return num(s.before,2)+' · |Δ| < 0.0001';
   const digits=rightMode&&Math.abs(s.change)<.01&&Math.abs(s.change)>tolerance?4:s.before.toFixed(2)===s.after.toFixed(2)&&Math.abs(s.change)>tolerance?(isTrial?4:3):2;
   return fmt(s,digits);
 }
 function plazaLabels(width){
   const w=PlazaCells.span(plazaStudy,bin),small=width<650;
   const size=Math.min(small?102:173,Math.floor(width*.29));
   for(const [i,c] of plazaStudy.cells.entries()){
     const points=locations(mesh.cells[c.id]).coords;
     const a=map.latLngToContainerPoint(points[0]),b=map.latLngToContainerPoint(points.at(-1));
     const mid=a.add(b).divideBy(2),origin=map.containerPointToLatLng(mid);
     const active=cellZoom===c.id,stroke=active?'#007363':'#728785';
     const position=L.point(width*(.5+(1-i)*.31),mid.y+(small?71:-76));
     const center=map.containerPointToLatLng(position);
     const distance=-c.start+'–'+(-c.end)+' m';
     const floor=num(w.minimum[i],1),model=num(w.simulated[cellModel][i],1);
     const title=distance+' upstream · Observed minimum '+floor+' · '+PlazaCells.names[cellModel]+' '+model+' vehicle-seconds';
     const html='<b>'+distance+'</b><span><i class="measuredFloor"></i>'+(small?'':'Observed ≥ ')+floor+
       '</span><span><i class="simulatedTime"></i>'+(small?'':'Model ')+model+'</span>';
     const icon=L.divIcon({html,className:'plazaTimes'+(active?' chosen':''),iconSize:[size,small?67:76]});
     L.polyline([origin,center],{color:stroke,weight:1.7,interactive:false}).addTo(markers);
     L.circleMarker(origin,{radius:active?5:3,fillColor:stroke,color:'white',weight:1.5,fillOpacity:1,interactive:false}).addTo(markers);
     const pin=L.marker(center,{icon,title,keyboard:true,autoPanOnFocus:false,zIndexOffset:active?400:0})
       .on('click',()=>locateCell(c.id)).addTo(markers);
     const handle=pin.getElement();
     handle.setAttribute('aria-label',title);
     handle.setAttribute('aria-pressed',String(active));
     handle.addEventListener('keydown',e=>{
       if(e.key!=='Enter'&&e.key!==' ')return;
       e.preventDefault();e.stopPropagation();locateCell(c.id);
       $('map').querySelector('.plazaTimes.chosen')?.focus({preventScroll:true});
     });
   }
 }
 function drawMarkers(){
   markers.clearLayers();
   const width=map.getSize().x;
   if(accessView){PalmTurn.draw(turnStudy,accessView,coord(data.geometry[4]),plazaGates(),map,markers);return;}
   if(cellZoom!==null){plazaLabels(width);return;}
   const points=data.geometry.map(g=>map.latLngToContainerPoint(coord(g)));
   const place=CtmLabels.layout(map.getSize(),points,site);
   data.geometry.forEach((g,i)=>{
     const list=siteRows(i),s=summary(list,metric==='entries'?'count':metric,mode);
     const coverage=local&&i===1&&dir==='westbound'&&metric!=='entries';
     const tag=coverage?ApproachReview.reach(p.h,70,bin).pct+' → '+ApproachReview.reach(p.h,gateDistance,bin).pct:markerText(list,s);
     const active=i===site,origin=coord(g);
     const shown=isTrial&&bin?DischargeReview.tag(list[0],metric):'';
     const {small,x,y,w,h}=place(i,!!shown,coverage||metric==='entries'&&!s.n);
     const center=map.containerPointToLatLng(L.point(x,y));
     if(!small){
       L.polyline([origin,center],{color:'#718d81',weight:1.2,interactive:false}).addTo(markers);
       L.circleMarker(origin,{radius:4,weight:1.5,color:'white',fillColor:'#153f40',fillOpacity:1}).addTo(markers);
     }
     const entries=metric==='entries',input=entries&&list[0].boundary;
     const title=g.name+' · '+tag+' · '+(shown?shown+' · ':'')+(coverage?'Track coverage':entries?(input?'Demand input':'Modeled entries')+' · '+sum(list.map(r=>r.ref.count))+' detected':'Error · '+s.n+(s.n===1?' pair':' pairs'));
     const html=small?String(i+1):'<b>'+g.name+'</b>'+(coverage?'Seen · 60 → '+(gateDistance-10)+' m':input?'Input':entries&&!s.n?'CTM only':'')+'<span>'+tag.replace('<','&lt;')+'</span>'+(shown?'<small>'+shown+'</small>':'');
     const icon=L.divIcon({html,className:'pinWB '+(coverage?'vol':entries?(input||!s.n?'neutral':'vol'):tone(s.change))+(small?' compact':'')+(active?' active':''),iconSize:[w,h]});
     const pin=L.marker(center,{icon,title,keyboard:true,zIndexOffset:active?500:0,autoPanOnFocus:false})
       .bindTooltip(title).on('click',()=>select(i)).addTo(markers);
     pin.getElement().setAttribute('aria-label',title);
   });
 }
 function fit(){
   map.fitBounds(data.geometry.map(coord),{padding:CtmLabels.padding(map.getSize().x),animate:false,maxZoom:19});
   drawMarkers();
 }
 function zoomPlaza(){
   const route=plazaStudy.cells.flatMap(c=>locations(mesh.cells[c.id]).coords);
   const pad=Math.min(64,map.getSize().x*.12);
   map.fitBounds(route,{padding:[pad,70],animate:false,maxZoom:21});
   drawMarkers();
 }
 function zoomAccess(){
   const points=PalmTurn.extent(turnStudy,accessView,coord(data.geometry[4]),plazaGates());
   map.fitBounds(points,{padding:[Math.min(65,map.getSize().x*.12),60],maxZoom:21,animate:false});
   drawMarkers();
 }
 function access(view){
   if($('palmAccess').hidden)return;
   cellZoom=null;accessView=view;
   update();
   if(view)zoomAccess();else fit();
   history.replaceState(null,'',location.search+'#overview');
   $('overview').scrollIntoView({block:'start'});
   const trigger=view&&$('palmInfo').querySelector('button[aria-pressed="true"]');
   (trigger||$('palmAccess')).focus({preventScroll:true});
 }
 function locateCell(id){
   if($('plazaCells').hidden||!plazaStudy?.cells.some(c=>c.id===id))return;
   accessView=null;cellZoom=id;
   update();zoomPlaza();
   history.replaceState(null,'',location.search+'#overview');
   $('overview').scrollIntoView({block:'start'});
   $('cellLink').focus({preventScroll:true});
 }
 function drawMap(){
   cells.clearLayers();
   const field=modes[mode][$('layer').value==='before'?0:1],bands=p.density[field];
   for(const c of mesh.cells){
     if(c.approach.endsWith(dir==='westbound'?'W':'E'))continue;
     const v=bin?bands[bin-1][c.id]:sum(bands.map(a=>a[c.id]))/12;
     const f=locations(c),color=['#aecbd7','#82adc1','#5187ab','#24618b','#163954'][[10,25,50,90].filter(t=>v>=t).length];
     const nearPlaza=cellZoom!==null&&c.approach==='4E'&&c.inside;
     if(nearPlaza)L.polyline(f.coords,{weight:17,color:cellZoom===c.id?'#007363':'#a0bdb6',
       lineCap:'butt',interactive:false,opacity:1}).addTo(cells);
     L.polyline(f.coords,{weight:nearPlaza?10:c.inside?5:4,color,opacity:.96,
       lineCap:nearPlaza?'butt':'round',className:nearPlaza?'plazaCell'+c.id:''})
       .bindTooltip(f.site.name+' · '+c.group+' · '+num(c.dx,1)+' m · '+c.lanes+' lanes<br>'+num(v,1)+' veh/km/lane · '+f.basis)
       .on('click',()=>nearPlaza?locateCell(c.id):select(parseInt(c.approach,10))).addTo(cells);
   }
   const entries=metric==='entries';
   $('maptitle').textContent=label(dir)+' '+(entries?'entries':metric==='count'?'entry error':'delay error')+' · '+activeTime();
   $('legend').hidden=entries;
   $('units').textContent=(bin?'Absolute':'Mean absolute')+' error before → after · '+(metric==='count'?'vehicles / 5 min':'seconds / vehicle');
   $('mapnote').textContent='Select a marker for details. Blue cells show simulated density. Geometry is approximate.';
   if(entries){
     $('units').textContent='CTM entries before → after · vehicles per '+(bin?'5 minutes':'hour');
     $('mapnote').textContent='CTM only means no paired count score. Blue cells show density on approximate streets.';
   }
   if(isTrial){
     $('units').textContent=$('units').textContent.replace('before → after',rightMode?'timed CTM → rejected right-turn trial':graphMode?'timed CTM → rejected graph pilot':clock?'timed CTM → '+PlazaClock.title(p):'timed CTM → rejected trial');
     $('mapnote').textContent='Blue cells show physical CTM density. The lanes and signal assignments are approximate. Choose a marker to inspect the five-minute records.';
   }
   if(local){
     const adjusted=dir==='westbound'&&metric==='delay';
     if(!entries)$('units').textContent=$('units').textContent.replace('before → after',
       adjusted?'timed CTM → Plaza adjustment only':'timed CTM → unchanged');
     else $('units').textContent='CTM entries before → after · vehicles per '+(bin?'5 minutes':'hour')+' · No flow changes';
     if(dir==='westbound'){
       $('mapnote').textContent=entries?
         'Hattaway’s marker uses the full 60 m. The selected segment appears separately below. CTM only means unscored.':
         'Hattaway shows track coverage (%) by segment length. Other labels show error. Blue cells show modeled density.';
     }
   }
   if(entries)$('mapnote').textContent+=' Input markers show supplied demand. The model can admit fewer vehicles during a queue.';
   if(cellZoom!==null){
     $('legend').hidden=true;
     $('maptitle').textContent='Plaza Entrance · Westbound ← · '+activeTime();
     $('units').innerHTML='<span class="plazaUnits"><i class="measuredFloor"></i>Observed minimum &nbsp; <i class="simulatedTime"></i>'+
       PlazaCells.names[cellModel]+' &nbsp; · &nbsp; Vehicle-seconds per 20 m cell</span>';
     $('mapnote').textContent='Distances are upstream of the approximate signal position. Blue fill shows modeled density.';
   }
   if(accessView){
     $('legend').hidden=true;
     $('maptitle').textContent='Palm Springs to Plaza · Westbound ←';
     $('units').textContent='Nov 24 · '+activeTime()+' · Mapped access and simulated flow';
     $('mapnote').textContent='Approximate positions from OpenStreetMap. Blue cells show CTM density. Mapped turns do not establish turn volume or signal permission.';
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
   if(isTrial&&k==='delay')valid.push(...rows.filter(r=>r.applied).map(r=>r.estimate).filter(Number.isFinite));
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
     const bars=local&&(atHattaway()||k==='count'||site!==4||dir!=='westbound')?[[v.x,-4,'#af6c30']]:
       [[v.x,-9,'#af6c30'],[v.y,1,'#276ca3']];
     for(const [val,dx,color] of bars){
       if(!Number.isFinite(val))continue;
       svg+='<rect x="'+(mid+dx)+'" y="'+Math.min(y(val),y(0))+'" width="8" height="'+Math.abs(y(val)-y(0))+'" fill="'+color+'"/>';
     }
     if(Number.isFinite(v.obs))svg+='<circle cx="'+mid+'" cy="'+y(v.obs)+'" r="4.1" fill="#143f41" stroke="white" stroke-width="1.2"/>';
     if(isTrial&&k==='delay'&&r.applied&&Number.isFinite(r.estimate))
       svg+='<path d="M'+(mid+10)+' '+(y(r.estimate)-5)+'l5 5 -5 5 -5 -5z" fill="#565e69" stroke="white" stroke-width="1"/>';
     if(j%2===0)svg+='<text x="'+mid+'" y="190" text-anchor="middle">'+a.slice(0,5)+'</text>';
     const hint=a+' · Recorded '+num(v.obs)+(isTrial?' · Timed CTM '+num(v.x,3)+' · Trial '+num(v.y,3)+
       (k==='delay'&&r.applied?' · Separate estimate '+num(r.estimate,3):''):local?' · CTM '+num(v.x)+(bars.length>1?' · Calibrated '+num(v.y):''):' · Before '+num(v.x)+' · After '+num(v.y))+(v.why.length?' · '+v.why.join(', '):'');
     svg+='<rect tabindex="0" role="button" aria-label="'+hint+'" data-bin="'+(j+1)+'" x="'+x+'" y="4" width="'+step+'" height="174" fill="transparent"><title>'+hint+'</title></rect>';
   });
   if(graphMode)svg+='<path d="M'+(left+4*step)+' 11v159" stroke="#657c74" stroke-dasharray="4 3"/>';
   if(isTrial)svg+='<path d="M'+(left+6*step)+' 11v159" stroke="#657c74" stroke-dasharray="4 3"/>';
   return '<div><h3>'+title+'</h3>'+svg+'</svg></div>';
 }
 function detail(){
   const current=siteRows(site),all=atHattaway()?p.h.shorter[gateDistance].rows:p.rows.filter(r=>r.direction===dir&&r.i===site);
   const g=data.geometry[site],selectedMetric=metric==='entries'?'count':metric,s=summary(current,selectedMetric,mode);
   const total=k=>sum(current.map(r=>r[k].count));
   const [a,b]=modes[mode],boundary=current[0].boundary;
   const why=Array.from(new Set(current.flatMap(r=>values(r,selectedMetric,mode).why)));
   const input=boundary&&selectedMetric==='count';
   const line=s.n?(selectedMetric==='count'?'Entry':'Delay')+' error '+fmt(s,isTrial&&Math.abs(s.change)<.01&&Math.abs(s.change)>tolerance?4:2)+' across '+s.n+' paired interval'+(s.n===1?'':'s')+'.':
     (input?'Boundary counts supply demand and cannot earn prediction credit.':'No paired score. '+why.join(' · ')+'.');
   const supplied=sum(current.map(beforeInput)),entryScore=summary(current,'count',mode);
   const counts=boundary?'Supplied entries '+num(supplied,0)+' → '+num(total('ref'),0)+'.':
     'Modeled entries '+num(total(a),1)+' → '+num(total(b),1)+' · '+num(total('ref'),0)+' detected'+(entryScore.n<current.length?' (includes unscored intervals).':'.');
   const message=local&&bin?ApproachReview.observation(current[0]):line+' '+counts;
   $('selected').innerHTML='<b>'+g.name+' · '+label(dir)+'</b> &nbsp; '+message;
   $('place').textContent=g.name+' · '+label(dir)+(atHattaway()?' · Final '+(gateDistance-10)+' m':'');
   if(atHattaway()){
     const a=ApproachReview.reach(p.h,gateDistance,bin);
     $('selected').textContent='Hattaway westbound · '+a.n+' of '+a.stop+' downstream tracks traversed the selected '+(gateDistance-10)+' m segment. The original 60 m result stays unscored.';
   }
   if(local&&bin){
     const selected=all.find(r=>r.bin===bin);
     if(atHattaway())$('selected').innerHTML+='<br>'+ApproachReview.observation(selected);
     $('selected').innerHTML+=ApproachReview.intervalNote(selected,atHattaway()?gateDistance-10:60);
   }
   const notes=[];
   if(boundary)notes.push('External demand. Only eligible delays can be scored.');
   if(site===1&&dir==='westbound')notes.push(atHattaway()?'The graph and table compare the same '+(gateDistance-10)+' m in the recordings and the physical CTM.':'In every interval, fewer than half of downstream detections could be followed back to the entry gate.');
   if(current[0].assumed||site===2||site===4)notes.push('The through-phase assignment is assumed.');
   const delay=summary(all,'delay',mode);
   if(delay.n&&delay.change>tolerance){
     const digits=isTrial&&delay.change<.01?5:2;
     notes.push((isTrial?'Full-hour local':'Local')+' delay error rose from '+num(delay.before,digits)+' to '+num(delay.after,digits)+' s/vehicle.');
   }
   if(local){
     notes.push('Signed errors are model minus recorded. Linked means a continuous crossing of both gates. Each ratio uses downstream detections from that gate check. Signal seconds are those used for scoring.');
     if(site===4&&dir==='westbound')notes.push('Delay errors show CTM → separate estimate when applied. An adjustment cannot make an excluded interval eligible.');
   }
   notes.push('Charts show all 12 intervals in America/New_York.');
   $('support').textContent=notes.join(' ');
   $('dischargeTables').hidden=$('dischargeSupport').hidden=!isTrial;
   $('estimateLabel').hidden=shared||graphMode||rightMode||!(isTrial&&metric==='delay'&&site===4&&dir==='westbound');
   if(isTrial){
     if(bin)$('selected').innerHTML='<b>'+g.name+' · '+label(dir)+'</b> &nbsp; '+line;
     $('selected').innerHTML+=DischargeReview.highlight(current,metric);
     $('chartkey').innerHTML=graphMode?
       '<i style="background:#143f41"></i>Recorded <i style="background:#af6c30"></i>Timed CTM <i style="background:#276ca3"></i>Graph CTM · Shading marks unscored intervals. Dashed lines separate training, validation and the final 30 minutes.':
       DischargeReview.legend(!shared&&!rightMode&&site===4&&dir==='westbound',rightMode?'Right-turn trial':shared?'Shared-lane trial':clock?PlazaClock.title(p):undefined);
     if(clock)$('selected').innerHTML+=PlazaClock.signal(current);
     $('plots').innerHTML=chart(all,'count')+chart(all,'delay');
     $('rows').innerHTML=shared||graphMode||rightMode?SharedTurn.intervals(all,bin,metric):DischargeReview.intervalTable(all,bin,metric);
     $('coverageRows').innerHTML=graphMode?GraphPilot.support(all,bin):(shared||rightMode)?SharedTurn.support(all,bin,rightMode):DischargeReview.support(all,bin,clock);
     for(const btn of $('dischargeTables').querySelectorAll('[data-error]'))
       btn.setAttribute('aria-pressed',String(btn.dataset.error===selectedMetric));
     return;
   }
   const showCalibration=local&&site===4&&dir==='westbound';
   $('chartkey').innerHTML=local?'<i style="background:#143f41"></i>Recorded <i style="background:#af6c30"></i>Physical CTM '+
     (showCalibration?'<i style="background:#276ca3"></i>Calibrated delay ':'')+' · Shaded intervals are unscored':defaultKey;
   $('plots').innerHTML=chart(all,'count')+chart(all,'delay');
   if(local){
     const head=['Start · NY','Measured entries','CTM entries','Measured delay','CTM delay'];
     if(showCalibration)head.push('Estimate');
     $('rows').innerHTML=table([...head,'Signal','Entry error · veh','Delay error · s/veh'],
       all.map(r=>ApproachReview.localRow(r,bin,showCalibration)));
     return;
   }
   $('rows').innerHTML=table(['Start','Entries observed','Before','After','Delay observed','Before','After','Exclusions'],
     all.map(r=>{
       const c=values(r,'count',mode),d=values(r,'delay',mode);
       const notes=[c.why.length?'Entries · '+c.why.join(', '):'',d.why.length?'Delay · '+d.why.join(', '):''].filter(Boolean);
       return '<tr class="'+(r.bin===bin?'current':'')+'"><td><button data-bin="'+r.bin+'">'+time(r.start)+'</button></td>'+
         [c.obs,c.x,c.y,d.obs,d.x,d.y].map(v=>'<td>'+num(v)+'</td>').join('')+'<td>'+(notes.join('<br>')||'—')+'</td></tr>';
     }));
 }
 function method(){
   if(rightMode){
     $('method').textContent='The trial limits right-turn speed on green using the first half’s moving approach observations. Each limit uses the 85th percentile of at least five eligible tracks over at least two intervals at the same approach. No change to red, missing or yellow signals, downstream capacity or the measurement gates.';
     $('stages').innerHTML=SharedTurn.stages(p);
     $('sensitivity').textContent='Both direction count errors had to stay level or fall while pooled delay error fell. The last 30 minutes failed on delay and westbound counts. This hour also informed calibration. The retained CTM remains unchanged.';
     return;
   }
   if(graphMode){
     $('method').textContent='The graph uses neighboring cell occupancy and signal status to divide traffic among movements within a shared lane group. It cannot change the accepted total at that step, cross a red or unknown stop line or modify the signal schedule. We fitted six shared weights on the first four November bins. All later checks used those fixed weights.';
     $('stages').innerHTML=GraphPilot.stages(p);
     $('sensitivity').textContent='The pilot had to lower pooled delay error without increasing eastbound or westbound count error or changing the observation sample. The numerical tolerance was 10⁻⁸. The underlying calibration used this hour. The last 30 minutes check the fitted graph within that same recording. The timed CTM remains in use.';
     return;
   }
   if(shared){
     $('method').textContent='At a shared stop cell with through green and a separate red left turn, the trial lets green traffic use up to the capacity of all but one lane when that increases the offer. Sending speed, storage, supply, demand, turning shares, recovered signals and scoring gates stay fixed. A separate turn lane, unknown signal or yellow does not trigger the change.';
     $('stages').innerHTML=SharedTurn.stages(p);
     $('sensitivity').textContent='Lower pooled delay error was required without raising either directional count error or changing which records qualified. The first half passed. The later half failed, mainly on eastbound counts. The westbound change is below display precision but exceeds the fixed 10⁻⁸ tolerance. This is a retrospective November check. The trial did not advance to December.';
     return;
   }
   if(clock){
     $('method').textContent='Only the missing seconds at Plaza change in these scenarios. A shared yellow receipt on phases 2 and 6 suggests when green could have ended. It cannot confirm continuous green. We kept the reported states, movement assignments, demands and scoring coverage fixed. The separate delay estimate uses this November recording for calibration.';
     $('stages').innerHTML=PlazaClock.stages(clockPacket,p);
     $('sensitivity').textContent=PlazaClock.sensitivity(p);
     return;
   }
   if(isTrial){
     $('method').textContent='A queue at Plaza westbound triggered a gradual increase in service after a reported green start. Both durations use the same demand, signals, cells and scoring intervals as the timed baseline. The separate empirical estimate uses November observations directly and stays outside simulation.';
     $('stages').innerHTML=DischargeReview.stages(packet,p);
     $('sensitivity').textContent='The first 30 minutes selected the '+num(packet.trials[packet.selected-1].duration)+' s ramp before the later comparison. Both trials exceeded the westbound count limit in the later half. The displayed setting passed '+p.omissions.filter(x=>x.pass).length+' of 10 checks omitting a consecutive 15-minute block. These are overlapping sensitivity checks within November.';
     return;
   }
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
   local=$('mode').value==='local';
   clock=$('mode').value==='clock';
   const discharge=$('mode').value==='discharge';
   shared=$('mode').value==='shared';
   graphMode=$('mode').value==='graph';
   rightMode=$('mode').value==='right';
   const turningOn=discharge||clock||shared||graphMode||rightMode;
   if(turningOn&&!isTrial){
     previousDate=$('date').value;$('date').value='nov';setBins();
   }else if(isTrial&&!turningOn&&previousDate){
     $('date').value=previousDate;previousDate=null;setBins();
   }
   isTrial=turningOn;
   $('date').disabled=isTrial;
   $('studyHeading').textContent=rightMode?'SR-436 · Slower right turns on green':graphMode?'SR-436 · Graph CTM pilot':shared?'SR-436 · When left turns block a shared lane':clock?'What if green continued at Plaza Entrance?':isTrial?'SR-436 discharge test at seven intersections':'Westbound traffic at seven intersections';
   $('neutralLabel').textContent=isTrial?'No visible change or unscored':'Unchanged or unscored';
   $('rampPicker').hidden=!discharge;
   $('clockPicker').hidden=!clock;
   $('clockLink').hidden=clock||!clockPacket;
   $('dischargeLink').hidden=discharge||!packet;
   $('sharedLink').hidden=shared||!sharedPacket;
   $('graphLink').hidden=graphMode||!graphPacket;
   $('rightLink').hidden=rightMode||!rightPacket;
   $('sharedDetail').hidden=!shared&&!graphMode&&!rightMode;
   $('sharedDetail').textContent=rightMode?'Turn speeds, phase gaps and side streets ↓':graphMode?'Previous interval benchmark and side streets ↓':'Trial turns and side streets ↓';
   $('dischargeFocus').hidden=!isTrial;
   $('archiveNote').hidden=isTrial;
   $('exportError').hidden=true;
   $('download').textContent=shared||graphMode||rightMode?'Export five-minute comparison · CSV':clock?'Export both assumptions · CSV':isTrial?'Export both trials · CSV':'Export both hours · CSV';
   $('layer').options[0].textContent=rightMode?'Right-turn trial':graphMode?'Graph CTM':clock?'Assumption':isTrial?'Trial':'After';
   $('layer').options[1].textContent=isTrial?'Timed CTM':'Before';
   $('report').classList.toggle('trialView',isTrial);
   if(rightMode)p=rightPacket;
   else if(graphMode)p=graphPacket;
   else if(shared)p=sharedPacket;
   else if(clock)p=clockPacket.trials.find(t=>t.mode===$('assumption').value);
   else if(discharge)p=packet.trials[Number($('ramp').value)-1];
   else p=(local?localStudy:data).periods[$('date').value];
   site=Number($('site').value);bin=Number($('bin').value);
   // The optional views reuse phase/timed for baseline versus either
   // the separate adjustment (local) or a physical sensitivity trial.
   mode=local||isTrial?'full':$('mode').value;dir=$('dir').value;metric=$('metric').value;
   const termsOpen=$('turnTerms')?.open;
   $('dischargeFocus').innerHTML=rightMode?RightTurn.focus(p,bin,site,dir)+TurnTerms.render(p,site,dir,bin):graphMode?GraphPilot.focus(p,bin,site,dir,metric):shared?SharedTurn.focus(p,bin,site,dir,metric):clock?PlazaClock.focus(p,bin,site,dir,metric):
     discharge?DischargeReview.focus(p,bin,site,dir):'';
   if(rightMode&&termsOpen)$('turnTerms').open=true;
   const road=isTrial&&roadTime?.get(p);
   const panel=$('roadTime');
   $('roadLink').hidden=panel.hidden=!road;
   const open=panel.querySelector('details')?.open??false;
   panel.innerHTML=road?RoadTime.render(road,dir,bin,site,open):'';
   const missing=clock&&missingStudy?.get(p);
   const checkPanel=$('missingDelay');
   $('missingLink').hidden=checkPanel.hidden=!missing;
   const openCheck=checkPanel.querySelector('details')?.open??(location.hash==='#missingDelay');
   checkPanel.innerHTML=missing?MissingDelay.render(missing,site,dir,bin,openCheck):'';
   $('layer').disabled=local;
   $('compareLocal').hidden=!local;
   $('explainLocal').hidden=!local||dir!=='westbound'||![4,1].includes(site);
   const bound=atHattaway()&&hattawayBounds?.get(p);
   const section=$('hattawayBounds');
   $('boundsLink').hidden=section.hidden=!bound;
   const expandedBounds=section.querySelector('details')?.open??false;
   section.innerHTML=bound?HattawayBounds.render(bound,bin,expandedBounds):'';
   const biasVisible=local&&dir==='westbound'&&site===4&&$('date').value==='nov'&&plazaBias;
   $('plazaBias').hidden=!biasVisible;
   $('biasBody').innerHTML=biasVisible?PlazaBias.render(plazaBias,bin):'';
   const timing=$('plazaTiming');
   timing.hidden=!local||site!==4||dir!=='westbound'||!p.timing;
   const expanded=$('plazaRelease')?.open??(location.hash==='#plazaRelease');
   const recovering=$('plazaRecovery')?.open??(location.hash==='#plazaRecovery');
   timing.innerHTML=timing.hidden?'':PlazaTiming.render(p,bin)+(p.release?PlazaRelease.render(p,bin,expanded):'')+
     (p.recovery?PlazaRecovery.render(p,bin,recovering):'');
   $('reviewLink').hidden=local||!localStudy;
   $('reviewLink').href='?mode=local&dir=westbound&metric=delay&site=4&date='+$('date').value;
   if(local){
     ApproachReview.overview(p,bin,site,dir,gateDistance);
     if(atHattaway())ApproachReview.hattaway(p,bin,gateDistance);
     else if(site===4&&dir==='westbound')ApproachReview.plaza(p,bin);
   }
   const showCells=plazaStudy&&!shared&&!graphMode&&!rightMode&&(local||isTrial)&&p.start===plazaStudy.start&&site===4&&dir==='westbound';
   const eligible=turnStudy&&local&&p.start===turnStudy.start&&dir==='westbound'&&(site===4||site===5);
   $('palmAccess').hidden=!eligible;
   if(accessView&&!eligible){accessView=null;fit();}
   $('palmAccess').setAttribute('aria-pressed',String(!!accessView));
   $('palmInfo').hidden=!accessView;
   $('palmInfo').innerHTML=accessView?PalmTurn.render(turnStudy,accessView,bin):'';
   const cellPanel=$('plazaCells');
   cellPanel.hidden=$('cellLink').hidden=!showCells;
   if(!showCells&&cellZoom!==null){cellZoom=null;fit();}
   const detailOpen=cellPanel.querySelector('details')?.open??false;
   if(showCells){
     cellModel=local||$('layer').value==='before'?'timed':clock?p.mode:'ramp'+p.periods;
     cellPanel.innerHTML=PlazaCells.render(plazaStudy,cellModel,bin,cellZoom,detailOpen);
   }else cellPanel.innerHTML='';
   const supply=$('plazaSupply');
   supply.hidden=!(showCells&&arrivalStudy);
   $('supplyBody').innerHTML=supply.hidden?'':PlazaArrivals.render(arrivalStudy,cellModel,bin);
   $('plazaCoverage').hidden=supply.hidden||cellModel!=='timed'||!coverageStudy;
   showCoverage();
   $('cellLegend').hidden=cellZoom===null;
   if(cellZoom!==null){
     const w=PlazaCells.span(plazaStudy,bin),i=cellZoom-132,c=plazaStudy.cells[i];
     $('cellLegend').textContent='Plaza westbound · '+PlazaCells.length(c)+' upstream · '+activeTime()+
       ' · Observed minimum '+num(w.minimum[i],1)+' vs '+PlazaCells.names[cellModel]+' '+num(w.simulated[cellModel][i],1)+
       ' vehicle-seconds. Select another outlined cell or Fit corridor.';
   }
   const query=new URLSearchParams(controls.map(id=>[id,$(id).value]));
   if(local)query.set('gate',gateDistance);
   if(choices&&choiceSpan!=='full')query.set('window',choiceSpan);
   if(mixKey)query.set('mix',mixKey);
   if(!$('plazaCoverage').hidden&&$('coverageSlack').value!=='5')query.set('extraSeconds',$('coverageSlack').value);
   if(cellZoom!==null)query.set('cellId',cellZoom);
   if(accessView)query.set('accessView',accessView);
   if(clock)query.set('assumption',$('assumption').value);
   if(discharge)query.set('ramp',$('ramp').value);
   if(jointStudy&&$('date').value==='nov'&&$('jointSignals').open){
     query.set('targetPhase',$('jointTarget').value);query.set('sourcePhase',$('jointSource').value);
   }
   history.replaceState(null,'','?'+query+location.hash);
   scores();drawMap();matrix();detail();showChoice();showMovements();showJoint();showLedger();
   if(local)ApproachReview.method(localStudy,p);else method();
 }
 const errorPanels=new WeakMap();
 const ledgerFields=[['ledgerSite','site'],['ledgerBin','bin'],['ledgerDir','dir']];
 function showLedger(){
   const panel=$('errorLedger');
   panel.hidden=$('ledgerLink').hidden=!shared&&!graphMode&&!rightMode;
   if(panel.hidden||!panel.open)return;
   for(const [dest,src] of ledgerFields){
     if($(dest).innerHTML!==$(src).innerHTML)$(dest).innerHTML=$(src).innerHTML;
     $(dest).value=$(src).value;
   }
   try{
     if(!errorPanels.has(p))errorPanels.set(p,ErrorLedger.inspect(p));
     const results=errorPanels.get(p);
     $('ledgerBody').innerHTML=LedgerView.reading(results,site,dir,bin);
     $('ledgerInfluence').innerHTML=LedgerView.influence(results,site);
     $('ledgerAll').hidden=$('ledgerCsv').disabled=$('omitCsv').disabled=false;
   }catch{
     $('ledgerBody').textContent='Unable to reconcile this trial with the paired map scores. No breakdown is available.';
     $('ledgerInfluence').replaceChildren();
     $('ledgerAll').hidden=$('ledgerCsv').disabled=$('omitCsv').disabled=true;
   }
 }
 function showJoint(){
   const panel=$('jointSignals');
   panel.hidden=$('jointLink').hidden=!jointStudy||$('date').value!=='nov';
   if(panel.hidden||!panel.open){$('jointBody').replaceChildren();return;}
   for(const [k,c] of [['jointSite','site'],['jointBin','bin']]){
     if($(k).innerHTML!==$(c).innerHTML)$(k).innerHTML=$(c).innerHTML;
     $(k).value=$(c).value;
   }
   const target=Number($('jointTarget').value),source=Number($('jointSource').value);
   const open=$('jointBody').querySelector('details')?.open??false;
   $('jointBody').innerHTML=JointPhases.render(jointStudy,site,target,source,bin);
   $('jointBody').querySelector('details').open=open;
 }
 function showMovements(){
   if(!movementStudy||!$('movements').open)return;
   for(const [next,control] of [['turnSite','site'],['turnBin','bin'],['turnDate','date']]){
     if($(next).innerHTML!==$(control).innerHTML)$(next).innerHTML=$(control).innerHTML;
     $(next).disabled=$(control).disabled;
     $(next).value=$(control).value;
   }
   $('movementBody').innerHTML=FloridaMovements.render(movementStudy,$('date').value,site,bin,dir);
 }
 function showChoice(){
   if(!choices)return;
   $('choiceBody').innerHTML=CtmChoice.render(choices[$('date').value],choiceSpan,{site,dir,metric,bin});
 }
 function showCoverage(){
   $('coverageBody').innerHTML=$('plazaCoverage').hidden?'':PlazaCoverage.render(coverageStudy,bin,Number($('coverageSlack').value));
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
   defaultKey=$('chartkey').innerHTML;
   // Older installations may only have the Boston replay. A stale overlay
   // must not change the data or disable the original comparisons.
   try{
     const response=await fetch('/florida-simulation-local-approaches.local.json',{cache:'no-store'});
     if(response.ok){
       localStudy=ApproachReview.adapt(await response.json(),report);
       $('mode').add(new Option('Plaza delay + Hattaway gates','local'));
     }else if(params.get('mode')==='local')throw Error('The Plaza and Hattaway replay is unavailable');
   }catch(error){
     if(params.get('mode')==='local')throw error;
     console.warn('Local approach study unavailable',error.message);
   }
   if(localStudy){
     try{
       plazaBias=PlazaBias.inspect(localStudy,report);
     }catch(error){console.warn('November delay adjustment checks unavailable',error.message);}
     try{
       const groups=await fetch('/florida-simulation-hattaway-cohorts.local.json',{cache:'no-store'});
       if(groups.ok){
         ApproachReview.attachGroups(localStudy,await groups.json());
         const mix=await fetch('/florida-simulation-hattaway-mix.local.json',{cache:'no-store'});
         if(mix.ok)ApproachReview.attachMix(localStudy,await mix.json());
       }
     }catch(error){console.warn('Hattaway group comparison unavailable',error.message);}
     if(localStudy.periods.nov.h.groups){
       try{
         const response=await fetch('/florida-simulation-hattaway-bounds.local.json',{cache:'no-store'});
         if(response.ok)hattawayBounds=HattawayBounds.adapt(await response.json(),localStudy);
       }catch(error){console.warn('Hattaway travel time diagnostic unavailable',error.message);}
     }
   }
   if(localStudy){
     try{
       const waitStudy=await fetch('/florida-simulation-plaza-waits.local.json',{cache:'no-store'});
       if(waitStudy.ok)ApproachReview.attachWaits(localStudy,await waitStudy.json());
     }catch(error){console.warn('November Plaza detail unavailable',error.message);}
   }
   if(localStudy){
     try{
       const timing=await fetch('/florida-simulation-plaza-timing.local.json',{cache:'no-store'});
       if(timing.ok)PlazaTiming.attach(localStudy.periods.nov,await timing.json());
     }catch(error){console.warn('November Plaza timing unavailable',error.message);}
   }
   if(localStudy?.periods.nov.timing){
     try{
       const detail=await fetch('/florida-simulation-plaza-release.local.json',{cache:'no-store'});
       if(detail.ok)PlazaRelease.attach(localStudy.periods.nov,await detail.json());
     }catch(error){console.warn('Plaza release comparison unavailable',error.message);}
     try{
       const gaps=await fetch('/florida-simulation-plaza-recovery.local.json',{cache:'no-store'});
       if(gaps.ok)PlazaRecovery.attach(localStudy.periods.nov,await gaps.json());
     }catch(error){console.warn('November gap analysis unavailable',error.message);}
   }
   try{
     const trial=await fetch('/florida-simulation-discharge.local.json',{cache:'no-store'});
     if(trial.ok){
       packet=DischargeReview.adapt(await trial.json(),report,localStudy);
       $('mode').add(new Option('Green start · Nov 24 trials','discharge'));
       $('ramp').replaceChildren(...packet.trials.map(t=>new Option(num(t.duration)+' s'+(t.periods===packet.selected?' · Selected early':''),String(t.periods))));
       $('ramp').value=params.get('ramp')==='1'?'1':String(packet.selected);
       $('ramp').onchange=update;
     }else if(params.get('mode')==='discharge')throw Error('The November discharge view is unavailable');
   }catch(error){
     if(params.get('mode')==='discharge')throw error;
     console.warn('Discharge trials unavailable',error.message);
   }
   try{
     const response=await fetch('/florida-simulation-plaza-clock.local.json',{cache:'no-store'});
     if(response.ok){
       clockPacket=PlazaClock.adapt(await response.json(),report,localStudy);
       $('mode').add(new Option('Plaza signal gaps · Nov 24','clock'));
       $('assumption').value=params.get('assumption')==='yellow'?'yellow':'continuous';
       $('assumption').onchange=update;
     }else if(params.get('mode')==='clock')throw Error('The November signal assumptions are unavailable');
   }catch(error){
     if(params.get('mode')==='clock')throw error;
     console.warn('Signal comparison unavailable',error.message);
   }
   try{
     const response=await fetch('/florida-simulation-shared-turn.local.json',{cache:'no-store'});
     if(response.ok){
       sharedPacket=SharedTurn.adapt(await response.json(),report);
       $('mode').add(new Option('Shared lanes · Nov 24 trial','shared'));
     }else if(params.get('mode')==='shared')throw Error('The November shared-lane comparison is unavailable');
   }catch(error){
     if(params.get('mode')==='shared')throw error;
     console.warn('Shared-lane comparison unavailable',error.message);
   }
   try{
     const response=await fetch('/florida-simulation-graph-pilot.local.json',{cache:'no-store'});
     if(response.ok){
       graphPacket=GraphPilot.adapt(await response.json(),report);
       $('mode').add(new Option('Graph CTM · Nov 24 pilot','graph'));
     }else if(params.get('mode')==='graph')throw Error('The November graph study is unavailable');
   }catch(error){
     if(params.get('mode')==='graph')throw error;
     console.warn('Graph pilot unavailable',error.message);
   }
   try{
     const response=await fetch('/florida-simulation-right-turn.local.json',{cache:'no-store'});
     if(response.ok){
       rightPacket=RightTurn.adapt(await response.json(),report);
       $('mode').add(new Option('Right-turn speeds · Nov 24 trial','right'));
     }else if(params.get('mode')==='right')throw Error('The November right-turn comparison is unavailable');
   }catch(error){
     if(params.get('mode')==='right')throw error;
     console.warn('Right-turn comparison unavailable',error.message);
   }
   if([30,50,70].includes(Number(params.get('gate'))))gateDistance=Number(params.get('gate'));
   for(const id of controls){
     if(id==='bin')setBins();
     const focus=['local','discharge','clock'].includes(params.get('mode'));
     const defaults=params.get('mode')==='right'?{date:'nov',dir:'westbound',site:'4',metric:'delay'}:['shared','graph'].includes(params.get('mode'))?{date:'nov',dir:'eastbound',site:'5',metric:'delay'}:focus?{site:'4',metric:'delay',bin:params.get('mode')==='clock'?'6':null}:{site:'5'};
     const value=params.get(id)??defaults[id];
     if([...$(id).options].some(o=>o.value===value))$(id).value=value;
     $(id).onchange=()=>{
       if(id==='date')setBins();
       if(id==='mode'&&['shared','graph'].includes($('mode').value)){
         $('dir').value='eastbound';$('metric').value='delay';$('site').value='5';$('bin').value='0';
       }
       if(id==='mode'&&['local','discharge','clock','right'].includes($('mode').value)){
         $('dir').value='westbound';$('metric').value='delay';$('site').value='4';$('bin').value=$('mode').value==='clock'?'6':'0';
       }
       update();
     };
   }
   $('report').hidden=false;
   map=L.map('map',{zoomSnap:.1,minZoom:13,maxZoom:21,scrollWheelZoom:false}).setView([28.663,-81.378],16);
   map.attributionControl.setPrefix(false);
   map.attributionControl.addAttribution('Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
   for(const [kind,line] of roads.roads)L.polyline(line,{weight:kind==='main'?5:1.5,color:'#d2dacf',interactive:false}).addTo(map);
   cells=L.layerGroup().addTo(map);markers=L.layerGroup().addTo(map);
   mesh=FloridaSimulation.network({sites:data.geometry},data.physics);
   locations=FloridaCellMap.geometry(data.geometry,roads);
   try{
     const response=await fetch('/florida-simulation-movements.local.json',{cache:'no-store'});
     if(response.ok){
       const verified=FloridaMovements.adapt(await response.json(),data);
       for(const [next,control] of [['turnSite','site'],['turnBin','bin'],['turnDate','date']]){
         $(next).onchange=()=>{
           $(control).value=$(next).value;
           $(control).dispatchEvent(new Event('change'));
         };
       }
       $('turnCsv').onclick=()=>saveCsv(FloridaMovements.csv(verified,$('date').value,bin),
         'SR436-turns-'+$('date').value+'-'+(bin?'bin-'+bin:'hour')+'.csv');
       $('movementLink').onclick=()=>{$('movements').open=true;};
       movementStudy=verified;
     }
   }catch(error){console.warn('Movement coverage unavailable',error.message);}
   if(movementStudy)try{
     const response=await fetch('/florida-simulation-joint-phases.local.json',{cache:'no-store'});
     if(response.ok){
       const verified=JointPhases.adapt(await response.json(),movementStudy,sharedPacket);
       const target=$('jointTarget'),source=$('jointSource');
       const allow=v=>/^[1-8]$/.test(v);
       for(const el of [target,source])for(let id=1;id<=8;id++)el.add(new Option('P'+id,String(id)));
       target.value=allow(params.get('targetPhase'))?params.get('targetPhase'):$('dir').value==='eastbound'?'6':'2';
       const preferred=allow(params.get('sourcePhase'))?params.get('sourcePhase'):null;
       source.value=preferred&&preferred!==target.value?preferred:target.value==='2'?'6':'2';
       function distinct(){
         if(target.value===source.value)source.value=target.value==='2'?'6':'2';
         for(const o of source.options)o.disabled=o.value===target.value;
       }
       distinct();
       target.onchange=source.onchange=()=>{distinct();update();};
       $('jointSite').onchange=()=>select(Number($('jointSite').value));
       $('jointBin').onchange=()=>{$('bin').value=$('jointBin').value;update();};
       $('jointCsv').onclick=()=>saveCsv(JointPhases.csv(verified),'SR436-Nov24-phase-pairs.csv');
       $('jointLink').onclick=()=>{$('jointSignals').open=true;};
       jointStudy=verified;
     }else if(location.hash==='#jointSignals')throw Error('November signal evidence unavailable');
   }catch(error){
     if(location.hash==='#jointSignals')throw error;
     console.warn('Optional signal evidence unavailable',error.message);
   }
   if(clockPacket||packet){
     try{
       const response=await fetch('/florida-simulation-road-time.local.json',{cache:'no-store'});
       if(response.ok)roadTime=RoadTime.adapt(await response.json(),data,mesh,clockPacket,packet);
     }catch(error){console.warn('Optional road-time comparison unavailable',error.message);}
   }
   if(clockPacket){
     try{
       const response=await fetch('/florida-simulation-missing-delay.local.json',{cache:'no-store'});
       if(response.ok)missingStudy=MissingDelay.adapt(await response.json(),clockPacket,mesh);
     }catch(error){console.warn('Missing-data comparison unavailable',error.message);}
   }
   if(localStudy||clockPacket||packet){
     try{
       const response=await fetch('/florida-simulation-plaza-cells.local.json',{cache:'no-store'});
       if(response.ok){
         plazaStudy=PlazaCells.adapt(await response.json(),data,mesh,clockPacket,packet);
         const id=Number(params.get('cellId'));
         if(plazaStudy.cells.some(c=>c.id===id))cellZoom=id;
       }
     }catch(error){console.warn('Plaza cell comparison unavailable',error.message);}
   }
   if(plazaStudy){
     try{
       const response=await fetch('/florida-simulation-plaza-arrival-limits.local.json',{cache:'no-store'});
       if(response.ok)arrivalStudy=PlazaArrivals.adapt(await response.json(),plazaStudy,data,mesh);
     }catch(error){console.warn('Plaza arrival limits unavailable',error.message);}
   }
   if(arrivalStudy){
     try{
       const response=await fetch('/florida-simulation-plaza-coverage.local.json',{cache:'no-store'});
       if(response.ok){
         coverageStudy=PlazaCoverage.adapt(await response.json(),arrivalStudy,plazaStudy);
         for(const t of coverageStudy.tolerances)$('coverageSlack').add(new Option(t?'±'+t+(t===1?' second':' seconds'):'No extra time',t));
         const extra=params.get('extraSeconds');
         $('coverageSlack').value=coverageStudy.tolerances.map(String).includes(extra)?extra:5;
       }
     }catch(error){console.warn('Plaza unscaled coverage unavailable',error.message);}
   }
   if(coverageStudy){
     try{
       const response=await fetch('/florida-simulation-palm-turn.local.json',{cache:'no-store'});
       if(response.ok){
         turnStudy=PalmTurn.adapt(await response.json(),data,arrivalStudy,coverageStudy,mesh);
         const view=params.get('accessView');
         if(cellZoom===null&&Object.keys(PalmTurn.views).includes(view))accessView=view;
       }
     }catch(error){console.warn('Palm turn check unavailable',error.message);}
   }
   if(localStudy&&packet&&clockPacket){
     try{
       choices=CtmChoice.adapt(data,localStudy,packet,clockPacket);
       if(['early','later'].includes(params.get('window')))choiceSpan=params.get('window');
       $('modelChoice').hidden=$('compareChoice').hidden=false;
       $('modelChoice').open=location.hash==='#modelChoice';
     }catch(error){console.warn('CTM decision comparison unavailable',error.message);}
   }
   if(choices){
     try{
       const mix=CtmCoverage.adapt(choices);
       const body=$('mixBody'),button=$('mixButton'),grid=$('mixSummary');
       grid.innerHTML=CtmCoverage.summary(mix);
       function setMix(key,navigate){
         mixKey=key;
         button.setAttribute('aria-expanded',String(!!key));
         body.hidden=!key;
         if(key){
           $('mixDetail').innerHTML=CtmCoverage.detail(mix,key);
           for(const b of grid.querySelectorAll('[data-mix]'))b.setAttribute('aria-pressed',String(key===b.dataset.mix));
         }
         if(navigate){
           const query=new URLSearchParams(location.search);
           if(key)query.set('mix',key);else query.delete('mix');
           history.replaceState(null,'','?'+query+(key?'#siteMix':'#modelChoice'));
         }
       }
       const saved=params.get('mix');
       if(location.hash==='#siteMix')$('modelChoice').open=true;
       setMix(CtmCoverage.keys.includes(saved)?saved:location.hash==='#siteMix'?'east':null,false);
       button.onclick=()=>setMix(mixKey?null:'east',true);
       grid.onclick=e=>{
         const b=e.target.closest('[data-mix]');
         if(b)setMix(b.dataset.mix,true);
       };
       $('mixCsv').onclick=()=>saveCsv(CtmCoverage.csv(mix),'SR436-timed-CTM-coverage.csv');
       $('siteMix').hidden=false;
     }catch(error){console.warn('Approach coverage comparison unavailable',error.message);}
   }
   $('compareChoice').onclick=()=>{$('modelChoice').open=true;};
   $('choiceBody').onclick=e=>{
     const b=e.target.closest('button');
     if(!b||!choices)return;
     const day=$('date').value;
     if(b.hasAttribute('data-choice-csv')){
       saveCsv(CtmChoice.csv(choices[day]),'SR436-'+(day==='nov'?'Nov24':'Dec10')+'-CTM-comparison.csv');
       return;
     }
     if(!b.dataset.choiceSpan)return;
     choiceSpan=b.dataset.choiceSpan;
     const query=new URLSearchParams(location.search);
     if(choiceSpan==='full')query.delete('window');else query.set('window',choiceSpan);
     history.replaceState(null,'','?'+query+'#modelChoice');
     showChoice();
     $('choiceBody').querySelector('button[aria-pressed="true"]').focus({preventScroll:true});
   };
   $('palmAccess').onclick=()=>access(accessView?null:'link');
   $('palmInfo').onclick=e=>{
     const b=e.target.closest('button');
     if(!accessView||!b)return;
     if(b.hasAttribute('data-palm-csv'))saveCsv(PalmTurn.csv(turnStudy),'SR436-Nov24-Palm-turns.csv');
     if(b.hasAttribute('data-palm-view'))access(b.dataset.palmView);
   };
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
   $('compareLocal').onclick=e=>{
     const jump=e.target.closest('[data-jump]');if(!jump)return;
     $('dir').value='westbound';$('metric').value='delay';select(Number(jump.dataset.jump));
     $('explainLocal').scrollIntoView({block:'nearest'});
   };
   $('explainLocal').onclick=e=>{
     const b=e.target.closest('button');if(!b)return;
     if(b.hasAttribute('data-waits')){saveCsv(ApproachReview.waitCsv(p),'SR436-Plaza-november-waits.csv');return;}
     if(b.hasAttribute('data-groups')){saveCsv(ApproachReview.groupCsv(localStudy),'SR436-Hattaway-groups.csv');return;}
     if(b.dataset.gate){gateDistance=Number(b.dataset.gate);update();}
     else if(b.dataset.example){chooseBin(Number(b.dataset.example));$('maptitle').scrollIntoView({block:'start'});}
   };
   $('hattawayBounds').onclick=e=>{
     const b=e.target.closest('button'),panel=$('hattawayBounds');
     if(!b||panel.hidden)return;
     if(b.hasAttribute('data-bound-csv'))saveCsv(HattawayBounds.csv(hattawayBounds),'SR436-Hattaway-conditional-time.csv');
     else if(b.hasAttribute('data-bound-bin')){
       const n=b.dataset.boundBin;
       $('bin').value=n;$('metric').value='delay';update();
       panel.scrollIntoView({block:'start'});
       panel.querySelector('[data-bound-bin="'+n+'"]').focus({preventScroll:true});
     }
   };
   $('biasBody').onclick=e=>{
     const b=e.target.closest('button');
     if(!b||$('plazaBias').hidden)return;
     if(b.hasAttribute('data-bias-csv'))saveCsv(PlazaBias.csv(plazaBias),'SR436-Plaza-delay-checks-Nov24.csv');
     else if(b.dataset.biasBin){
       $('metric').value='delay';$('bin').value=b.dataset.biasBin;
       update();$('overview').scrollIntoView({block:'start'});
     }
   };
   $('plazaTiming').onclick=e=>{
     const b=e.target.closest('button');
     if(!b)return;
     if(b.hasAttribute('data-timing'))saveCsv(PlazaTiming.csv(p),'SR436-Plaza-westbound-5s-Nov24.csv');
     else if(b.hasAttribute('data-release'))saveCsv(PlazaRelease.csv(p),'SR436-Plaza-green-periods-Nov24.csv');
     else if(b.hasAttribute('data-gap-csv'))saveCsv(PlazaRecovery.csv(p),'SR436-Plaza-phase-gaps-Nov24.csv');
     else if(b.hasAttribute('data-gap-bin')){
       $('metric').value='delay';$('bin').value=b.dataset.gapBin;update();
       $('overview').scrollIntoView({block:'start'});
     }
     else if(b.hasAttribute('data-cycle')){
       chooseBin(Number(b.dataset.cycle));
       $('plazaTiming').scrollIntoView({block:'nearest'});
     }
   };
   $('dischargeTables').onclick=e=>{
     const key=e.target.closest('[data-error]')?.dataset.error;
     if(key){$('metric').value=key;update();}
   };
   $('plazaCells').onclick=e=>{
     const b=e.target.closest('button');
     if(!b||$('plazaCells').hidden)return;
     if(b.hasAttribute('data-plaza-csv'))saveCsv(PlazaCells.csv(plazaStudy),'SR436-Nov24-Plaza-cells.csv');
     else if(b.hasAttribute('data-plaza-locate'))locateCell(Number(b.dataset.plazaLocate));
     else if(b.hasAttribute('data-plaza-interval')){
       const n=b.dataset.plazaInterval;
       $('bin').value=n;$('metric').value='delay';update();
       $('plazaCells').scrollIntoView({block:'start'});
       $('plazaCells').querySelector('[data-plaza-interval="'+n+'"]').focus({preventScroll:true});
     }
   };
   $('supplyBody').onclick=e=>{
     const b=e.target.closest('button');
     if(!b||$('plazaSupply').hidden)return;
     if(b.hasAttribute('data-arrival-csv'))saveCsv(PlazaArrivals.csv(arrivalStudy),'SR436-Nov24-Plaza-arrival-limits.csv');
     else if(b.hasAttribute('data-arrival-interval')){
       const n=b.dataset.arrivalInterval;
       $('bin').value=n;$('metric').value='delay';update();
       history.replaceState(null,'',location.search+'#plazaSupply');
       $('plazaSupply').scrollIntoView({block:'start'});
       $('supplyBody').querySelector('[data-arrival-interval="'+n+'"]').focus({preventScroll:true});
     }
   };
   $('coverageSlack').onchange=()=>{
     showCoverage();
     const q=new URLSearchParams(location.search),s=$('coverageSlack').value;
     if(s==='5')q.delete('extraSeconds');else q.set('extraSeconds',s);
     history.replaceState(null,'','?'+q+'#plazaCoverage');
   };
   $('coverageCsv').onclick=()=>{
     if(!$('plazaCoverage').hidden)saveCsv(PlazaCoverage.csv(coverageStudy),'SR436-Nov24-Plaza-unscaled-coverage.csv');
   };
   $('plazaCoverage').onclick=e=>{
     const b=e.target.closest('[data-coverage-bin]');
     if(!b||$('plazaCoverage').hidden)return;
     $('bin').value=b.dataset.coverageBin;$('metric').value='delay';update();
     history.replaceState(null,'',location.search+'#plazaCoverage');
     $('plazaCoverage').scrollIntoView({block:'start'});
   };
   $('missingLink').onclick=()=>{
     const limits=$('missingDelay').querySelector('details');
     if(limits)limits.open=true;
   };
   $('missingDelay').onclick=e=>{
     const panel=$('missingDelay'),b=e.target.closest('button');
     if(!b||panel.hidden||!clock||!missingStudy?.has(p))return;
     if(b.hasAttribute('data-missing-csv'))saveCsv(MissingDelay.csv(missingStudy),'SR436-Nov24-missing-data.csv');
     else if(b.hasAttribute('data-missing-bands'))saveCsv(MissingDelay.ranges(missingStudy),'SR436-Nov24-error-ranges.csv');
     else if(b.hasAttribute('data-missing-site')){
       $('dir').value=b.dataset.missingDir;$('site').value=b.dataset.missingSite;
       $('metric').value='delay';$('bin').value=b.dataset.missingBin;update();
       panel.scrollIntoView({block:'start'});
       panel.querySelector('[aria-pressed="true"]').focus({preventScroll:true});
     }
   };
   $('roadTime').onclick=e=>{
     const b=e.target.closest('button');
     if(!b||!isTrial||!roadTime?.has(p))return;
     if(b.hasAttribute('data-road-csv')){
       const view=roadTime.get(p);
       saveCsv(RoadTime.csv(view),'SR436-Nov24-road-time-'+view.id+'.csv');
       return;
     }
     if(b.hasAttribute('data-road-hour'))$('bin').value='0';
     else if(b.dataset.roadDirection)$('dir').value=b.dataset.roadDirection;
     else{
       if(b.hasAttribute('data-road-gap')){
         $('bin').value='6';$('dir').value='westbound';
         $('site').value=b.dataset.roadGap;
       }else if(b.hasAttribute('data-road-site'))$('site').value=b.dataset.roadSite;
       else return;
       $('metric').value='delay';
       update();$('overview').scrollIntoView({block:'start'});
       $('fit').focus({preventScroll:true});
       return;
     }
     update();$('roadTime').scrollIntoView({block:'start'});
     const selector=b.hasAttribute('data-road-hour')?'[data-road-hour]':'[data-road-direction][aria-pressed=true]';
     $('roadTime').querySelector(selector).focus({preventScroll:true});
   };
   $('dischargeFocus').onclick=e=>{
     if(rightMode){
       if(e.target.closest('#termCsv'))saveCsv(TurnTerms.csv(p),'SR436-Nov24-turn-contributions.csv');
       if(e.target.closest('#rightEvidence'))saveCsv(RightTurn.exportEvidence(p),'SR436-Nov24-right-turn-evidence.csv');
       if(e.target.closest('#rightMoves'))saveCsv(SharedTurn.exportTurns(p),'SR436-Nov24-right-turn-movements.csv');
       return;
     }
     if(graphMode){
       const interval=e.target.closest('[data-graph-bin]');
       if(interval){
         $('dir').value='eastbound';$('metric').value='count';$('bin').value=interval.dataset.graphBin;
         select(4);$('overview').scrollIntoView({block:'start'});
         return;
       }
       if(e.target.closest('#graphMovements'))saveCsv(SharedTurn.exportTurns(p),'SR436-Nov24-graph-movements.csv');
       return;
     }
     if(shared){
       if(e.target.closest('#sharedMovements'))return saveCsv(SharedTurn.exportTurns(p),'SR436-Nov24-CTM-movements.csv');
       const item=e.target.closest('[data-share-site]');if(!item)return;
       if(item.dataset.shareBin)$('bin').value=item.dataset.shareBin;
       $('dir').value='eastbound';$('metric').value=item.dataset.shareMetric;select(Number(item.dataset.shareSite));
       $('overview').scrollIntoView({block:'start'});
       return;
     }
     const b=e.target.closest('[data-ramp-site]');if(!b)return;
     $('dir').value='westbound';$('metric').value=b.dataset.rampSite==='4'?'delay':'count';
     $('bin').value=b.dataset.rampBin;select(Number(b.dataset.rampSite));
     $('overview').scrollIntoView({block:'start'});
   };
   $('fit').onclick=()=>{
     if(cellZoom!==null||accessView){cellZoom=null;accessView=null;update();}
     fit();
   };
   function saveCsv(csv,name){
     const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
     const a=document.createElement('a');a.href=url;a.download=name;a.click();
     setTimeout(()=>URL.revokeObjectURL(url),1000);
   };
   for(const [dest,src] of ledgerFields)$(dest).onchange=()=>{
     $(src).value=$(dest).value;
     update();
   };
   $('ledgerLink').onclick=()=>{$('errorLedger').open=true;showLedger();};
   $('errorLedger').open=location.hash==='#errorLedger';
   $('errorLedger').ontoggle=showLedger;
   window.addEventListener('hashchange',()=>{
     if(location.hash==='#errorLedger'&&!$('errorLedger').hidden){
       $('errorLedger').open=true;showLedger();$('errorLedger').scrollIntoView();
     }
   });
   for(const id of ['ledgerCsv','omitCsv'])$(id).onclick=()=>{
     if(!errorPanels.has(p)||(!shared&&!graphMode&&!rightMode))return;
     const d=errorPanels.get(p),omit=id==='omitCsv';
     saveCsv(omit?ErrorLedger.exportSensitivity(d):ErrorLedger.exportPairs(d),
       'SR436-Nov24-'+d.trial+(omit?'-omissions.csv':'-delay-terms.csv'));
   };
   const studyName=()=>local?'SR436-Plaza-Hattaway':'SR436-westbound-replay';
   $('archiveCsv').onclick=()=>saveCsv(local?localStudy.csv:data.csv,studyName()+'.csv');
   $('download').onclick=()=>{
     if(rightMode)return saveCsv(SharedTurn.exportPairs(p),'SR436-Nov24-right-turn.csv');
     if(graphMode)return saveCsv(GraphPilot.exportPairs(p),'SR436-Nov24-graph-pilot.csv');
     if(shared)return saveCsv(SharedTurn.exportPairs(p),'SR436-Nov24-shared-lanes.csv');
     if(clock)return saveCsv(clockPacket.csv,'SR436-Nov24-Plaza-signal-assumptions.csv');
     if(isTrial)return saveCsv(packet.csv,'SR436-Nov24-discharge-trials.csv');
     let csv;
     try{
       csv=CtmGateCsv.build(local?localStudy:data,data.geometry,local);
     }catch{
       $('exportError').hidden=false;
       return;
     }
     $('exportError').hidden=true;
     saveCsv(csv,studyName()+'-by-gate.csv');
   };
   const frame=()=>accessView?zoomAccess():cellZoom===null?fit():zoomPlaza();
   if(movementStudy){
     $('movements').hidden=$('movementLink').hidden=false;
     $('movements').open=location.hash==='#movements';
     $('movements').ontoggle=showMovements;
   }
   if(jointStudy){
     $('jointSignals').open=location.hash==='#jointSignals'&&$('date').value==='nov';
     $('jointSignals').ontoggle=showJoint;
   }
   update();frame();map.on('zoomend',drawMarkers);map.on('resize',frame);
   $('download').disabled=false;$('status').hidden=true;
   if(location.hash==='#errorLedger'&&!$('errorLedger').hidden)$('errorLedger').scrollIntoView();
   if(location.hash==='#dischargeFocus'&&isTrial)$('dischargeFocus').scrollIntoView();
   if(['#overview','#detail'].includes(location.hash))$(location.hash.slice(1)).scrollIntoView();
   // These two sections are filled after the browser's initial anchor lookup.
   if(['#explainLocal','#plazaWaits'].includes(location.hash)&&!$('explainLocal').hidden)
     $(location.hash.slice(1))?.scrollIntoView();
   if(location.hash==='#jointSignals'&&jointStudy&&!$('jointSignals').hidden)$('jointSignals').scrollIntoView();
   if(location.hash==='#movements'&&movementStudy)$('movements').scrollIntoView();
   if(location.hash==='#modelChoice'&&choices)$('modelChoice').scrollIntoView();
   if(location.hash==='#siteMix'&&mixKey)$('siteMix').scrollIntoView();
   if(location.hash==='#plazaCells'&&!$('plazaCells').hidden)$('plazaCells').scrollIntoView();
   if(location.hash==='#plazaSupply'&&!$('plazaSupply').hidden){
     $('plazaSupply').querySelector('details').open=true;
     $('plazaSupply').scrollIntoView();
   }
   if(location.hash==='#plazaCoverage'&&!$('plazaCoverage').hidden){
     $('plazaSupply').querySelector('details').open=true;
     $('plazaCoverage').open=true;
     $('plazaCoverage').scrollIntoView();
   }
   if(location.hash==='#hattawayBounds'&&!$('hattawayBounds').hidden)$('hattawayBounds').scrollIntoView();
   if(location.hash==='#missingDelay'&&!$('missingDelay').hidden)$('missingDelay').scrollIntoView();
   if(location.hash==='#roadTime'&&!$('roadTime').hidden)$('roadTime').scrollIntoView();
   if(isTrial&&location.hash==='#dischargeFocus')$('dischargeFocus').scrollIntoView();
   if(location.hash==='#plazaTiming'&&!$('plazaTiming').hidden)$('plazaTiming').scrollIntoView();
   if(location.hash==='#plazaBias'&&!$('plazaBias').hidden){
     $('plazaBias').querySelector('details').open=true;
     $('plazaBias').scrollIntoView();
   }
   if(location.hash==='#plazaRelease')$('plazaRelease')?.scrollIntoView();
   if(location.hash==='#plazaRecovery')$('plazaRecovery')?.scrollIntoView();
 }
 start().catch(error=>{$('status').textContent='Cannot display the local replay. '+error.message;$('report').hidden=true;console.error(error);});
})();
