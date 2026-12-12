'use strict';
const metrics=[
 ['control','Control delay','s/vehicle'],['stopped','Stopped delay','s/vehicle'],['queue','95th-percentile queue','m'],
 ['split','Split failure','% of cycles'],['volume','Approach volume','veh/h'],
 ['discharge','Queue discharge','veh/h/lane of green']
];
const arrivalMeasures=[
 ['upstreamAog','Upstream projection','upstreamGreen','pairedArrivals'],
 ['pairedStopAog','Stop line · paired','pairedStopGreen','pairedArrivals'],
 ['aog','Stop line · all','greenArrivals','arrivals']
];
const series={corridor:['Whole corridor','#00645c'],eastbound:['Eastbound','#b04c1d'],westbound:['Westbound','#28639f']};
const el=id=>document.getElementById(id);
const clock=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hour12:false}).format(t*1000);
const date=t=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric'}).format(t*1000);
const fmt=(n,k)=>Number.isFinite(n)?n.toLocaleString('en-US',{maximumFractionDigits:['volume','discharge'].includes(k)?0:1}):'—';
let product=null,scope='compare',reading=false;
let liveHour=null,fullHour=null,liveReachable=false,fullReachable=false,displayedAsFull=false;
let signalHour=null,signalReachable=false,auditedHour=null,replayHour=null;
const rangeText=p=>date(p.start)+' · '+clock(p.start)+'–'+(date(p.start)===date(p.end)?'':date(p.end)+' · ')+clock(p.end);
const ns='http://www.w3.org/2000/svg';
function element(tag,text,cls){const x=document.createElement(tag);if(cls)x.className=cls;if(text!=null)x.textContent=text;return x;}
function svg(tag,attrs,text){const x=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))x.setAttribute(k,v);if(text!=null)x.textContent=text;return x;}
function support(h,k){
 const n=(h.used[k]<h.expected?'Partial · ':'')+h.used[k]+'/'+h.expected+' approaches';
 if(k==='aog')return n+' · '+fmt(h.arrivals,'volume')+' classified arrivals';
 if(k==='split')return n+' · '+h.cycles+' complete cycles';
 if(k==='discharge')return n+' · '+h.departures+' queued departures';
 if(k==='volume')return n+' · entry events across sites';
 if(k==='queue')return n+' · pooled approach-seconds';
 return n+' · '+fmt(k==='control'?h.controlN:h.stoppedN,'volume')+' traversals';
}
function cardReading(group,k){
 if(Number.isFinite(group.hour.v[k]))return {value:group.hour.v[k],sample:group.hour,label:'Full hour'};
 if(displayedAsFull)return {value:null,sample:group.hour,label:'No hourly estimate'};
 const i=group.bins.findLastIndex(bin=>Number.isFinite(bin.v[k]));
 if(i<0)return {value:null,sample:group.hour,label:'No qualifying interval'};
 const start=product.start+300*i;
 return {value:group.bins[i].v[k],sample:group.bins[i],label:'Latest eligible 5 min · '+clock(start)+'–'+clock(start+300)};
}
function figure(card,k,g,keys){
 const area=element('div',null,'figure'),plot=svg('svg',{viewBox:'0 0 350 113',preserveAspectRatio:'none',role:'img','aria-label':[...metrics,...arrivalMeasures].find(m=>m[0]===k)[1]+' by five-minute interval',tabindex:0});
 area.append(plot);card.append(area);
 const readout=element('div','','readout');card.append(readout);
 const vals=keys.flatMap(key=>g[key].bins.map(b=>b.v[k])).filter(Number.isFinite);
 const pct=['aog','pairedStopAog','upstreamAog','split'].includes(k),lo=pct?0:Math.min(0,...vals),hi=pct?100:Math.max(1,...vals)*1.05;
 const x=i=>39+(i+.5)*303/12,y=v=>83-(v-lo)/(hi-lo)*69;
 for(const v of [lo,(lo+hi)/2,hi]){
  plot.append(svg('line',{x1:39,x2:342,y1:y(v),y2:y(v),stroke:'#deE7e5'}),svg('text',{x:34,y:y(v)+3,'text-anchor':'end',fill:'#587075','font-size':10},fmt(v,k)));
 }
 for(const [i,t] of [[0,product.start],[.5,(product.start+product.end)/2],[1,product.end]])
  plot.append(svg('text',{x:39+303*i,y:104,'text-anchor':i===0?'start':i===1?'end':'middle',fill:'#587075','font-size':10},clock(t)));
 for(const key of keys){
  const bins=g[key].bins;let d='',pen=false;
  bins.forEach((b,i)=>{
   const v=b.v[k];if(!Number.isFinite(v)){pen=false;return;}
   d+=(pen?' L':' M')+x(i)+' '+y(v);pen=true;
   const isolated=!Number.isFinite(bins[i-1]?.v[k])&&!Number.isFinite(bins[i+1]?.v[k]);
   plot.append(svg('circle',{cx:x(i),cy:y(v),r:isolated?3.8:2.1,fill:series[key][1]}));
  });
  if(d)plot.append(svg('path',{d,fill:'none',stroke:series[key][1],'stroke-width':key==='corridor'?2.5:1.7}));
 }
 if(!vals.length)plot.append(svg('text',{x:189,y:51,'text-anchor':'middle',class:'empty'},'Insufficient evidence'));
 const marker=svg('line',{x1:0,x2:0,y1:10,y2:85,stroke:'#78938f','stroke-dasharray':'3 3',visibility:'hidden'});plot.append(marker);
 let bin=0;
 function inspect(i){
  bin=Math.max(0,Math.min(11,i));marker.setAttribute('x1',x(bin));marker.setAttribute('x2',x(bin));marker.setAttribute('visibility','visible');
  const method=arrivalMeasures.find(m=>m[0]===k);
  const readings=keys.map(key=>{
   const b=g[key].bins[bin];
   const count=method&&b[method[3]]>0?' ('+b[method[2]]+'/'+b[method[3]]+')':'';
   return series[key][0]+' '+fmt(b.v[k],k)+count;
  });
  const sourcePeriod=g[keys[0]].bins[bin];
  readout.textContent=clock(product.start+300*bin)+'–'+clock(product.start+300*(bin+1))+' · '+readings.join(' · ')+' · '+sourceText(sourcePeriod,k);
 }
 plot.addEventListener('pointermove',e=>{const r=plot.getBoundingClientRect();inspect(Math.floor(((e.clientX-r.left)/r.width*350-39)/303*12));});
 plot.addEventListener('focus',()=>inspect(bin));
 plot.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();inspect(bin+(e.key==='ArrowRight'?1:-1));}});
 function clear(){readout.textContent='';marker.setAttribute('visibility','hidden');}
 plot.addEventListener('pointerleave',clear);plot.addEventListener('blur',clear);
}
function sourceText(period,k){
 const ids=period.contributors?.[k];
 if(!Array.isArray(ids))return 'Intersection details unavailable for this recording.';
 if(!ids.length)return 'No qualifying intersections.';
 return ['eastbound','westbound'].map(dir=>{
  const names=product.sites.filter(site=>ids.includes(site.id+'|'+dir)).map(site=>site.name.split(' &')[0]);
  return names.length?series[dir][0]+' · '+names.join(', '):'';
 }).filter(Boolean).join(' / ');
}
function tableHeading(table,labels){
 const tr=table.createTHead().insertRow();
 for(const label of labels){const th=element('th',label);th.scope='col';tr.append(th);}
}
function rowHeading(tr,label){
 const th=element('th',label);th.scope='row';tr.append(th);
}
function arrivalCell(row,numerator,denominator,rate){
 const cell=row.insertCell();
 if(!(denominator>0)||!Number.isFinite(rate)){cell.textContent='—';return;}
 cell.append(element('strong',fmt(rate,'aog')+'%'),element('small',numerator.toLocaleString()+' / '+denominator.toLocaleString()));
}
function renderArrivals(g,keys,primary){
 const section=el('arrivals-on-green');
 const heading=element('div',null,'top');const title=element('h2');title.append(heatmapLink('aog','Arrivals on green'));heading.append(title,calculationLink('aog'));
 section.hidden=false;section.replaceChildren(heading);
 section.append(element('p','The upstream estimate projects each through vehicle from the entry gate to the stop line at the mapped free-flow speed. The paired stop-line result uses those same vehicles. The all-arrivals result includes every eligible stop-line crossing.','scope-note'));
 const totals=element('table',null,'arrival-table');
 totals.createCaption().textContent='Full hour · green / classified arrivals';
 tableHeading(totals,['Scope',...arrivalMeasures.map(m=>m[1])]);
 const tbody=totals.createTBody();
 for(const key of keys){
  const h=g[key].hour,tr=tbody.insertRow();rowHeading(tr,series[key][0]);
  for(const [k,,num,den] of arrivalMeasures)arrivalCell(tr,h[num],h[den],h.v[k]);
 }
 const box=element('div',null,'scroll');box.append(totals);section.append(box);
 const plots=element('div',null,'arrival-plots');
 for(const [k,title] of arrivalMeasures){
  const column=element('div');
  const name=element('h3');name.append(heatmapLink(k,title+' (%)'));column.append(name);figure(column,k,g,keys);plots.append(column);
 }
 section.append(plots);
 const period=g[primary].hour,rows=period.arrivalCounts;
 if(!Array.isArray(rows)||!rows.length){
  section.append(element('p',Array.isArray(rows)?'No intersections contributed hourly arrival counts.':'This earlier recording has no saved intersection breakdown or upstream comparison.','scope-note'));
  return;
 }
 const sources=element('table',null,'arrival-table source-table');
 sources.createCaption().textContent='Contributing intersections · full hour';
 tableHeading(sources,['Intersection and direction',...arrivalMeasures.map(m=>m[1])]);
 const body=sources.createTBody();
 for(const row of rows){
  const [id,direction]=row.approach.split('|');
  const name=product.sites.find(site=>site.id===id)?.name.split(' &')[0]||id;
  const tr=body.insertRow();rowHeading(tr,name+' · '+series[direction][0]);
  for(const [num,den] of [[row.upstreamGreen,row.paired],[row.pairedStopGreen,row.paired],[row.green,row.arrivals]]){
   tr.insertCell().textContent=den>0?num.toLocaleString()+' / '+den.toLocaleString():'—';
  }
 }
 const scroller=element('div',null,'scroll');scroller.append(sources);section.append(scroller);
}
function heatmapLink(key,label,bin=-1){
 const scopeKey=scope==='compare'?'corridor':scope;
 const query=new URLSearchParams({metric:key,direction:scopeKey,window:el('hour-choice').value,
  mode:el('inclusive').checked?'inclusive':'observed',end:product.end,generation:product.token[1]});
 if(bin>=0)query.set('bin',String(bin));
 const link=element('a',label,'map-kpi-link');
 link.href='/florida-heatmap.html?'+query;
 link.title='View this KPI on the Florida map';
 link.addEventListener('click',()=>{try{sessionStorage.setItem('sr436-map-hour',JSON.stringify(product));}catch{}});
 return link;
}
function calculationLink(key){
 const link=element('a','Calculation','calc-link');
 link.href='#formula-'+key;
 return link;
}
function renderChecks(){
 if(!product)return;
 const mode=el('inclusive').checked?'inclusive':'observed';
 const groups=product.modes[mode], key=scope==='compare'?'corridor':scope;
 const selector=el('check-period');
 if(selector.dataset.start!==String(product.start)){
  const options=[new Option('Full hour','-1')];
  for(let i=0;i<12;i++)options.push(new Option(clock(product.start+300*i)+'–'+clock(product.start+300*(i+1)),String(i)));
  selector.replaceChildren(...options);selector.dataset.start=String(product.start);
 }
 const bin=Number(selector.value), periodLabel=selector.selectedOptions[0].textContent;
 const rows=FloridaKpiChecks.inspect(groups,key,bin);
 const review=rows.filter(r=>r.state==='Review').length;
 const unavailable=rows.filter(r=>r.state==='Unavailable').length;
 const warning=rows.filter(r=>r.state==='Check labels').length;
 const result=el('check-results');
 const headline=review?review+' arithmetic or range checks need review.':'No discrepancy in the available arithmetic and range checks.';
 const available=rows.length-unavailable;
 result.replaceChildren(element('p',series[key][0]+' · '+periodLabel+' · '+
  (mode==='inclusive'?'Estimates included':'Observations only'),'period'),
  element('p',(available?headline:'No checks have sufficient data.')+' '+available+' of '+rows.length+' checks have inputs.'+
   (warning?' Some approach entries need movement labels.':''),'check-summary'));
 const table=element('table',null,'audit-table');
 tableHeading(table,['Check','Result','Evidence']);
 const body=table.createTBody();
 for(const row of rows){
  const tr=body.insertRow();rowHeading(tr,row.name);
  const state=tr.insertCell();state.textContent=row.state;
  if(['Review','Check labels'].includes(row.state))state.className='attention';
  const detail=tr.insertCell();detail.textContent=row.detail;
  if(row.approaches?.length)detail.append(element('small',row.approaches.map(({id,unknown,total})=>{
   const [site,dir]=id.split('|');return (product.sites.find(s=>s.id===site)?.name.split(' &')[0]||site)+' '+dir+' ('+unknown+'/'+total+' unclassified)';
  }).join(', ')));
 }
 const scroll=element('div',null,'scroll');scroll.append(table);result.append(scroll);
 if(auditedHour?.schemaVersion>=3 && !groups[key].hour.audit){
  const link=element('a','Open the saved hour with trajectory-level checks');
  link.href='?window=audited#checks';result.append(link);
 }
 if(replayHour && product.schemaVersion<5){
  const link=element('a','Inspect the slow-vehicle and paired-signal checks for the '+date(replayHour.start)+' replay.');
  link.href='?window=replay#checks';result.append(link);
 }
 const trend=element('p',null,'trend');trend.append(element('strong','Queue and delay over the hour. '),
  FloridaKpiChecks.queueDelayTrend(groups[key]));result.append(trend);
 const impact=element('table',null,'impact-table');
 impact.createCaption().textContent=series[key][0]+' · '+periodLabel;
 tableHeading(impact,['Measure','Observed only','With estimates','Change']);
 const ibody=impact.createTBody();
 for(const [metric,title,unit] of [...metrics,...arrivalMeasures.map(([k,title])=>[k,title,'%'])]){
  const value=m=>{const g=product.modes[m][key];return (bin<0?g.hour:g.bins[bin]).v[metric];};
  const o=value('observed'),n=value('inclusive'),tr=ibody.insertRow();
  const percent=['aog','pairedStopAog','upstreamAog','split'].includes(metric);
  rowHeading(tr,title+' ('+unit+')');
  for(const v of [o,n])tr.insertCell().textContent=fmt(v,metric);
  const delta=Number.isFinite(o)&&Number.isFinite(n)?n-o:null;
  tr.insertCell().textContent=delta===null?'—':(delta>0?'+':'')+fmt(delta,metric)+(percent?' pp':'');
 }
 el('sensitivity').replaceChildren(impact,element('p','The columns use the same recording. Joining fragments can change the eligible vehicles and sample sizes. Percentage changes are in percentage points (pp).','scope-note'));
}

let referenceRuns = null;
function verificationTable(runs, keys) {
 const table=element('table',null,'arrival-table');
 const headings=['Recording and direction','Precision','Recall','Position error','Stop-time error','Approach-delay error'];
 tableHeading(table,headings);
 const body=table.createTBody();
 const count=n=>n.toLocaleString('en-US');
 for(const run of runs) for(const key of keys) {
  const rows=key==='corridor'?Object.values(run.byDirection):[run.byDirection[key]];
  const sum=field=>rows.reduce((v,r)=>v+r[field],0);
  const row=body.insertRow(), th=element('th',rangeText(run));th.scope='row';
  th.append(element('small',series[key][0]));row.append(th);
  const correct=sum('correct');
  for(const denominator of ['proposed','eligible']) {
   const n=sum(denominator), cell=row.insertCell();
   cell.append(element('strong',n?(100*correct/n).toFixed(1)+'%':'—'),element('small',count(correct)+' / '+count(n)));
  }
  for(const [field,denominator,unit,places] of [
   ['sumPositionMAE','positionCases','m',2],['sumAbsoluteSeconds','timed','s',3]]) {
   const n=sum(denominator), cell=row.insertCell();
   cell.append(element('strong',n?(sum(field)/n).toFixed(places)+' '+unit:'—'),element('small',count(n)+' scored'));
  }
  const delayN=sum('delayCases'), delayCell=row.insertCell();
  delayCell.append(element('strong',delayN?(sum('sumAbsoluteDelayError')/delayN).toFixed(2)+' s':'—'),
   element('small',Number.isInteger(delayN)?count(delayN)+' scored, '+count(sum('wrongDelayCases'))+' wrongly paired':'Unavailable for this generation'));

 }
 const box=element('div',null,'scroll');box.append(table);return box;
}
const countText=x=>x.toLocaleString('en-US');
const percentText=(x,total)=>total?(100*x/total).toFixed(1)+'%':'—';
function matchingSummary(runs,scopeKey,period){
 const directions=scopeKey==='corridor'?['eastbound','westbound']:[scopeKey];
 let correct=0, proposed=0, eligible=0;
 for(const run of runs)for(const d of directions){
  const row=run.byDirection[d];correct+=row.correct;proposed+=row.proposed;eligible+=row.eligible;
 }
 const lead=element('p',null,'check-summary');
 lead.append(element('strong',series[scopeKey][0]+' · '+period+'. '));
 lead.append(proposed?countText(correct)+' of '+countText(proposed)+' proposed pairs rejoined the original track in the 40 m test ('+percentText(correct,proposed)+' precision). ':'The test proposed no pairs. ');
 lead.append(eligible?countText(eligible-correct)+' of '+countText(eligible)+' eligible original tracks were missed ('+percentText(correct,eligible)+' recall).':'There were no original tracks with two eligible ends.');
 return lead;
}
function peakVerification(runs,scopeKey,keys){
 const notes=element('details',null,'contributors');
 notes.append(element('summary','How precisely do the actual map links place an entry crossing?'));
 notes.append(element('p','Each row counts adjacent map links with recorded endpoints that passed the direction, access and one-to-one checks. Some estimated links cross the downstream entry gate inside the gap. A time bin is stable if the measured endpoints or the tested motion bounds put the crossing in that same bin throughout. The result assumes the proposed identity, clocks and virtual gate.'));
 const table=element('table',null,'audit-table');tableHeading(table,['Recording and direction','Map links checked','Entry inside gap','Stable five-minute bin','Stable one-second bin']);
 const body=table.createTBody();
 for(const run of runs)for(const key of keys){
  const dirs=key==='corridor'?['eastbound','westbound']:[key];
  const tr=body.insertRow();rowHeading(tr,rangeText(run)+' · '+series[key][0]);
  tr.insertCell().textContent=countText(dirs.reduce((s,d)=>s+run.checkedMapLinks[d],0));
  if(!dirs.every(d=>run.gateTiming?.[d])){
   for(let i=0;i<3;i++)tr.insertCell().textContent='Unavailable';
   continue;
  }
  const sum=k=>dirs.reduce((s,d)=>s+run.gateTiming[d][k],0);
  const crosses=sum('crossings');tr.insertCell().textContent=countText(crosses);
  for(const k of ['fiveMinute','oneSecond'])tr.insertCell().textContent=crosses?countText(sum(k))+' / '+countText(crosses)+' ('+percentText(sum(k),crosses)+')':'—';
 }
 const box=element('div',null,'scroll');box.append(table);notes.append(box);
 return [matchingSummary(runs,scopeKey,'both peaks'),verificationTable(runs,keys),notes];
}
function renderVerification(){
 const keys=scope==='compare'?Object.keys(series):[scope];
 const container=el('matching-selected'), peaks=el('matching-peaks');
 const exact=product && referenceRuns?.find(r=>r.start===product.start && r.end===product.end &&
  r.token[0]===product.token[0] && r.token[1]===product.token[1]);
 const run=product?.matchVerification || exact;
 if(run?.protocol==='stop-line-mask-40m-v1' && run.start===product?.start && run.end===product?.end)
  container.replaceChildren(matchingSummary([run],scope==='compare'?'corridor':scope,'selected hour'),verificationTable([run],keys));
 else {
  const note=element('p',product?'This recording generation has no saved matching test. ':'No recording is available for an hourly matching test. ','scope-note');
  note.append(Object.assign(element('a','Open the December 3 audited hour.'),{href:'?window=audited#matching-verification'}));
  container.replaceChildren(note);
 }
 if(product){
  const key=scope==='compare'?'corridor':scope;
  const mode=el('inclusive').checked?'inclusive':'observed';
  const period=product.modes[mode][key].hour;
  const label=mode==='inclusive'?'Estimates included':'Observations only';
  const note=element('p',null,'scope-note');
  note.append(element('strong',label+' · '+series[key][0]+'. '));
  const area=period.audit, n=period.controlN;
  if(area && n>0 && Number.isFinite(area.occupancyVehicleSeconds) && Number.isFinite(area.freeFlowVehicleSeconds) && Number.isFinite(period.v.control)) {
   const checked=(area.occupancyVehicleSeconds-area.freeFlowVehicleSeconds)/n;
   note.append('Gate counts give '+checked.toFixed(2)+' s of mean approach delay across '+n.toLocaleString('en-US')+
    ' traversals. The figure uses '+period.v.control.toFixed(2)+' s. ');
  }
  const observed=product.modes.observed[key].hour, inclusive=product.modes.inclusive[key].hour;
  if(observed.used.volume && inclusive.used.volume && Number.isFinite(observed.v.control) && Number.isFinite(inclusive.v.control)){
   note.append('Adding the estimates changes approach entries from '+observed.entries.toLocaleString('en-US')+
    ' to '+inclusive.entries.toLocaleString('en-US')+' and mean delay from '+observed.v.control.toFixed(2)+' to '+
    inclusive.v.control.toFixed(2)+' s. ');
  }
  note.append('Swapping two downstream identities can preserve both the count and the mean delay. ',
   Object.assign(element('a','See the KPI consistency and sensitivity checks.'),{href:'#checks'}));
  container.append(note);
 }
 if(referenceRuns===null)return;
 if(!referenceRuns.length){peaks.textContent='The saved peak verification could not be loaded.';return;}
 const peakRuns=referenceRuns.filter(r=>r.end-r.start===7200);
 peaks.replaceChildren(...peakVerification(peakRuns,scope==='compare'?'corridor':scope,keys));
}
function render(){
 renderVerification();
 if(!product)return;
 const g=product.modes[el('inclusive').checked?'inclusive':'observed'];
 const keys=scope==='compare'?Object.keys(series):[scope],primary=scope==='compare'?'corridor':scope;
 el('legend').replaceChildren(...keys.map(k=>{const label=element('span',series[k][0]);const swatch=element('i');swatch.style.background=series[k][1];label.prepend(swatch);return label;}));
 const h=g[primary].hour,eligible=Object.values(product.estimates).reduce((n,r)=>n+r.admitted,0);
 const group=g[primary],intervals=group.bins.filter(b=>Object.values(b.v).some(Number.isFinite)).length;
 const noHourlyCoverage=h.used.volume===0;
 el('coverage').hidden=!noHourlyCoverage;
 if(noHourlyCoverage){
  el('coverage').textContent='Hourly KPIs unavailable. Recorded frame coverage was '+(h.coverage*100).toFixed(1)+'%. Each approach needs 80% to report an hourly value. '+(intervals?'Data qualified in '+intervals+' of 12 five-minute intervals.':'None of the 12 five-minute intervals had sufficient data.');
 }
 if(product.coverageSource==='recorded_track_receipts'){
  el('coverage').hidden=false;
  el('coverage').textContent='This archived hour retains recorded trajectories from all seven sites. Signal states for this hour are unavailable, so arrivals on green, split failure and queue discharge have no values.';
 }
 if(['signal','audited','replay'].includes(el('hour-choice').value)){
  el('coverage').hidden=false;
  el('coverage').textContent='Approaches contributing signal data · arrivals on green '+h.used.aog+'/'+h.expected+', split failure '+h.used.split+'/'+h.expected+', queue discharge '+h.used.discharge+'/'+h.expected+'. Five-minute points require their own evidence.';
 }
 el('note').textContent='Provisional · Virtual approach gates and inferred through phases. '+(el('inclusive').checked?eligible.toLocaleString()+' gap estimates included across the network.':'Observed fragments only.')+' Each point covers five minutes.';
 renderChecks();
 renderArrivals(g,keys,primary);
 el('charts').replaceChildren(...metrics.map(([k,title,unit])=>{
  const card=element('article',null,'metric'),top=element('div',null,'top');
  const reading=cardReading(group,k);
  const name=element('h3');name.append(heatmapLink(k,title,group.bins.indexOf(reading.sample)));top.append(name,element('span',unit,'unit'));
  card.append(top);
  if(scope==='compare'&&displayedAsFull){
   const values=element('dl',null,'hourly-comparison');
   for(const key of keys){
    const block=element('div'),label=element('dt',series[key][0]);
    label.style.color=series[key][1];
    block.append(label,element('dd',fmt(g[key].hour.v[k],k)));values.append(block);
   }
   card.append(element('div','Full hour','period'),values,element('div','Whole corridor · '+support(h,k),'support'));
  }else{
   card.append(element('div',reading.label,'period'),element('div',fmt(reading.value,k),'value'),element('div',support(reading.sample,k),'support'));
  }
  figure(card,k,g,keys);
  const details=element('details',null,'contributors');
  details.append(element('summary','Contributing intersections'),element('p',sourceText(reading.sample,k)));
  const footer=element('div',null,'card-footer');footer.append(details,calculationLink(k));
  card.append(footer);return card;
 }));
 const q=el('quality');q.replaceChildren();
 q.append(element('p',product.observedFragments.toLocaleString()+' observed directional vehicle fragments · '+(100*h.coverage).toFixed(1)+'% of expected approach-seconds received frames. Lane visibility and upstream queue tails are unverified. '+h.smallSample+' of '+h.expected+' approaches have fewer than 15 complete entry-to-stop traversals over the hour.'));
 q.append(element('p','The virtual entry, stop and exit gates lie 70, 10 and 0 m upstream of each sensor origin in the travel direction. Control delay uses the mapped speed limit over 60 m. Stopped delay integrates speed at or below 2.5 m/s through the exit. Queue extent uses a 12 m maximum spacing from the virtual stop line and between successive slow vehicles. Adjacent lanes are pooled. Stationary-only tracks can be missing and a queue can extend beyond the 60 m analysis area. Both effects can understate queues and split failures.'));
 q.append(element('p','Signal figures use recorded phase changes on the receipt clock and inferred through-phase assignments. Indicated green approximates effective green. Stop-line arrival uses the first forward crossing within 3 m of the virtual stop line. Upstream arrival adds 60 m divided by the directional mapped speed to the entry time. Pairs require timed gates and a known indication at both times within the recorded hour. Each pair belongs to the five-minute interval of its near-line crossing. Queue discharge requires a stopped-to-moving transition and a stop-line crossing in the same green. Green seconds are weighted by mapped lanes. Explicit turn-only lanes are excluded where tagged. Other sites use the directional lane count as a provisional denominator. Missing phase assignments, queues, lanes or green exposure can leave blanks.'));
 q.append(element('p','Volume sums approach entries, so a vehicle traversing several intersections can contribute at each. Means use individual traversals, queue percentiles pool approach-seconds, and percentages pool their eligible arrivals or cycles. A site needs at least 80% frame coverage for its period. That does not establish 80% lane visibility. Bins below 15 traversals remain exploratory. No independent count or signal benchmark has been applied.'));
 const table=element('table');const head=table.createTHead().insertRow();
 for(const label of ['Estimate source','Considered','Included','Competing or duplicate','Unresolved','Access-screened'])head.append(element('th',label));
 for(const [source,r] of Object.entries(product.estimates)){const tr=table.insertRow();for(const v of [source,r.candidates,r.admitted,r.duplicateOrConflict,r.unresolved,r.screened])tr.insertCell().textContent=String(v);}
 const scroller=element('div',null,'scroll');scroller.append(table);q.append(scroller);
 const geo=element('table'),row=geo.createTHead().insertRow();for(const label of ['Intersection','Direction','Mapped lanes','Mapped speed','Inferred phase','Road source'])row.append(element('th',label));
 for(const site of product.sites)for(const [dir,attr] of Object.entries(site.directions)){
  const tr=geo.insertRow();for(const value of [site.name.split(' &')[0],series[dir][0],(attr.lanes??'—')+(attr.laneBasis?' · '+attr.laneBasis:''),attr.mph?attr.mph+' mph':'—',attr.phase??'—'])tr.insertCell().textContent=value;
  const td=tr.insertCell();if(attr.way){const a=element('a','OSM '+attr.way);a.href='https://www.openstreetmap.org/way/'+attr.way;a.target='_blank';a.rel='noopener';td.append(a);}
 }
 const gt=element('div',null,'scroll');gt.append(geo);q.append(gt);
}
async function fetchHour(url){
 const response=await fetch(url,{cache:'no-store'});
 if(!response.ok)throw Error('Unavailable recording');
 const hour=await response.json();
 if(!Array.isArray(hour.token)||!Number.isFinite(hour.start)||!Number.isFinite(hour.end)||Math.abs(hour.end-hour.start-3600)>.01||
    !['inclusive','observed'].every(mode=>Object.keys(series).every(k=>hour.modes?.[mode]?.[k]?.bins?.length===12)))
  throw Error('Incomplete KPI product');
 return hour;
}
function showHour(force=false){
 const choice=el('hour-choice').value;
 const wantsSignal=choice==='signal',wantsFull=choice==='full';
 const wantsAudit=choice==='audited';
 const wantsReplay=choice==='replay';
 const selected=wantsReplay?replayHour:wantsAudit?auditedHour:wantsSignal?signalHour:wantsFull?(fullHour||liveHour):liveHour;
 if(!selected){
  product=null;renderVerification();el('range').textContent='Waiting for data';el('freshness').textContent='Recording unavailable · retrying automatically';
  el('check-results').textContent='No recording is available for these checks.';el('sensitivity').replaceChildren();
  el('check-period').replaceChildren(new Option('Full hour','-1'));delete el('check-period').dataset.start;
  el('arrivals-on-green').hidden=true;el('charts').replaceChildren();el('legend').replaceChildren();el('quality').replaceChildren();el('coverage').hidden=true;
  el('note').textContent=wantsReplay?'The archived frame and phase replay is unavailable on this computer.':wantsAudit?'The saved audit hour is unavailable on this computer.':wantsSignal?'No saved full hour with all seven hourly KPIs in both directions has loaded. You can select another recording window.':'No recording has loaded for this window.';return;
 }
 const usingFull=wantsReplay||wantsAudit||wantsSignal||Boolean(wantsFull&&fullHour);
 const changed=selected.token.join('|')!==product?.token.join('|')||selected.schemaVersion!==product?.schemaVersion||usingFull!==displayedAsFull;
 displayedAsFull=usingFull;
 product=selected;
 el('range').textContent=rangeText(selected);
 const age=Math.max(0,Math.floor((Date.now()/1000-selected.end)/60));
 if(wantsReplay){
  el('freshness').textContent='Replayed from archived frames and phase records';
 }else if(wantsAudit){
  el('freshness').textContent='Saved traffic-theory audit hour';
 }else if(usingFull){
  let status=wantsSignal?'Most recent full hour with all seven hourly KPIs':'Most recent usable trajectory hour';
  if(liveHour&&liveHour.end>selected.end)status+=' · latest recording ends '+date(liveHour.end)+' at '+clock(liveHour.end);
  else if(age>=30)status+=' · saved recording';
  if(!(wantsSignal?signalReachable:fullReachable)||!liveReachable)status+=' · update unavailable';
  el('freshness').textContent=status;
 }else{
  const status=wantsFull?'No usable full hour available · latest recording':(age>=30?'Delayed update · latest saved recording':'Latest recording');
  el('freshness').textContent=status+' · ended '+age+' min ago'+(liveReachable?'':' · update unavailable');
 }
 if(changed||force)render();
}
async function refresh(){
 if(reading)return;reading=true;
 try{
  const [live,full,signal]=await Promise.allSettled([fetchHour('/florida-kpi-hour.json'),fetchHour('/florida-kpi-full-hour.json'),fetchHour('/florida-kpi-signal-hour.json')]);
  liveReachable=live.status==='fulfilled';fullReachable=full.status==='fulfilled';
  if(liveReachable)liveHour=live.value;
  if(fullReachable)fullHour=full.value;
  signalReachable=signal.status==='fulfilled';
  if(signalReachable)signalHour=signal.value;
  showHour();
 }finally{reading=false;}
}
for(const b of document.querySelectorAll('[data-scope]'))b.onclick=()=>{
 scope=b.dataset.scope;for(const v of document.querySelectorAll('[data-scope]'))v.setAttribute('aria-pressed',String(v===b));render();
};
el('inclusive').onchange=render;
el('check-period').onchange=renderChecks;
el('hour-choice').onchange=()=>showHour(true);
const savedPreview=new Image();
savedPreview.onload=()=>{el('saved-figures').hidden=false;};
savedPreview.src=el('saved-figures').href;
const requestedWindow=new URLSearchParams(location.search).get('window');
if(['audited','replay'].includes(requestedWindow))el('hour-choice').value=requestedWindow;
fetchHour('/florida-kpi-replay-hour.json').then(hour=>{
 if(hour.coverageSource!=='frozen_frames_and_phases'||hour.schemaVersion<5)return;
 replayHour=hour;
 const option=el('hour-choice').querySelector('[value="replay"]');
 option.textContent='Archived replay · '+rangeText(hour);option.hidden=false;
 if(el('hour-choice').value==='replay')showHour(true);else renderChecks();
}).catch(()=>{});
fetchHour('/florida-kpi-audited-hour.json').then(hour=>{
 auditedHour=hour;
 const option=el('hour-choice').querySelector('[value="audited"]');
 option.textContent='Audited hour · '+rangeText(hour);option.hidden=false;
 if(el('hour-choice').value==='audited')showHour(true);else renderChecks();
}).catch(()=>{});
fetch('/florida-match-verification.json',{cache:'no-cache'}).then(r=>{
 if(!r.ok)throw Error('Missing replay');
 return r.json();
}).then(runs=>{
 if(!Array.isArray(runs)||runs.length!==3||!runs.every(r=>r.protocol==='stop-line-mask-40m-v1' && r.byDirection?.eastbound && r.byDirection?.westbound && r.checkedMapLinks))throw Error('Incomplete replay');
 referenceRuns=runs;
}).catch(()=>{referenceRuns=[];}).finally(renderVerification);
refresh();setInterval(refresh,15000);
