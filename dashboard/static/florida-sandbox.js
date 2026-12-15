'use strict';
(async()=>{
  const v=TimingStudy,$=id=>document.getElementById(id);
  const show=(id,text)=>$(id).textContent=text;
  const fmt=(x,n=2)=>x==null?'—':x.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
  const sign=(x,n=2)=>Math.abs(x)<.5*10**-n?'≈ 0':(x>0?'+':'−')+fmt(Math.abs(x),n);
  const delta=(x,y,n=2)=>x==null||y==null?'—':sign(y-x,n);
  const pair=(x,y,n=2)=>'<span><span class="back">'+fmt(x,n)+'</span> → <span class="number">'+fmt(y,n)+'</span></span>';
  const changed=(x,y,n=2)=>'<span class="'+(['entries','served'].includes($('metric').value)||x==null||y==null||Math.abs(y-x)<.5*10**-n?'about':y>x?'up':'down')+'">'+delta(x,y,n)+'</span>';
  const col=(before,after,k,n=2)=>pair(before?.[k],after?.[k],n);
  const textPair=(x,y,n=2)=>fmt(x,n)+' → '+fmt(y,n);
  const get=async name=>{
    const r=await fetch('/'+name+'.json',{cache:'no-store'});
    if(!r.ok)throw Error('Unavailable local results');
    return r.json();
  };
  function table(id,head,rows,emphasis=-1){
    $(id).innerHTML='<table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+
      '</tr></thead><tbody>'+rows.map((r,i)=>'<tr'+(i===emphasis?' class="emph"':'')+'><th scope="row">'+r[0]+'</th>'+
        r.slice(1).map((x,j)=>'<td data-label="'+head[j+1]+'">'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }
  function choices(id,entries,value){
    const el=$(id);el.replaceChildren();
    for(const [key,title] of entries)el.add(new Option(title,key));
    if([...el.options].some(o=>o.value===value))el.value=value;
  }
  const failures={'east.served':'less eastbound service','west.served':'less westbound service',
    'east.throughExit':'fewer eastbound through exits','west.throughExit':'fewer westbound through exits',
    'east.backlog':'larger eastbound backlog','west.backlog':'larger westbound backlog',
    'side.served':'less side-street service','side.trips':'fewer side completions',
    'side.delay':'higher side delay','side.queue':'longer side queues','side.wait':'more exterior waiting',
    'side.backlog':'larger side backlog',final:'more unfinished traffic'};
  try{
    const [data,roads]=await Promise.all([get('florida-simulation-sandbox.local'),get('sr436-heatmap-roads')]);
    const d=v.verify(data);
    const url=new URL(location.href),q=url.searchParams;
    choices('arm',Object.entries(v.arms),q.get('arm'));
    choices('site',d.sites.map((s,i)=>[i,s.name]),q.get('site')??'6');
    choices('metric',Object.entries(v.metrics).map(([k,[m,u]])=>[k,m+' · '+u]),q.get('metric'));
    const labels={full:'Full hour',train:'Training',validation:'Validation',later:'Final 30 min'};
    const periods=[...Object.keys(v.blocks),...Array.from({length:12},(_,j)=>String(j+1))];
    choices('period',periods.map(k=>[k,(labels[k]??'Bin '+k)+' · '+v.span(d,k).join('–')]),q.get('period'));
    if(q.get('demand')==='flat')$('demand').value='flat';
    function setCases(id){
      choices('case',Object.entries(v.cases).filter(([k])=>d[$('demand').value][k]),id);
    }
    setCases(q.get('case'));
    $('message').hidden=true;$('content').hidden=false;
    const map=L.map('map',{zoomSnap:.1,minZoom:12,maxZoom:21,scrollWheelZoom:false,zoomControl:false})
      .setView(d.sites[3].origin,16);
    map.attributionControl.setPrefix(false);
    map.attributionControl.addAttribution('Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
    L.control.zoom({position:'bottomleft'}).addTo(map);
    for(const [kind,path] of roads.roads)L.polyline(path,{color:kind==='main'?'#c5d2c8':'#d1dacf',
      weight:kind==='main'?7:1.7,opacity:.9,interactive:false}).addTo(map);
    const lines=L.layerGroup().addTo(map),pins=L.layerGroup().addTo(map);
    let run,ref,period,metric,arm,site,selected=null;
    const target=()=>site+arm;
    function fit(){
      const w=map.getSize().x;
      map.fitBounds(d.sites.map(s=>s.origin),{padding:[w<615?24:w<840?61:76,w<615?64:106],animate:false,maxZoom:18});
    }
    function selectSite(i,cell=null){
      $('site').value=i;selected=cell;render();
    }
    function inspectCell(){
      const el=$('cell');
      if(selected===null){
        el.textContent='Select any visible cell for details. Cell positions and lane geometry are approximate.';
        return;
      }
      const c=d.cells[selected],a=v.density(ref,selected,period),b=v.density(run,selected,period);
      el.textContent=d.sites[site].name+' · Cell '+(c.id+1)+' of 217 · '+c.group+' · '+fmt(c.dx,1)+' m · '+
        c.lanes+' lane'+(c.lanes===1?'':'s')+' · Density '+textPair(a,b,1)+' veh/km/lane';
    }
    function drawLines(){
      lines.clearLayers();
      for(const c of d.cells.filter(c=>c.key[1]===arm)){
        const x=v.density(ref,c.id,period),y=v.density(run,c.id,period),dif=y-x;
        const label='Cell '+(c.id+1)+' · '+textPair(x,y,1)+' veh/km/lane';
        const color=Math.abs(dif)<=1?'#778c85':dif<0?'#007269':'#c05b27';
        if(c.id===selected)L.polyline(c.coords,{color:'#233d3b',weight:13,interactive:false}).addTo(lines);
        L.polyline(c.coords,{color,weight:c.key===target()?8:5,opacity:.96})
          .bindTooltip(label,{sticky:true}).on('click',()=>selectSite(+c.key[0],c.id)).addTo(lines);
      }
      inspectCell();
    }
    function drawPins(){
      if(!run)return;
      pins.clearLayers();
      const size=map.getSize(),small=size.x<615;
      const width=small?30:size.x<840?110:128,height=small?29:66;
      for(const [i,s] of d.sites.entries()){
        const old=v.aggregate(ref,i+arm,period)?.[metric],value=v.aggregate(run,i+arm,period)?.[metric];
        const point=map.latLngToContainerPoint(s.origin);
        const y=point.y+(i%2===0?-1:1)*(small?38:66);
        const center=map.containerPointToLatLng([point.x,y]);
        L.polyline([s.origin,center],{weight:1.5,color:'#627c71',interactive:false}).addTo(pins);
        const label=s.name+' · '+textPair(old,value,2)+' '+v.metrics[metric][1];
        const amounts=old==null&&value==null?'Unavailable':textPair(old,value,Math.max(old??0,value??0)>=1000?1:2);
        const content=small?String(i+1):'<b>'+s.name+'</b><span>'+amounts+'</span><strong>'+
          changed(old,value,2)+'</strong>';
        const icon=L.divIcon({html:content,className:'pin'+(small?' small':'')+(site===i?' chosen':''),
          iconSize:[width,height]});
        const pin=L.marker(center,{icon,title:label,alt:label,riseOnHover:true,autoPanOnFocus:false})
          .on('click',()=>selectSite(i)).addTo(pins);
        pin.getElement().setAttribute('aria-label',label);
      }
      show('mapKey',(small?'Numbers follow the west-to-east table. ':'')+'Reference → comparison · '+v.metrics[metric].join(' · '));
    }
    function currentGroup(k){
      return [v.aggregate(ref,k,period),v.aggregate(run,k,period)];
    }
    function overview(){
      const items=[['main','SR-436'],['east','Eastbound'],['west','Westbound'],['side','Side streets']];
      const rows=items.map(([k,name])=>{
        const [x,y]=currentGroup(k);
        const out=k==='east'?'6W':k==='west'?'0E':null;
        const exits=out?col(...currentGroup(out),'through',1):'—';
        return [name,col(x,y,'delay',3),col(x,y,'queue',2),col(x,y,'served',1),exits,col(x,y,'backlog',1)];
      });
      table('overviewTable',['Scope','Delay · s/veh','Queue · m','Served · veh','Through exits','Outside · veh'],rows,0);
      show('time',v.span(d,period).join('–')+' · Reference → comparison');
      show('context',v.cases[$('case').value]+' · '+$('demand').selectedOptions[0].textContent+' · '+
        v.span(d,period).join('–')+' America/New_York · ');
      const dFull=run.scores.full,base=ref.scores.full;
      const change=(k,label)=>label+' '+delta(base[k].throughExit,dFull[k].throughExit);
      const reasons=dFull.failures.length?dFull.failures.map(k=>failures[k]).join(', '):'arterial delay did not fall';
      $('decision').innerHTML='<b>Full-hour decision · '+(dFull.qualifies?'Passed':'Rejected')+'</b> &nbsp; '+
        (dFull.qualifies?'':reasons[0].toUpperCase()+reasons.slice(1)+'. ')+
        'Delay '+delta(base.main.delay,dFull.main.delay,3)+' s/vehicle. Through exits '+change('east','EB')+', '+change('west','WB')+'.';
      show('caution','Boston’s repeated cycle omits reported side-street through greens. Side delay excludes approaches with no completed trips. Exterior queues still count. Renaissance has no modeled approach from the south.');
    }
    function chart(){
      const [label,unit]=v.metrics[metric],list=[];
      for(let j=1;j<=12;j++)list.push([v.aggregate(ref,target(),j)?.[metric],v.aggregate(run,target(),j)?.[metric]]);
      const high=Math.max(0,...list.flat().filter(Number.isFinite));
      const [lo,hi]=v.range(period);
      const text=j=>v.span(d,j).join('–')+' · '+textPair(...list[j-1],2)+' '+unit;
      show('chartTitle',label+' by five-minute interval');
      show('chartScale','Scale 0–'+fmt(high,1)+' '+unit);
      const display=$('bars');
      display.replaceChildren();
      for(const [idx,values] of list.entries()){
        const j=idx+1,b=document.createElement('button');
        b.type='button';b.title=text(j);b.setAttribute('aria-label',text(j));b.dataset.bin=j;
        if(j>=lo&&j<=hi)b.className='selected';
        const str=values.map(x=>x==null?'<i class="none">–</i>':'<i style="height:'+(high?Math.max(0,x)/high*100:0)+'%"></i>');
        b.innerHTML='<span>'+str.join('')+'</span>'+v.span(d,j)[0].slice(0,5);
        b.onmouseenter=b.onfocus=()=>show('chartReadout',text(j));
        b.onclick=()=>{$('period').value=String(j);render();display.children[idx].focus({preventScroll:true});};
        display.append(b);
      }
      show('chartReadout',hi===lo?text(lo):'Select a bar to show its five-minute interval on the map. A dash indicates no paired measure.');
    }
    function details(){
      const s=d.sites[site],k=target(),[x,y]=currentGroup(k);
      show('siteTitle',s.name+' · '+v.arms[arm]);
      show('action',v.actions[run.plan[site]]+' · '+s.cycle+' s cycle');
      const no='No classified movement split from the south. This approach is absent from the simulation.';
      const missing='Too little completed vehicle mass for paired delay. A dash is a missing result.';
      const detail=x&&y?x.delay==null||y.delay==null?missing:'Through, left and right service use fixed turn shares.':'';
      show('siteNote',!x?no:detail+' Through phase P'+s.phases[arm][0]+' green '+textPair(x.green,y.green,0)+
        ' s, unknown '+textPair(x.unknown,y.unknown,0)+' s. Outside at interval end '+textPair(x.backlog,y.backlog,1)+' vehicles.');
      const [label,unit]=v.metrics[metric];
      const rows=d.sites.map((name,i)=>{
        const [a,b]=currentGroup(i+arm),m=a?.[metric],n=b?.[metric];
        return ['<button type="button" data-pick="'+i+'">'+(i+1)+' · '+name.name+'</button><small>'+v.actions[run.plan[i]]+'</small>',pair(m,n,2),
          changed(m,n),col(a,b,'through',1),col(a,b,'left',1),col(a,b,'right',1)];
      });
      table('detailTable',['Intersection',label+' · '+unit,'Change','Through · veh','Left · veh','Right · veh'],rows,site);
      for(const button of $('detailTable').querySelectorAll('button'))button.onclick=()=>{
        selectSite(+button.dataset.pick);
        $('detailTable').querySelector('[data-pick="'+site+'"]').focus({preventScroll:true});
      };
      chart();
      const base=s.options.hold,selectedBudget=s.options[run.plan[site]];
      show('budgetTitle',s.name+' · full hour · seconds');
      const special=site===6?'The original hour shows green on P4 and P8. The repeated Boston cycle gives neither a through green. ':
        site===2?'Renaissance P3 and P8 coincide where jointly reported. No phase gaps were filled. ':
        site===4?'Plaza P3 and P8 cannot be substituted. One possible split was excluded because the next reported onset differed. ':'';
      show('phaseText',special+s.missing+' of '+s.cycle+' seconds in this cycle lack at least one indication. The first two columns of values use the original November record.');
      table('phaseTable',['Phase','Recorded green','Recorded unknown','Simulated green','Simulated unknown'],
        s.original.map((p,i)=>['P'+(i+1)+(x&&s.phases[arm][0]===i+1?' · Through':''),
          fmt(p.green,0),fmt(p.unknown,0),pair(base[i].green,selectedBudget[i].green,0),pair(base[i].unknown,selectedBudget[i].unknown,0)]),
        x?s.phases[arm][0]-1:-1);
    }
    let service;
    function displayService(){
      if(!service)return;
      const result=FloridaService.review(service,site,arm);
      $('serviceSite').value=site;
      $('serviceArm').value=arm;
      show('serviceName',result.title);
      table('serviceTurns',['Movement','Classified tracks','Phase','Original','Retained','Repeated','Served · replay → repeat'],result.summary);
      show('serviceQueue',result.note);
      $('serviceBoston').hidden=site!==6||!['N','S'].includes(arm);
      table('serviceInventory',['Site','Active IDs','Arterial check','All get green','All reported','Missing greens in repeat'],result.inventory,site);
    }
    async function loadService(){
      try{
        service=FloridaService.verify(await get('florida-simulation-service-coverage.local'),d);
        choices('serviceSite',d.sites.map((s,i)=>[i,s.name]),String(site));
        choices('serviceArm',Object.entries(v.arms),arm);
        for(const [from,to] of [['serviceSite','site'],['serviceArm','arm']])$(from).onchange=()=>{
          $(to).value=$(from).value;selected=null;render();
        };
        $('serviceCsv').onclick=()=>{
          const a=document.createElement('a');
          a.href=URL.createObjectURL(new Blob([FloridaService.csv(service)],{type:'text/csv;charset=utf-8'}));
          a.download='SR436-movement-service-2026-11-24.csv';
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
        };
        displayService();
        $('serviceStatus').hidden=true;$('serviceBody').hidden=false;
      }catch{
        service=null;
        show('serviceStatus','The local movement comparison is unavailable. The timing cases above are independent.');
      }
      if(location.hash==='#service'){
        $('service').open=true;
        requestAnimationFrame(()=>$('service').scrollIntoView());
      }
    }
    let observed,turn=['0','1','2'].includes(q.get('turn'))?Number(q.get('turn')):0;
    if(q.get('event')==='entry')$('eventKind').value='entry';
    function drawTiming(){
      if(!observed)return;
      const lib=MovementTiming,kind=$('eventKind').value,s=observed.sites[site];
      $('timingSite').value=site;$('timingArm').value=arm;
      const rows=lib.rows(s,arm,kind),r=rows[turn],p='P'+r.phase;
      show('timingTitle',s.name+' · '+v.arms[arm]);
      show('timingRule',kind==='departure'?
        'We look for the last movement after a stop of at least 2 seconds before entering the central area. Both clocks must identify the same step.':
        'We look for the first observed step into a circle 25 m from the sensor center. Some turns never enter that circle. This is a proximity check, separate from the CTM entry count.');
      const head=['Classified','Continuous','Events','Green','Yellow','Red','Unresolved'];
      table('timingTurns',['Turn','Phase',...head],rows.map((m,j)=>[
        '<button type="button" aria-pressed="'+(turn===j)+'">'+m.name+'</button>',m.classified?'P'+m.phase:'—',
        m.classified,m.kept,m.n,...(m.n?[m.g,m.y,m.r,m.u]:['—','—','—','—'])]),turn);
      $('timingTurns').querySelectorAll('button').forEach((el,j)=>el.onclick=()=>{
        turn=j;updateTiming();$('timingTurns').querySelectorAll('button')[j].focus({preventScroll:true});
      });
      const title=r.classified?r.name+' · '+p:r.name+' · No classified tracks';
      show('timingSelection',title);
      const bar=$('timingBar');bar.replaceChildren();bar.hidden=!r.n;
      const values=[r.g,r.y,r.r,r.u],labels=['green','yellow','red','unresolved'];
      const key=values.map((n,i)=>n+' '+labels[i]).join(', ');
      bar.setAttribute('aria-label',key);
      for(const [i,n] of values.entries())if(n){
        const span=document.createElement('span');
        span.style.background=['#08725d','#d39a20','#b74e37','#84918e'][i];
        span.style.flex=String(n);bar.append(span);
      }
      const noSample=arm==='S'&&site===2?'This approach has no classified movement split.':'No turn share is supported by this sample.';
      const reason=r.event.absent;
      const missing=[
        [reason.noEntryPair,'without a 25 m entry pair'],
        [reason.noStop,'without a qualifying stop and restart'],
        [reason.clockDisagreement,'with different departures on the two clocks']
      ].filter(([n])=>n).map(([n,k])=>n+' '+k+'. ').join('');
      show('timingReadout',!r.classified?noSample:
        (r.classified-r.kept)+' excluded by track checks. '+missing+
        (r.n?key+'. Green appears in '+r.greenBins+' of 12 five-minute bins and red in '+r.redBins+'.':'No event to compare with the phase.'));
      show('timingWarning',!r.classified?'':turn===2?'Right turns use the through signal in the CTM. A stop followed by movement can occur before the stop line.':
        r.leftFallback?'This left uses the through phase because the designated left phase had no reported green in the hour. Its actual permission remains uncertain.':
        'The phase assignment is a modeling assumption. Stable colors alone cannot verify it.');
      $('comparisonColors').hidden=!r.n;
      table('timingPairs',['Other ID','Both stable','Same color','Both green','Different','Unresolved'],Object.entries(r.event.joint).map(([id,x])=>{
        const a=lib.joint(x);return ['P'+id,a.n,a.same,a.bothGreen,a.differ,a.unresolved];
      }));
      const network=lib.network(observed,kind);
      table('timingAll',['Movement',...head],network,turn?turn+1:'WE'.includes(arm)?0:1);
      const west=observed.sites.map(s=>lib.rows(s,'E',kind)[2]);
      const sideRed=observed.sites.reduce((t,s)=>t+lib.rows(s,'S',kind)[2].r+lib.rows(s,'N',kind)[2].r,0);
      const kept=west.reduce((n,v)=>n+v.kept,0);
      show('timingScope',sideRed+' of '+network[3][6]+' right-turn events on red came from the side streets. '+
        (west.every(r=>!r.n)?'None of the '+kept+' continuous westbound right turns had the required 25 m entry pair. These results cannot establish how westbound right turns are served.':''));
    }
    function updateTiming(){
      q.set('turn',turn);q.set('event',$('eventKind').value);
      history.replaceState(null,'',url.pathname+'?'+q.toString()+location.hash);
      drawTiming();
    }
    async function loadTiming(){
      try{
        if(!service)throw Error('Movement shares unavailable');
        observed=MovementTiming.verify(await get('florida-simulation-observed-movements.local'),service);
        choices('timingSite',d.sites.map((s,i)=>[i,s.name]),String(site));
        choices('timingArm',Object.entries(v.arms),arm);
        for(const [from,to] of [['timingSite','site'],['timingArm','arm']])$(from).onchange=()=>{
          $(to).value=$(from).value;selected=null;render();
        };
        $('eventKind').onchange=updateTiming;
        for(const id of ['timingCsv','timingJointCsv'])$(id).onclick=()=>{
          const a=document.createElement('a'),pairs=id==='timingJointCsv';
          a.href=URL.createObjectURL(new Blob([MovementTiming.csv(observed,pairs)],{type:'text/csv;charset=utf-8'}));
          a.download='SR436-'+(pairs?'phase-pairs':'movement-checks')+'-2026-11-24.csv';
          a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
        };
        drawTiming();$('timingStatus').hidden=true;$('timingBody').hidden=false;
      }catch{
        observed=null;
        show('timingStatus','Local movement evidence is unavailable. The timing comparisons above are independent.');
      }
      if(location.hash==='#observed'){
        $('observed').open=true;
        requestAnimationFrame(()=>$('observed').scrollIntoView());
      }
    }
    function verdict(){
      const failed=Object.keys(labels).map(k=>{
        const before=ref.scores[k],after=run.scores[k];
        const reasons=after.failures.map(f=>failures[f]);
        if(after.main.delay>=before.main.delay-1e-6)reasons.unshift('arterial delay did not fall');
        if(!reasons.length&&after.value<=1e-10)reasons.push('no reward gain');
        return [labels[k],col(before.main,after.main,'delay',3),col(before.side,after.side,'delay',2),
          fmt(after.value,4),after.qualifies?'Passed':reasons.join(', ')];
      });
      table('guardTable',['Block','Arterial delay · s/veh','Side delay · s/veh','Reward','Decision'],failed,Object.keys(labels).indexOf(period));
      show('searchText','With recorded arrival timing, '+fmt(d.feasible,0)+' of '+fmt(d.grid,0)+' combinations met the service, queue and backlog requirements during training. '+d.qualified+' also lowered delay and earned a positive reward. The learning algorithm and the random search each tried 384 schedules. The table shows the best reward seen by each method.');
      table('searchTable',['Trials','Q-learning','Random search'],d.agent.map((a,i)=>[a.count,fmt(a.best,6),fmt(d.random[i].best,6)]));
    }
    function render(){
      const mode=$('demand').value,id=$('case').value;
      ref=d[mode].reference;run=d[mode][id];
      period=$('period').value;site=+$('site').value;
      arm=$('arm').value;metric=$('metric').value;
      for(const field of ['demand','case','period','site','arm','metric'])q.set(field,$(field).value);
      history.replaceState(null,'',url.pathname+'?'+q.toString()+location.hash);
      overview();details();verdict();drawLines();drawPins();displayService();drawTiming();
    }
    for(const id of ['demand','case','period','site','arm','metric'])$(id).onchange=()=>{
      if(id==='demand')setCases($('case').value);
      if(id==='arm'||id==='site')selected=null;
      render();
    };
    $('fit').onclick=fit;
    $('reset').onclick=()=>{$('period').value='full';render();};
    $('csv').onclick=()=>{
      const mode=$('demand').value,id=$('case').value;
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([v.csv(d,mode,id)],{type:'text/csv;charset=utf-8'}));
      a.download='SR436-simulation-'+mode+'-'+id+'.csv';
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
    };
    map.on('zoomend',drawPins);map.on('resize',()=>{fit();drawPins();});
    render();fit();drawPins();
    $('csv').disabled=false;
    loadService().then(loadTiming);
    document.querySelector('a[href="#observed"]').addEventListener('click',()=>{$('observed').open=true;});
    document.querySelector('a[href="#service"]').addEventListener('click',()=>{$('service').open=true;});
    window.addEventListener('hashchange',()=>{
      if(location.hash==='#observed'){$('observed').open=true;$('observed').scrollIntoView();}
      if(location.hash==='#service'){$('service').open=true;$('service').scrollIntoView();}
    });
    const section=location.hash.slice(1);
    if(['controls','overview','network','detail','coverage','checks'].includes(section))
      requestAnimationFrame(()=>$(section).scrollIntoView());
  }catch(e){
    $('content').hidden=true;$('csv').disabled=true;$('message').hidden=false;
    show('message','Offline timing results are unavailable. The local archive or a consistency check is missing.');
    console.error(e);
  }
})();
