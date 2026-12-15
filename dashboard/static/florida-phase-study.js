'use strict';
(()=>{
 const $=id=>document.getElementById(id),val=id=>$(id).value;
 const finite=Number.isFinite,format=(x,k=2)=>finite(x)?x.toFixed(k):'—';
 const sum=a=>a.reduce((x,y)=>x+y,0),avg=a=>a.length?sum(a)/a.length:null;
 const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
 const paired=e=>finite(e.before)&&finite(e.after);
 const shade=x=>x==null||Math.abs(x)<1e-7?'#838c8e':x<0?'#007a69':'#b94725';
 const units={delay:'s/vehicle',count:'vehicles/5 min',queue:'m'};
 const title={delay:'Delay',count:'Entry count',queue:'Queue p95'};
 const dirName=d=>d==='eastbound'?'Eastbound':'Westbound';
 const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const grid=(head,rows)=>'<table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
 const tr=(a,active=false)=>'<tr'+(active?' class="current"':'')+'>'+a.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
 const siteRows=i=>period.rows.filter(r=>r.i===i&&r.direction===dir).sort((a,b)=>a.bin-b.bin);
 const shown=list=>list.filter(r=>!bin||r.bin===bin);
 const modelQueue=()=>!!period.four&&dir==='westbound'&&k==='queue';
 const originalDecision=$('decision').innerHTML;
 let data,period,idx,dir,k,bin,map,mesh,loc,marks,cells,supply,plaza,accounting,origins,sideService,waiting,heads,timeUse;

 function metric(list,key=k){
   const good=list.map(r=>r.errors[key]).filter(paired);
   const before=avg(good.map(x=>Math.abs(x.before))),after=avg(good.map(x=>Math.abs(x.after)));
   return {n:good.length,before,after,change:good.length?after-before:null};
 }
 function card(label,s,unit){
   return '<div class="score"><h3>'+label+'</h3><strong>'+format(s.before)+' → '+format(s.after)+'</strong>'+
     '<small>'+unit+' · '+s.n+' pairs · <b style="color:'+shade(s.change)+'">'+
     (s.change==null?'Unscored':Math.abs(s.change)<1e-7?'Unchanged':format(Math.abs(s.change))+(s.change<0?' lower':' higher'))+'</b></small></div>';
 }
 function overview(){
   const s=period.summary,t=period.byDirection;
   $('flowLink').hidden=!data.periods.boston||!!period.four;
   $('decision').innerHTML=period.four?'Both runs use the revised gate measurements and the <b>same 1,437 westbound entries at Boston</b>. Only the additional phase reports at Renaissance change. <a href="#flow">Inspect the Essex delays</a>.':originalDecision;
   $('download').textContent=period.four?'Export Boston scenario · CSV':'Export both hours · CSV';
   $('scores').innerHTML=card('Corridor delay error',s.delay,units.delay)+card('Eastbound count error',s.east,units.count)+card('Westbound count error',s.west,units.count);
   const render=(name,x)=>name+' <b style="color:'+shade(x.change)+'">'+format(x.before)+' → '+format(x.after)+'</b>';
   $('support').innerHTML='Whole hour · '+stamp(period.start)+'–'+stamp(period.end)+' Eastern · Mean absolute error on paired intervals. Delay in s/vehicle · '+
     render('Eastbound',t.eastbound)+' · '+render('Westbound',t.westbound)+'. '+s.delay.gain+' additional delay intervals and '+s.delay.loss+' lost intervals excluded.';
   const items=[['Corridor delay · s/vehicle',s.delay],['Eastbound delay · s/vehicle',t.eastbound],['Westbound delay · s/vehicle',t.westbound],
     ['Eastbound entries · vehicles/5 min',s.east],['Westbound entries · vehicles/5 min',s.west],[period.four?'Eastbound queue proxy · m':'Queue proxy · m',s.queue]];
   $('matrix').innerHTML=grid(['Full hour','Pairs','Added','Lost','MAE before','MAE after','Bias before','Bias after'],
     items.map(([name,x])=>tr([name,x.n,x.gain,x.loss,format(x.before),format(x.after),format(x.biasBefore),format(x.biasAfter)])));
 }
 function sensitivity(){
   const items=[['Corridor delay','delay'],['Eastbound delay','delay','eastbound'],['Westbound delay','delay','westbound'],
     ['Eastbound counts','count','eastbound'],['Westbound counts','count','westbound'],[period.four?'Eastbound queue proxy':'Queue proxy','queue']];
   $('sensitivity').innerHTML=grid(['Change in error','Full hour','Omit a site','Omit an interval'],items.map(([name,key,d])=>{
     const list=period.rows.filter(r=>!d||r.direction===d);
     const range=field=>{
       const deltas=[...new Set(list.map(r=>r[field]))].map(j=>metric(list.filter(r=>r[field]!==j),key).change).filter(finite);
       return deltas.length?format(Math.min(...deltas))+' to '+format(Math.max(...deltas)):'—';
     };
     return tr([name+' · '+units[key],format(metric(list,key).change),range('i'),range('bin')]);
   }));
 }
 function blockCheck(){
   $('blockCheck').hidden=!!period.four;
   if(period.four)return;
   const results=PhaseBlocks.analyze(period.rows),count=v=>v.toLocaleString('en-US');
   const labels=['Blocks','Selections','Delay error fell','EB count error rose','WB count error rose','All checks passed'];
   $('blockTable').innerHTML=grid(labels,results.map(t=>tr([t.blocks.length+' × '+t.minutes+' min',count(t.total),
     count(t.stats.delay.lower),count(t.stats.eb.higher),count(t.stats.wb.higher),
     '<b>'+format(100*t.pass/t.total,1)+'%</b> · '+count(t.pass)])));
   for(const row of $('blockTable').querySelectorAll('tbody tr')){
     for(const cell of row.cells)cell.dataset.label=labels[cell.cellIndex];
   }
   const ten=results[0],threshold=ten.stats.wb.threshold;
   const support=results.every(t=>t.eligible===t.total)?'All selections retained usable pairs. ':
     'Selections missing a required comparison cannot pass. ';
   const note=threshold.status==='boundary'?
     'Westbound count error can rise even when every block is kept. In the most sensitive case the ten-minute weights need to change by about '+format(100*threshold.radius,2)+'% up or down.':
     threshold.status==='stable'?'No positive weighting of the ten-minute blocks makes westbound count error rise.':'';
   $('blockResult').textContent=support+note+(ten.stats.delay.tied?' With ten-minute blocks, '+count(ten.stats.delay.tied)+
     ' selections tied on delay. A tie fails the improvement test.':'');
 }
 function windowView(){
   $('windows').hidden=!!period.four;
   if(period.four)return;
   const z=PhaseWindows.analyze(period.rows),all=z.hour.delay;
   const pair=x=>format(x.before)+' → '+format(x.after);
   const pct=x=>Math.abs(all.totalChange)>1e-8?format(100*x.totalChange/all.totalChange,1)+'%':'—';
   const delta=x=>{
     const v=x.change;
     if(v===null)return '—';
     const value=Math.abs(v)<.005?'0.00':(v>0?'+':'')+format(v);
     return '<span style="color:'+shade(Math.abs(v)<.005?0:v)+'">'+value+'</span> ('+x.n+')';
   };
   const names=['First 10 min','Middle 40 min','Last 10 min'];
   $('timeWindowFinding').textContent='Of the net reduction in summed absolute delay error, '+pct(z.windows[0].delay)+
     ' came from the first ten minutes and '+pct(z.windows[2].delay)+' from the last ten. The middle 40 minutes '+
     (z.windows[1].passes?'also had lower delay error with neither direction’s count error higher.':
       'did not meet both goals of lowering delay error and protecting count accuracy in each direction.');
   $('windowResults').innerHTML=grid(['Window','Delay MAE','Δ delay','Δ EB delay','Δ WB delay','Δ EB count','Δ WB count'],
     z.windows.map((v,j)=>tr([names[j],pair(v.delay),...[v.delay,v.eastDelay,v.westDelay,v.eb,v.wb].map(delta)],bin>=v.first&&bin<=v.last)));
   $('lowTripFinding').textContent=z.sparse.n+' of '+all.n+' pairs had fewer than 15 simulated completions in at least one run. They account for '+
     pct(z.sparse)+' of the net delay improvement. On the remaining '+z.enough.n+' pairs, delay error was '+pair(z.enough)+
     ' s/vehicle overall and '+pair(z.enoughWest)+' westbound. This sensitivity check leaves the published scores unchanged.'+
     (all.gain?' The '+all.gain+' trial-only intervals had a separate mean absolute delay error of '+format(z.gainedError)+' s/vehicle.':'');
   const trips=v=>v>0&&v<.005?'&lt;0.005':format(v);
   $('fewTrips').innerHTML=grid(['Site · Start','Comparison','Recorded trips','Trips before','Trips trial','Error before','Error trial'],
     z.selected.map((r,j)=>tr(['<button data-j="'+j+'">'+esc(r.site)+(r.direction==='eastbound'?' EB':' WB')+' · '+stamp(r.start)+'</button>',
       r.status,r.measured,trips(r.before),trips(r.after),format(r.oldError),format(r.newError)],
       r.i===idx&&r.direction===dir&&r.bin===bin)));
   for(const t of $('windows').querySelectorAll('table')){
     const heads=Array.from(t.tHead.rows[0].cells,c=>c.textContent);
     for(const cell of t.querySelectorAll('td'))cell.dataset.label=heads[cell.cellIndex];
   }
   for(const button of $('fewTrips').querySelectorAll('button'))button.onclick=()=>{
     const r=z.selected[+button.dataset.j];
     $('site').value=r.i;$('dir').value=r.direction;$('bin').value=r.bin;$('metric').value='delay';
     refresh(true);$('maptitle').scrollIntoView({block:'start'});
   };
   const pending=side=>sum(data.geometry.flatMap((_,i)=>['eastbound','westbound'].map(d=>
     PhaseWindows.stocks(period.rows.filter(r=>r.i===i&&r.direction===d),side).at(-1))));
   $('tailNote').textContent='At the end of the hour, '+format(pending('before'),1)+' → '+format(pending('after'),1)+
     ' modeled vehicle equivalents that entered during the hour remained inside the 14 arterial measurement segments. '+
     'Their final delays are unknown. This excludes vehicles still waiting to enter.';
 }
 function fit(){
   map.fitBounds(data.geometry.map(s=>[s.origin.lat,s.origin.lng]),{padding:[Math.min(65,map.getSize().x*.18),72],maxZoom:18,animate:false});
   drawMap();
 }
 function drawMap(){
   if(!period)return;
   cells.clearLayers();marks.clearLayers();
   const compact=map.getSize().x<770;
   const when=bin?stamp(period.start+300*(bin-1))+'–'+stamp(period.start+300*bin):'Full hour';
   $('maptitle').textContent=dirName(dir)+' · '+title[k]+(modelQueue()?' · simulated only':' error');
   $('legend').hidden=modelQueue();
   $('key').textContent=when+' · '+(modelQueue()?(bin?'Modeled 95th percentile':'Mean of five-minute model percentiles'):
     (bin?'Absolute error':'Mean absolute error'))+' ('+units[k]+')';
   for(const c of mesh.cells){
     if(c.approach.at(-1)!==(dir==='eastbound'?'W':'E'))continue;
     const d=arm=>bin?period.density[arm][bin-1][c.id]:avg(period.density[arm].map(b=>b[c.id]));
     const m=d('after'),color=['#acc8d5','#84adc3','#547f9a','#355672','#1e4056'][[10,25,50,90].filter(v=>m>=v).length];
     L.polyline(loc(c).coords,{weight:['link','shared'].includes(c.group)?9:4,color,opacity:.96})
       .bindTooltip(esc(data.geometry[parseInt(c.approach,10)].name)+' · '+c.group+' cell '+c.id+' · '+format(c.dx,1)+' m<br>'+
         format(d('before'),1)+' → '+format(m,1)+' vehicles/km/lane')
       .on('click',()=>select(parseInt(c.approach,10))).addTo(cells);
   }
   data.geometry.forEach((site,i)=>{
     const list=shown(siteRows(i)),s=metric(list),small=compact&&idx!==i;
     if(modelQueue()){
       s.before=avg(list.map(r=>r.before.queue));s.after=avg(list.map(r=>r.after.queue));s.n=list.length;
     }
     const display=k==='count'&&list[0].boundary?'Demand input':s.n?format(s.before,1)+' → '+format(s.after,1):'No pair';
     const origin=[site.origin.lat,site.origin.lng],point=map.latLngToContainerPoint(origin).add([0,small?0:i%2?51:-51]);
     if(compact&&!small)point.x=Math.max(62,Math.min(point.x,map.getSize().x-62));
     const ll=map.containerPointToLatLng(point);
     if(!small){
       L.polyline([origin,ll],{color:'#748982',weight:1.3,interactive:false}).addTo(marks);
       L.circleMarker(origin,{radius:4,fillColor:'#143d40',fillOpacity:1,color:'white',weight:1.5}).addTo(marks);
     }
     const html=small?String(i+1):'<b>'+esc(site.name)+'</b><span>'+display+'</span>';
     const marker=L.marker(ll,{title:site.name+' · '+display,icon:L.divIcon({html,className:'gateMarker'+(small?' dot':'')+(idx===i?' selected':''),
       iconSize:small?[24,24]:[118,46]})}).bindTooltip(esc(site.name)+' · '+display+(modelQueue()?' m · model only':' · '+s.n+' pairs')).on('click',()=>select(i)).addTo(marks);
     marker.getElement().style.setProperty('--marker',shade(s.change));
   });
 }

 function chart(list){
   const fields=['before','after','observed'],colors=['#b35025','#007a69','#163e40'];
   const max=Math.max(1,...list.flatMap(r=>fields.map(f=>r[f][k])).filter(finite));
   const step=Math.max(1,Math.ceil(max/4)),x=j=>46+j*71,y=v=>183-155*v/(4*step);
   let svg='<svg viewBox="0 0 910 222" role="group" aria-label="Five-minute '+title[k]+' in '+units[k]+'"><g font-size="12" fill="#415c5c">';
   for(let j=0;j<=4;j++)svg+='<path d="M43 '+y(j*step)+'H896" stroke="#dce6e1"/><text text-anchor="end" x="36" y="'+(y(j*step)+4)+'">'+j*step+'</text>';
   list.forEach((r,j)=>{
     if(!paired(r.errors[k]))svg+='<rect x="'+x(j)+'" y="18" width="69" height="166" fill="#7c84831a"/>';
     if(bin===r.bin)svg+='<rect x="'+x(j)+'" y="18" width="69" height="166" fill="none" stroke="#183f41" stroke-width="2"/>';
     const cx=x(j)+34;
     for(const [a,f] of fields.entries()){
       const v=r[f][k];if(!finite(v))continue;
       if(f==='observed')svg+='<path d="M'+(cx-22)+' '+y(v)+'h44" stroke="'+colors[a]+'" stroke-width="3"/><circle cx="'+cx+'" cy="'+y(v)+'" r="4" fill="'+colors[a]+'"/>';
       else svg+='<rect x="'+(cx-16+17*a)+'" y="'+y(v)+'" width="15" height="'+(183-y(v))+'" fill="'+colors[a]+'"/>';
     }
     const label=stamp(r.start)+' · Recorded '+format(r.observed[k])+' · Before '+format(r.before[k])+' · Trial '+format(r.after[k])+' · '+(paired(r.errors[k])?'paired':'unscored');
     svg+='<text x="'+cx+'" y="205" text-anchor="middle">'+stamp(r.start)+'</text><rect data-bin="'+r.bin+'" tabindex="0" role="button" aria-label="'+label+
       '" x="'+x(j)+'" y="17" width="70" height="194" fill="transparent"><title>'+label+'</title></rect>';
   });
   $('plot').innerHTML=svg+'</g></svg>';
   for(const el of $('plot').querySelectorAll('[data-bin]')){
     el.onclick=()=>{ $('bin').value=Number(el.dataset.bin)===bin?'0':el.dataset.bin;refresh(); };
     el.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();el.onclick();$('plot').querySelector('[data-bin="'+el.dataset.bin+'"]').focus();}};
   }
 }
 function details(){
   const list=siteRows(idx),scope=shown(list),s=metric(scope),r=scope[0],name=data.geometry[idx].name;
   $('place').textContent=name+' · '+dirName(dir)+' · '+title[k]+' ('+units[k]+')';
   const reasons=a=>[...new Set([...a.errors[k].beforeReasons,...a.errors[k].afterReasons])].join(' · ');
   const fmt=a=>format(a[k]);
   const note=modelQueue()?'Modeled queue '+format(avg(scope.map(r=>r.before.queue)),1)+' → '+format(avg(scope.map(r=>r.after.queue)),1)+
     ' m. No comparable mapped westbound queue measurement. ':bin?'Recorded '+fmt(r.observed)+' · Before '+fmt(r.before)+' · Trial '+fmt(r.after)+' '+units[k]+'. ':
     s.n?'Paired error '+format(s.before)+' → '+format(s.after)+' '+units[k]+' across '+s.n+' of 12 intervals. ':r.boundary&&k==='count'?'Supplied boundary demand is excluded from count scoring. ':'No eligible pairs. See the exclusions below. ';
   $('selected').textContent=name+' · '+note+(bin&&!s.n&&!modelQueue()?'Unscored · '+reasons(r)+'. ':'')+
     (bin&&finite(r.after.linkPct)?'Simulated upstream storage '+format(r.before.linkPct,1)+'% → '+format(r.after.linkPct,1)+'%. ':'')+
     'Through phase '+r.phase+(r.assumed?' (assumed)':'')+' · '+sum(scope.map(z=>z.added))+' s recovered, '+sum(scope.map(z=>z.remaining))+' s unknown.';
   if(bin&&k==='delay'&&!period.four){
     const end=side=>PhaseWindows.stocks(list,side)[bin-1];
     $('selected').textContent+=' Simulated completions '+format(r.before.trips)+' → '+format(r.after.trips)+
       '. Entered since the start and still in this segment at interval end '+format(end('before'))+' → '+format(end('after'))+'.';
   }
   const timeNote=period.four&&k==='delay'&&accounting?FloridaAccounting.describe(accounting,idx,dir,bin):'';
   $('timeAccounting').hidden=!timeNote;
   $('timeAccounting').textContent=timeNote;
   const sensitivity=timeNote&&!bin?FloridaAccounting.sensitivity(accounting.summary):'';
   $('completionSensitivity').hidden=!sensitivity;
   $('completionSensitivity').textContent=sensitivity;
   if(period.four&&origins&&r.boundary){
     const originKey=idx+(dir==='westbound'?'E':'W');
     $('selected').textContent+=FloridaOrigins.boundary(origins,originKey,bin);
     if(heads)$('selected').textContent+=FloridaHead.boundary(heads,originKey,bin);
   }
   chart(list);
   $('chartnote').textContent='Five-minute starts in America/New_York. Grey backgrounds mark excluded intervals. Missing values are blank. Select a column to update the map or select it again for the hour.';
   $('rows').innerHTML=grid(['Start','Recorded','Before','Trial','Error before','Error after','Tracks / exits','Upstream storage %','Scoring'],list.map(a=>
     '<tr'+(a.bin===bin?' class="focus"':'')+'><td><button data-t="'+a.bin+'">'+stamp(a.start)+'</button></td>'+
     [fmt(a.observed),fmt(a.before),fmt(a.after),format(a.errors[k].before),format(a.errors[k].after),a.completed+' / '+a.exits,
       format(a.before.linkPct,1)+' → '+format(a.after.linkPct,1)].map(v=>'<td>'+v+'</td>').join('')+
       '<td class="reason">'+esc(reasons(a)||'Paired')+'</td></tr>'));
   for(const el of $('rows').querySelectorAll('button'))el.onclick=()=>{$('bin').value=el.dataset.t;refresh();};
 }
 let sourcePromise,sourceGeneration=0;
 async function queueSource(){
   const generation=++sourceGeneration;
   $('queueSource').hidden=true;
   if(period!==data.periods.nov||k!=='queue')return;
   try{
     sourcePromise??=fetch('/florida-simulation-phase-queue-evidence.local.json',{cache:'no-store'}).then(async r=>{
       if(!r.ok)throw Error('Optional November queue check missing');
       const z=await r.json();
       if(!FloridaQueues.verifyEvidence(z,data.periods.nov))throw Error('Different queue comparison');
       return z.rows;
     });
     const all=await sourcePromise;
     if(generation!==sourceGeneration)return;
     const rows=all.filter(r=>r.i===idx&&r.direction===dir&&(!bin||bin===r.bin));
     if(!rows.length)return;
     const total=rows.length*300,slow=sum(rows.map(r=>r.eligible)),near=sum(rows.map(r=>r.near));
     $('queueSourceTitle').textContent='Where did slow traffic appear? · '+data.geometry[idx].name+' · '+
       dirName(dir)+(bin?' · '+stamp(period.start+(bin-1)*300):' · '+rows.length+' scored intervals');
     $('queueSourceCounts').textContent='In '+slow.toLocaleString('en-US')+' of '+total.toLocaleString('en-US')+
       ' seconds, measured traffic met the speed and movement rules. '+(near?near.toLocaleString('en-US')+' of those seconds had':
         'None of those seconds had')+' a slow vehicle within 12 m upstream of the assumed stop line.';
     const bars=$('queueSourceScale').children;
     bars[0].style.width=100*near/total+'%';bars[1].style.width=100*(slow-near)/total+'%';
     const v=rows[0],m=rows.filter(r=>r.queue===0).length;
     const note=bin?'A positive p95 needs 15 seconds with a connected queue. '+
       (finite(v.fifteenth)?'Ranking each second’s closest slow vehicle by distance, the 15th was '+format(v.fifteenth)+' m upstream. ':
         'Fewer than 15 seconds contained eligible slow traffic. '):
       m+' of '+rows.length+' intervals had a zero p95. Select a five-minute interval above for its distance check. ';
     $('queueSourceDetail').textContent='The bar groups seconds by the closest eligible slow vehicle. Green means within 12 m, blue means farther back and grey means none. '+
       note+'The stop line is a proxy 10 m upstream of the sensor origin. Its field position is unverified.';
     $('queueSource').hidden=false;
   }catch{sourcePromise=null;}
 }
 function queueView(){
   queueSource();
   const wrap=$('queues');
   wrap.hidden=k!=='queue'||!!period.four;
   if(wrap.hidden)return;
   const {summarize,changes,change}=FloridaQueues;
   const rows=period.rows.filter(r=>r.direction===dir);
   const stats=summarize(rows),local=summarize(shown(siteRows(idx))),edits=changes(rows);
   const sign=v=>finite(v)?Math.abs(v)<.005?'0.00':(v>0?'+':'')+format(v):'—';
   const pair=s=>s.n?format(s.before)+' → '+format(s.after):'—';
   const signed=v=>'<span style="color:'+shade(Math.abs(v)<.005?0:v)+'">'+sign(v)+'</span>';
   const a=dirName(dir);
   $('queueFocus').textContent=a+' · Full hour. The recorded queue p95 was zero in '+stats.recordedZero+' of '+
     stats.queue.n+' scored intervals. '+stats.zeroDelayPositive+' of those still had positive average delay. '+
     'The CTM queue p95 reached 60 m in '+stats.capBefore+' intervals before recovery and '+stats.capAfter+' after. '+
     data.geometry[idx].name+(bin?' · '+stamp(shown(siteRows(idx))[0].start):' · Full hour')+' · '+
     (local.queue.n?local.queue.n===1?(local.changed?'The paired estimate changed.':'The paired estimate stayed the same.'):
       local.changed+' of '+local.queue.n+' paired queue estimates changed.':'No paired queue measurement.');
   const groups=[['Corridor',summarize(period.rows)],...['eastbound','westbound'].map(d=>
     [dirName(d),summarize(period.rows.filter(r=>r.direction===d))])];
   $('queueAudit').innerHTML=grid(['Scope','Scored','Queue MAE (m)','Lower / same / higher','Both scored','Δ queue (m)','Δ delay (s/veh)'],
     groups.map(([label,s])=>tr([label,s.queue.n+' / '+s.total,pair(s.queue),s.improved+' / '+s.tied+' / '+s.worse,
       s.jointQueue.n,signed(s.jointQueue.change),signed(s.jointDelay.change)],label===a)));
   $('queueHeading').textContent=a+' · Where the simulated queue changed during the hour';
   $('queueChanges').innerHTML=edits.length?grid(['Intersection · Start','Recorded (m)','Model (m)','Δ queue (m)','Δ delay (s/veh)','Δ entries (veh)'],
     edits.map((r,j)=>tr(['<button data-j="'+j+'">'+esc(r.site)+' · '+stamp(r.start)+'</button>',
       format(r.observed.queue),format(r.before.queue)+' → '+format(r.after.queue),signed(change(r,'queue')),
       signed(change(r,'delay')),signed(change(r,'count'))],r.i===idx&&r.bin===bin))):'No scored queue estimates changed.';
   for(const t of wrap.querySelectorAll('table')){
     const headers=Array.from(t.tHead.rows[0].cells,c=>c.textContent);
     for(const cell of t.querySelectorAll('td'))cell.dataset.label=headers[cell.cellIndex];
   }
   for(const el of $('queueChanges').querySelectorAll('button'))el.onclick=()=>{
     const r=edits[+el.dataset.j];
     $('site').value=String(r.i);$('bin').value=String(r.bin);refresh(true);$('maptitle').scrollIntoView();
   };
   const range=s=>Math.abs(s.low-s.high)<1e-8?sign(s.low)+' m':sign(s.low)+' to '+sign(s.high)+' m';
   $('queueStress').textContent='Sensitivity check · If each recorded tail could move by up to 12 m within the visible 60 m, '+
     'the change in queue MAE would be '+range(stats)+' '+a.toLowerCase()+' and '+range(groups[0][1])+
     ' corridor-wide. Both predictions stay fixed. The 12 m gap is an illustrative scale. Actual measurement uncertainty is unknown.';
 }
 function signals(){
   const p=+val('phase'),site=period.evidence[idx],obs=site.observed;
   const a=bin?(bin-1)*300:0,b=bin?a+300:3600;
   const seq=key=>site[key].flatMap(([n,state])=>Array(n).fill(state[p-1])).slice(a,b);
   const before=seq('prior'),after=seq('trial');
   const colors={G:'#258672',Y:'#e9b133',R:'#c75544','?':'url(#unknown)'};
   let svg='<svg viewBox="0 0 930 94" role="img" aria-label="Retained and trial phase colors"><defs><pattern id="unknown" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#e4e7e4"/><path d="M5 0L0 5" stroke="#a5b3ac"/></pattern></defs><g font-size="12" fill="#163e40">';
   for(const [row,seq] of [before,after].entries()){
     svg+='<text x="0" y="'+(23+row*29)+'">'+(row?'Trial':'Retained')+'</text>';
     for(let j=0,end;j<seq.length;j=end){
       end=j+1;while(end<seq.length&&seq[j]===seq[end])end++;
       svg+='<rect x="'+(95+800*j/seq.length)+'" y="'+(7+row*29)+'" height="23" width="'+800*(end-j)/seq.length+'" fill="'+colors[seq[j]]+'"><title>'+
         stamp(period.start+a+j)+' · '+({G:'Green',R:'Red',Y:'Yellow','?':'Unknown'})[seq[j]]+' · '+(end-j)+' s</title></rect>';
     }
   }
   for(let t=0;t<=5;t++)svg+='<text text-anchor="middle" x="'+(95+160*t)+'" y="82">'+stamp(period.start+a+(b-a)*t/5)+'</text>';
   $('timeline').innerHTML=svg+'</g></svg>';
   const added=after.filter((v,j)=>before[j]==='?'&&v!=='?');
   $('phaseTitle').textContent=data.geometry[idx].name+' · Phase '+p;
   $('budgetJump').hidden=period!==data.periods.nov;
   $('budgetLink').href='/florida-simulation.html?preview='+idx+'#greenBudget';
   $('recovery').textContent=added.length+' of '+(b-a)+' seconds recovered from additional phase reports, including '+added.filter(x=>x==='G').length+
     ' s of green. Unknown time totals '+after.filter(x=>x==='?').length+' s.';
   const pair=obs.pairs['2-4'];
   $('relation').textContent='Original hour · '+obs.cycles+' complete phase 2 cycles. '+(pair.both?
     'Phases 2 and 4 both ran with full observations in '+pair.both+' cycles. They shared green in '+pair.overlap+' and had equal total green in '+pair.equalGreen+'.':
     'No complete cycle with both phases 2 and 4 active and fully observed. Their relationship is unresolved.');
   $('durations').innerHTML=grid(['Phase','Complete greens','Shortest · s','Median · s','Longest · s'],Object.entries(obs.durations).map(([id,v])=>
     tr([id,v.n,format(v.minimum,0),format(v.median,1),format(v.maximum,0)],+id===p)));
   $('pairs').innerHTML=grid(['Phase IDs','Complete','Inactive','Both ran','Overlapping green','Equal green time','Identical colors'],
     Object.entries(obs.pairs).map(([pair,v])=>tr([pair,v.complete,v.inactive,v.both,v.overlap,v.equalGreen,v.identical],pair.split('-').includes(String(p)))));
 }
 function refresh(resetPhase=false){
   dir=val('dir');idx=+val('site');k=val('metric');bin=+val('bin');
   if(resetPhase)$('phase').value=String(siteRows(idx)[0].phase);
   drawMap();details();queueView();signals();windowView();
   FloridaSlots.show(period===data.periods.nov?period:null,idx,grid,tr,i=>{select(i);$('maptitle').scrollIntoView();});
   FloridaPassage.show(period===data.periods.nov?period:null,idx,dir,bin,+val('phase'),stamp,grid,tr);
   const chooseFlow=(site,j)=>{
     $('site').value=String(site);$('dir').value='westbound';$('bin').value=j;$('metric').value='delay';
     refresh(true);$('maptitle').scrollIntoView({block:'start'});
   };
   const chooseEssex=j=>chooseFlow(3,j);
   const selectedEssex=idx===3&&dir==='westbound'?bin:0;
   BostonPhase.display(period,data.geometry,selectedEssex,chooseEssex,origins);
   for(const id of ['sideMinimum','sidePlace'])$(id).hidden=!period.four||!sideService;
   if(period.four&&sideService){
     $('sideMinimum').textContent=FloridaSide.explain(sideService,origins);
     $('sidePlace').textContent=FloridaSide.place(sideService,idx,data.geometry[idx].name,bin,stamp);
   }
   $('sourceArea').hidden=!period.four||!waiting;
   if(period.four&&waiting){
     $('sourceSystem').textContent=heads?FloridaHead.summary(heads):FloridaWait.summary(waiting);
     $('sourceArea').textContent=FloridaWait.place(heads??waiting,idx,bin,stamp);
   }
   $('timeByRoad').hidden=!period.four||!timeUse;
   if(period.four&&timeUse){
     const view=FloridaTimeUse.view(timeUse,idx,dir,bin,data.geometry[idx].name,stamp);
     $('timeByRoadLabel').textContent='Time on roads and waiting outside · '+view.label;
     const labels=['Location','Before','With reports','Time saved'];
     $('timeByRoadTable').innerHTML=grid(labels,view.rows.map((row,j)=>tr(row,j===3)));
     for(const line of $('timeByRoadTable').querySelectorAll('tbody tr')){
       [...line.cells].forEach((x,j)=>{x.dataset.label=labels[j];});
     }
     $('timeByRoadLocal').textContent=view.local;
   }
   FloridaSupply.display(period.four?supply:null,selectedEssex,stamp,grid,tr,chooseEssex);
   $('plazaFlow').hidden=!period.four||!plaza;
   if(period.four&&plaza){
     $('plazaFinding').textContent=FloridaPlaza.describe(plaza,stamp);
     $('plazaComparison').textContent=FloridaPlaza.comparison(plaza,stamp);
     $('plazaJump').onclick=()=>chooseFlow(4,plaza.bin);
   }
   FloridaEssex.show(period.four&&supply?data:null,selectedEssex,stamp,grid,tr,chooseEssex,mesh);
   FloridaBreaks.show(val('date')!=='dec8',idx,+val('phase'),bin,period,data.geometry,j=>{
     $('bin').value=String(j);$('dir').value=val('phase')==='2'?'westbound':'eastbound';
     refresh();$('maptitle').scrollIntoView();
   });
   FloridaGaps.show(val('date')!=='dec8',idx,+val('phase'),bin,period,data.geometry,(i,p,j)=>{
     $('site').value=String(i);$('phase').value=String(p);$('bin').value=String(j);
     if(p===2||p===6)$('dir').value=p===2?'westbound':'eastbound';
     refresh();$('maptitle').scrollIntoView();
   });
   FloridaEdges.show(val('date')!=='dec8',idx,dir,period,data.geometry,(j,p)=>{
     $('bin').value=String(j);$('phase').value=String(p);refresh();$('maptitle').scrollIntoView();
   });
   FloridaOutages.show(period.four?'nov':val('date'),idx,dir,period,data.geometry);
   const url=new URL(location.href);
   for(const id of ['date','site','dir','metric','bin','phase'])url.searchParams.set(id,val(id));
   history.replaceState(null,'',url);
 }
 function select(i){$('site').value=i;refresh(true);}
 function pickDate(){
   const bin=val('bin');
   period=data.periods[val('date')];
   $('bin').replaceChildren(new Option('Full hour','0'),...Array.from({length:12},(_,j)=>
     new Option(stamp(period.start+j*300)+'–'+stamp(period.start+(j+1)*300),j+1)));
   $('bin').value=bin||'0';overview();sensitivity();blockCheck();refresh(true);
 }
 async function start(){
   const get=async name=>{const res=await fetch('/'+name,{cache:'no-store'});if(!res.ok)throw Error('Missing '+name);return res.json();};
   let roads;
   [data,roads]=await Promise.all([get('florida-simulation-phase-study.local.json'),get('sr436-heatmap-roads.json')]);
   if(data.version!==1)throw Error('Unexpected export version');
   const params=new URLSearchParams(location.search);
   try{
     const other=await get('florida-simulation-phase-boston.local.json');
     if(!BostonPhase.valid(other,data.periods.nov))throw Error('Different November study');
     data.periods.boston={...other,evidence:data.periods.nov.evidence};
     $('date').add(new Option('Nov 24, 2026 · Revised Boston input','boston'));
   }catch{
     $('noBoston').hidden=false;
     if(params.get('date')==='boston')params.set('date','nov');
   }
   $('report').hidden=false;$('status').hidden=true;
   $('site').replaceChildren(...data.geometry.map((s,i)=>new Option((i+1)+' · '+s.name,i)));
   $('phase').replaceChildren(...Array.from({length:8},(_,i)=>new Option('Phase '+(i+1),i+1)));
   $('site').value='3';
   function fromUrl(id){
     if([...$(id).options].some(x=>x.value===params.get(id)))$(id).value=params.get(id);
   }
   for(const id of ['date','site','dir','metric'])fromUrl(id);
   map=L.map('map',{zoomSnap:.2,minZoom:12,maxZoom:21,scrollWheelZoom:false}).setView([28.663,-81.378],16);
   map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('© OpenStreetMap contributors');
   for(const [kind,line] of roads.roads)L.polyline(line,{weight:kind==='main'?4:1.3,color:'#d3dacf',interactive:false}).addTo(map);
   cells=L.layerGroup().addTo(map);marks=L.layerGroup().addTo(map);loc=FloridaCellMap.geometry(data.geometry,roads);
   mesh=FloridaSimulation.network({sites:data.geometry},data.physics);
   if(data.periods.boston){
     try{accounting=FloridaAccounting.analyze(data,data.periods.boston,mesh);}
     catch{accounting=null;}
     if(accounting){
       try{
         const src=await get('florida-simulation-phase-origins.local.json');
         if(await FloridaOrigins.verify(src,data.periods.boston)){
           origins=FloridaOrigins.analyze(data.periods.boston,mesh,src.inputs,accounting);
         }
       }catch{origins=null;}
     }
     if(origins){
       try{sideService=FloridaSide.analyze(data,data.periods.boston,mesh,origins);}
       catch{sideService=null;}
     }
     if(sideService){
       try{waiting=FloridaWait.analyze(data,data.periods.boston,mesh,origins,sideService);}
       catch{waiting=null;}
     }
     if(waiting){
       try{heads=FloridaHead.analyze(data.periods.boston,mesh,origins,waiting);}
       catch{heads=null;}
     }
     if(heads){
       try{timeUse=FloridaTimeUse.analyze(data.periods.boston,mesh,heads);}
       catch{timeUse=null;}
     }
     try{supply=FloridaSupply.analyze(data,data.periods.boston,mesh);}
     catch{supply=null;}
     if(supply){
       try{plaza=FloridaPlaza.analyze(data,data.periods.boston,mesh);}
       catch{plaza=null;}
     }
   }
   pickDate();fromUrl('bin');fromUrl('phase');refresh();fit();
   if(location.hash==='#blockCheck'&&!$('blockCheck').hidden){$('timeSensitivity').open=true;$('blockCheck').scrollIntoView();}
   if(location.hash==='#windows'&&!$('windows').hidden){$('windows').open=true;$('windows').scrollIntoView();}
   if(location.hash==='#queues'&&!$('queues').hidden){$('queues').open=true;$('queues').scrollIntoView();}
   if(location.hash==='#sourceQueues'&&period.four){$('sourceQueues').open=true;$('sourceQueues').scrollIntoView();}
   if(location.hash==='#supply'&&period.four&&supply){$('supplyDetails').open=true;$('supply').scrollIntoView();}
   if(location.hash==='#plazaFlow'&&period.four&&plaza){$('supplyDetails').open=true;$('plazaFlow').scrollIntoView();}
   if(location.hash==='#flow'&&period.four)$('flow').scrollIntoView();
   if(location.hash==='#gaps'&&val('date')!=='dec8'){$('gaps').open=true;$('phaseTitle').scrollIntoView();}
   if(location.hash==='#edges'&&val('date')!=='dec8')$('edges').scrollIntoView();
   if(location.hash==='#outages'&&val('date')!=='dec8')$('outages').scrollIntoView();
   map.on('zoomend',drawMap);map.on('resize',fit);
   $('fit').onclick=fit;$('date').onchange=pickDate;
   for(const id of ['dir','site','phase','metric','bin'])$(id).onchange=()=>refresh(id==='dir'||id==='site');
   $('download').disabled=false;$('download').onclick=()=>{
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([period.four?period.csv:data.csv],{type:'text/csv'}));
     a.download=period.four?'sr436-boston-phase.csv':'sr436-phase-study.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
   };
 }
 start().catch(e=>{$('report').hidden=true;$('status').hidden=false;$('status').textContent='Local phase comparison unavailable. '+e.message;console.error(e);});
})();
