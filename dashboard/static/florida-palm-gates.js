'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const query=new URLSearchParams(location.search),zone='America/New_York';
  const clock=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'});
  const date=t=>new Date(t*1000).toLocaleDateString('en-US',{timeZone:zone,month:'short',day:'numeric'});
  const fmt=(x,n=1)=>Number.isFinite(x)?x.toFixed(n):'—';
  const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
  const map=L.map('gate-map',{zoomSnap:.25,scrollWheelZoom:false,minZoom:14,maxZoom:21});
  map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('Roads © OpenStreetMap contributors');L.control.scale({imperial:false}).addTo(map);
  const roads=L.layerGroup().addTo(map),gates=L.layerGroup().addTo(map),key=L.control({position:'topright'}),caption=node('div','');caption.className='gate-key';key.onAdd=()=>caption;key.addTo(map);
  let data,health,version=0,lastView='',timer;
  new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('gate-map'));
  const live=()=>$('recording').value==='live';
  async function json(path){const res=await fetch(path,{cache:'no-store'});if(!res.ok)throw Error('Unavailable');return res.json();}
  json('/sr436-heatmap-roads.json').then(r=>{
    for(const [kind,points] of r.roads)L.polyline(points,{color:kind==='arterial'?'#b1b9ae':'#d1d7ce',weight:kind==='arterial'?3:1.4,interactive:false}).addTo(roads);
  }).catch(()=>{});
  json('/florida-simulation-palm-reference.local.json').then(proof=>{
    const through=proof.lateral.groups.EW;
    $('raw-check').textContent='On November 24, '+through.total.toLocaleString()+' tracks classified as through crossed the 70 m line in a broad search. Their median measured position was '+fmt(through.median)+' m north of the original axis. '+through.original+' crossed within the original strip and '+through.mapped+' within the mapped strip. Reprocessing the same '+proof.rawFrames.toLocaleString()+' frames gave '+proof.gates.original[70].unique+' and '+proof.gates.mapped[70].unique.toLocaleString()+' eligible entries across all movement classes. These are results for the November recording.';
  }).catch(()=>{});
  function table(host,headings,values,selected=-1){
    const t=document.createElement('table'),h=t.createTHead().insertRow();
    for(const s of headings){const a=node('th',s);a.scope='col';h.append(a);}
    const body=t.createTBody();
    for(const [i,list] of values.entries()){const row=body.insertRow();if(i===selected)row.className='active';
      for(const v of list){const td=row.insertCell();if(v instanceof Node)td.append(v);else td.textContent=v;}}
    $(host).replaceChildren(t);
  }
  json('/florida-simulation-palm-peak-reference.local.json').then(hours=>{
    const rows=hours.map(h=>{
      const through=h.lateral.groups.EW;
      return [clock(h.start)+'–'+clock(h.end),h.rawFrames.toLocaleString(),h.gates.original[70].unique.toLocaleString(),
        h.gates.mapped[70].unique.toLocaleString(),fmt(through.median),through.original+' / '+through.mapped+' / '+through.total];
    });
    table('peak-positions',['Hour · ET','Raw frames','Original entries','Mapped entries','Median through offset north (m)','Through crossings inside original / mapped / broad search'],rows);
    $('peak-evidence').hidden=false;
  }).catch(()=>{});
  function mapView(g,mask,b){
    gates.clearLayers();const geom=data.map;if(!geom)return;
    const bearing=geom.bearing*Math.PI/180,lat=geom.origin[0],lng=geom.origin[1];
    const evidence=mask==='mapped'?data.mappedEvidence:data.evidence;
    const segments=evidence?.examples[b]||[];
    function projected(x,y){
      const north=Math.sin(bearing)*x+Math.cos(bearing)*y,east=Math.cos(bearing)*x-Math.sin(bearing)*y;
      return [lat+north/111320,lng+east/(111320*Math.cos(lat*Math.PI/180))];
    }
    for(const fragment of segments)for(const [t,x,y] of fragment.points){
      if(!Number.isFinite(y))continue;
      L.circleMarker(projected(x,y),
        {radius:2.3,weight:0,fillColor:'#315895',fillOpacity:.70}).bindTooltip(clock(data.start+t)+' ET · '+(fragment.move||'unknown')).addTo(gates);
    }
    if($('starts').checked)for(const [t,x,y] of evidence?.firstSeen||[]){
      if(Math.floor(t/300)!==b || x>=g)continue;
      L.circleMarker(projected(x,y),{radius:3.5,weight:1.6,color:'#a24a23',fillOpacity:0})
        .bindTooltip('Through fragment first seen at '+clock(data.start+t)+' ET · '+fmt(x)+' m along road').addTo(gates);
    }
    const chosen=mask==='mapped'?'mapped':'legacy';
    for(const [n,label] of [[g,'Entry'],[10,'Downstream']]){
      const q=geom.gates[n],alt=chosen==='legacy'?'mapped':'legacy';
      L.polyline(q[alt],{weight:4,color:'#808d85',dashArray:'4 4',interactive:false}).addTo(gates);
      L.polyline(q[chosen],{weight:5,color:n===10?'#a05f24':'#175e55'}).addTo(gates);
      L.circleMarker(q[chosen][1],{radius:3,color:n===10?'#a05f24':'#175e55'}).addTo(gates)
        .bindTooltip(label+' · '+n+' m',{permanent:true,direction:n===10?'left':'right',className:'gate-label'});
    }
    L.circleMarker(geom.origin,{radius:4,color:'#233e41'}).addTo(gates).bindTooltip('Sensor origin');
    const measured=data.lateral?.bins[b];
    if(g===70 && Number.isFinite(measured?.median)){
      L.circleMarker(projected(70,measured.median),{radius:5.5,color:'#272f2f',weight:2.5,fillColor:'#fff',fillOpacity:1})
        .addTo(gates).bindTooltip('Median through crossing · '+fmt(measured.median)+' m north');
    }
    const scope=data.mode;
    if(lastView!==scope){
      const all=[geom.origin,...[70,10].flatMap(n=>[...geom.gates[n].legacy,...geom.gates[n].mapped])];
      map.invalidateSize({pan:false});map.fitBounds(all,{padding:[Math.min(70,map.getSize().x*.20),48],maxZoom:18.5,animate:false});lastView=scope;
    }
    caption.textContent=clock(data.start+b*300)+' ET · '+g+' → 10 m';
    const o=data.gates[g][mask][b],m=data.gates[g].model?.[b];
    caption.append(node('small','Entries · recorded '+(o.covered?o.count:'—')+' / CTM '+fmt(m?.count)),node('small','Delay · '+fmt(o.delay)+' / '+fmt(m?.delay)+' s/veh'));
  }
  function sample(ev,g,i){
    const svg=$('traces'),ns='http://www.w3.org/2000/svg',base=300*i;
    function add(tag,props,text){const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(props))n.setAttribute(k,v);
      if(text!==undefined)n.textContent=text;svg.append(n);}
    svg.replaceChildren();
    const x=t=>56+(t-base)*2.07,y=a=>14+(120-a)*.74;
    for(const [v,color] of [[-100,'#c7d3cc'],[10,'#aa6431'],[g,'#176459'],[100,'#c7d3cc']]){
      add('line',{x1:54,x2:681,y1:y(v),y2:y(v),stroke:color,'stroke-dasharray':'4 4'});
      add('text',{x:47,y:y(v)+4,'text-anchor':'end','font-size':13},v+' m');}
    for(const seg of ev.examples[i])add('polyline',{points:seg.points.map(([t,p])=>x(t)+','+y(p)).join(' '),fill:'none',stroke:'#245969','stroke-width':1.8});
    for(let j=0;j<=5;j++)add('text',{x:x(base+60*j),y:213,'text-anchor':'middle','font-size':12},clock(data.start+base+60*j));
    $('sample-title').textContent='Observed portions · '+clock(data.start+base)+'–'+clock(data.start+base+300)+' ET';
  }
  function seriesChart(key,g,selected){
    const svg=$(key+'-chart'),ns='http://www.w3.org/2000/svg';
    svg.replaceChildren();
    const draw=(tag,props,text)=>{
      const el=document.createElementNS(ns,tag);
      for(const [k,v] of Object.entries(props))el.setAttribute(k,v);
      if(text!==undefined)el.textContent=text;
      svg.append(el);return el;
    };
    const trial=data.gates[g];
    const series=[['Original','#4e657b',trial.observed],['Mapped','#147255',trial.mapped],['CTM','#ac5526',trial.model]]
      .filter(([, ,rows])=>rows).map(([label,color,rows])=>({label,color,values:rows.map(row=>{
        if(!row || row.covered===0)return null;
        return row[key]??null;
      })}));
    const vals=series.flatMap(s=>s.values.filter(Number.isFinite));
    const low=Math.min(0,...vals),high=Math.max(1,...vals),x=i=>52+i*53,y=v=>144-(v-low)*123/(high-low);
    draw('rect',{x:x(selected)-20,y:14,width:40,height:132,fill:'#e7eee8'});
    for(let k=0;k<4;k++){
      const v=low+(high-low)*k/3;
      draw('line',{x1:50,x2:667,y1:y(v),y2:y(v),stroke:'#d2dad4'});
      draw('text',{x:44,y:y(v)+3,'text-anchor':'end','font-size':11},fmt(v,Math.abs(v)<2?1:0));
    }
    for(const s of series){
      let last=null;
      s.values.forEach((v,i)=>{
        if(!Number.isFinite(v)){last=null;return;}
        if(last!==null)draw('line',{x1:x(i-1),y1:y(last),x2:x(i),y2:y(v),stroke:s.color,'stroke-width':1.6,
          'stroke-dasharray':s.label==='CTM'?'5 3':'none'});
        const point=draw('circle',{cx:x(i),cy:y(v),r:3.3,fill:s.color});
        const title=document.createElementNS(ns,'title');
        title.textContent=clock(data.start+i*300)+' · '+s.label+' '+fmt(v);point.append(title);last=v;
      });
    }
    for(const i of [0,3,6,9,11])draw('text',{x:x(i),y:165,'text-anchor':'middle','font-size':11},clock(data.start+i*300));
  }
  function render(){
    if(!data)return;
    const mask=$('mask').value,g=Number($('gate').value),b=Number($('interval').value),trial=data.gates[g];
    const obs=trial[mask],ev=mask==='mapped'?data.mappedEvidence:data.evidence,model=trial.model||[];
    const o=obs[b],m=model[b],selected=time=>{const btn=node('button',clock(time));btn.type='button';btn.disabled=Boolean(data.savedBins&&!data.savedBins[(time-data.start)/300]);btn.onclick=()=>{
      $('follow').checked=false;$('interval').value=String((time-data.start)/300);if(!live())shareView();render();};return btn;};
    $('plane').textContent='Solid lines show the selected filter at each gate. Dashed lines show the other filter. The mapped westbound center at the '+g+' m gate is '+fmt(data.map.gates[g].offset)+' m north of the sensor axis.';
    mapView(g,mask,b);seriesChart('count',g,b);seriesChart('delay',g,b);
    const trips=series=>series?.covered?series.n:'—';
    const both=series=>[series?.covered?series.count:'—',fmt(series?.delay),trips(series)];
    table('compare',['Entry → downstream','Original entries','Original delay (s/veh)','Complete trips','Mapped entries','Mapped delay (s/veh)','Complete trips','CTM entries','CTM delay (s/veh)'],[70,50,30].map(n=>{
      const v=data.gates[n];
      return [n+' → 10 m',...both(v.observed[b]),...both(v.mapped?.[b]),fmt(v.model?.[b]?.count),fmt(v.model?.[b]?.delay)];
    }),[70,50,30].indexOf(g));
    const metric=(title,value)=>{const el=node('div',title);el.append(node('strong',value));return el;};
    $('metrics').replaceChildren(metric('Recorded / modeled entries',(o.covered?o.count:'—')+' / '+fmt(m?.count)),metric('Recorded / modeled delay',fmt(o.delay)+' / '+fmt(m?.delay)+' s/veh'),metric('Recorded complete trips',String(trips(o))));
    $('model-note').textContent=data.modelReason||('Both series use '+(g-10)+' m and the same free-flow speed. '+(data.mode!=='archive'?'The CTM uses the external gate counts recorded for each interval and signal reports with frozen November physics. Missing boundary intervals have no CTM value. Each supported block restarts with a ten-minute modeled warm-up.':'The December replay uses the November calibration and the prior Boston and Plaza phase updates. The retained December tracks support a gate-distance test. Raw frames for recomputing the carriageway filter were unavailable for that hour.'));
    table('hour',['Start · ET','Recorded entries','CTM entries','Recorded delay (s/veh)','CTM delay (s/veh)','Complete trips','Frame seconds','Known WB through phase (s)'],obs.map((v,i)=>[
      selected(data.start+i*300),v.covered?v.count:'—',fmt(model[i]?.count),fmt(v.delay),fmt(model[i]?.delay),trips(v),v.covered!=null?v.covered+'/300':'—',data.sources[data.site].knownWestboundBins?.[i]??'—']),b);
    const point=data.lateral?.bins[b];
    $('live-offset').textContent=o.covered===0?'No Palm frames were available in this interval. Entries and delay are unavailable.':point?(point.total?('At the 70 m line this interval, '+point.total+' classified through crossings had a median lateral position '+fmt(point.median)+' m north of the axis. '+point.original+' lay inside the original strip and '+point.mapped+' inside the mapped strip. The white marker shows the median when 70 m is selected.'):'No classified through crossing at 70 m had a measurable lateral position in this interval.'):'';
    $('track-section').hidden=!ev;$('start-option').hidden=!ev;$('point-key').hidden=!ev;
    $('corridor-detail').hidden=!data.corridor;
    if(data.corridor){
      table('corridor',['Intersection','Direction','Original entries','CTM entries','Original delay (s/veh)','CTM delay (s/veh)','Complete trips','Known phase (s)'],Object.values(data.corridor).map(a=>{
        const r=a.observed[b],v=a.model[b];return [a.name,a.dir+(a.boundary?' · input boundary':''),r.covered?r.count:'—',fmt(v?.count),fmt(r.delay),fmt(v?.delay),trips(r),a.known[b]];
      }));
    }
    if(!ev)return;
    $('audit').textContent=ev.startInside70+' of '+ev.fragments+' eligible westbound fragments began inside the 70 m gate, including '+ev.throughInside70+' of '+ev.through+' classified through fragments. The median starting position was '+fmt(ev.medianStart)+' m east of the origin. Totals below deduplicate each local object within the hour.';
    const edge=data.evidence.edgeStarts;
    if(edge?.measured){
      $('edge-note').textContent='With the original filter, '+edge.withinOneMetreNorth+' of '+edge.measured+' westbound through fragments that began inside the 70 m gate had their first measured position within 1 m of the northern strip edge. The median first position was '+fmt(edge.medianOffset)+' m north of the axis, beside the 18 m cutoff.';
    }else $('edge-note').textContent='';
    const sampling=data.sampling;
    if(sampling){
      const gaps=sampling.observationGaps;
      $('coverage-note').textContent=data.frames.toLocaleString()+' saved frames, '+sampling.processedFrames.toLocaleString()+' processed. '+data.sources[data.site].frameSeconds+' of 3,600 seconds had frames. '+gaps.length+' observation gaps exceeded 1.5 seconds'+(gaps.length?', longest '+fmt(Math.max(...gaps.map(([a,b])=>b-a)))+' s':'')+'. Westbound through signal state was known for '+data.sources[data.site].knownWestbound+' seconds.';
    }
    const original=data.evidence,road=data.mappedEvidence;
    table('crossings',['Gate east of sensor','Original strip · entries','Mapped strip · entries','Through / turn / unknown · selected strip'],[70,50,30,10].map(n=>{
      const v=ev.tallies[n].moves;const through=v.EW??0,unknown=v.unknown??0;
      return [n+' m',original.tallies[n].unique,road?.tallies[n].unique??'Unavailable',through+' / '+(ev.tallies[n].unique-through-unknown)+' / '+unknown];}));
    sample(ev,g,b);
  }
  function status(){
    if(!data)return;const now=Date.now()/1000;
    const building=health?.state==='building'&&now-health.updated<300;
    const fresh=(health?.state==='receiving'&&now-health.updated<125)||building;
    const isLive=live()&&fresh&&now-data.end<660&&now>=data.end;
    $('feed').classList.toggle('stale',live()&&!isLive);
    $('feed').textContent=(live()?(isLive?(building?'Computing next interval · last published hour':'Live · last completed five-minute window'):'Last saved live hour · feed or publisher delayed'):(data.mode==='audit'?'Saved audit · '+data.savedBins.filter(Boolean).length+' of 12 five-minute intervals':data.mode==='evening'?'December 9 replay · same clock hour, both filters':'Recorded December 8 replay'))+' · '+date(data.start)+' '+clock(data.start)+'–'+(date(data.start)===date(data.end)?'':date(data.end)+' ')+clock(data.end)+' America/New_York.';
    if(health?.summary?.expected!==undefined){
      $('progress').textContent='Audit '+(health.auditComplete?'complete':health.state)+' · '+date(health.start)+' '+clock(health.start)+' to '+date(health.until)+' '+clock(health.until)+' ET. '+health.summary.bins+' of '+health.summary.expected+' complete five-minute intervals saved. '+health.summary.missingDue+' elapsed intervals await a publication. '+health.summary.lowCoverage+' saved intervals had less than 240 seconds of Palm reception. '+(health.summary.bins-health.summary.gates['70'].observed.bins)+' had no Palm frames.';
      $('checks').textContent=health.reason||'Count error uses intervals with at least 240 seconds each of Palm frame coverage and known westbound through phase. At least half of downstream crossings must have a recorded entry. Count error requires a positive observed count. Delay error also requires 15 complete recorded trips and a modeled delay. Blank cells indicate insufficient evidence.';
      const positions=health.summary.positions;
      $('audit-positions').textContent=positions?.bins?('Raw crossing positions saved for '+positions.bins+' intervals. Of '+positions.total.toLocaleString()+' classified through crossings found in the broad search, '+positions.original.toLocaleString()+' were inside the original strip and '+positions.mapped.toLocaleString()+' inside the mapped strip.'):'';
      const periods=[['All saved','all'],['07–09 ET','morning'],['16–18 ET','afternoon']];
      const comparisons=health.summary.comparisons;
      $('peak-totals').hidden=!comparisons;
      if(comparisons){
        const rows=[];
        for(const [period,key] of periods){
          const group=comparisons[key];
          for(const [method,label] of [['observed','Original strip'],['mapped','Mapped strip'],['model','CTM']]){
            const values=group[method],digits=method==='model'?1:0;
            rows.push([period,label,group.bins,fmt(values.entries,digits),fmt(values.trips,digits),fmt(values.delay)]);
          }
        }
        table('paired-periods',['Period','Source','Shared intervals','Entries','Completed trips','Mean delay (s/veh)'],rows);
      }
      const errors=[];
      for(const [period,key] of periods){
        const group=key==='all'?health.summary.gates['70']:health.summary.peaks[key];
        for(const [method,label] of [['observed','original'],['mapped','mapped']]){
          const v=group[method];
          errors.push([period+' · '+label,v.countBins,fmt(v.countMAE),v.delayBins,fmt(v.delayMAE)]);
        }
      }
      table('audit-summary',['Period / strip','Count bins','Count MAE (veh)','Delay bins','Delay MAE (s/veh)'],errors);

    }else $('progress').textContent='Live publisher status unavailable.';
  }
  let geometry,preferredHour=query.get('hour'),preferredBin=query.get('bin'),preferredStrip=query.get('strip');
  async function readAudit(){
    const file=await fetch('/florida-simulation-palm-day.local.csv',{cache:'no-store'});
    if(!file.ok)throw Error('Audit export unavailable');
    geometry??=await json('/florida-simulation-palm-archive.local.json');
    const hours=PalmHistory.read(await file.text()),keys=Array.from(hours.keys()).sort((a,b)=>a-b);
    const select=$('audit-hour'),requested=Number(preferredHour||select.value);
    const hour=hours.has(requested)?requested:keys.at(-1);
    if(!Number.isFinite(hour))throw Error('No saved five-minute intervals');
    return {hours:keys,hour,payload:PalmHistory.packet(hours,hour,geometry)};
  }
  async function load(reset=false){
    const gen=++version,mode=$('recording').value;
    clearTimeout(timer);$('audit-hour-label').hidden=mode!=='audit';if(reset){data=null;lastView='';$('content').hidden=true;$('feed').textContent='Loading gate comparisons…';}
    const [a,b]=await Promise.allSettled([mode==='audit'?readAudit():json('/florida-simulation-palm-'+mode+'.local.json'),json('/florida-simulation-palm-status.local.json')]);
    if(gen!==version)return;health=b.status==='fulfilled'?b.value:null;
    let p=a.value;
    if(mode==='audit'&&a.status==='fulfilled'){
      const select=$('audit-hour');
      if(Array.from(select.options,x=>Number(x.value)).join()!==p.hours.join())
        select.replaceChildren(...p.hours.map(t=>new Option(date(t)+' · '+clock(t)+'–'+clock(t+3600),t)));
      select.value=String(p.hour);preferredHour=select.value;p=p.payload;
    }
    if(a.status==='fulfilled'&&p.schema===1&&p.map&&p.mode===mode){
      const isNew=!data||data.end!==p.end||data.revision!==p.revision||reset;
      if(isNew){
        const prev=data?data.start+300*Number($('interval').value):null;data=p;
        $('content').hidden=false;$('follow-label').hidden=!live();
        $('mask').options[1].disabled=!data.gates[70].mapped;
        if(reset)$('mask').value=data.gates[70].mapped&&preferredStrip!=='observed'?'mapped':'observed';
        if($('mask').value==='mapped'&&!data.gates[70].mapped)$('mask').value='observed';
        let bin=reset?(mode==='audit'?p.savedBins.lastIndexOf(true):live()?11:8):live()&&$('follow').checked?11:Math.max(0,Math.min(11,Math.round((prev-p.start)/300)));
        if(reset&&mode!=='live'&&/^(?:[0-9]|1[01])$/.test(preferredBin)&&(!p.savedBins||p.savedBins[Number(preferredBin)]))bin=Number(preferredBin);
        $('interval').replaceChildren(...p.gates[70].observed.map((_,i)=>{
          const option=new Option(clock(p.start+i*300)+'–'+clock(p.start+(i+1)*300),i);
          option.disabled=Boolean(p.savedBins&&!p.savedBins[i]);return option;
        }));
        $('interval').value=String(bin);render();
      }
      status();
    }else if(data){$('feed').textContent='Refresh unavailable · displaying saved hour ending '+date(data.end)+' '+clock(data.end)+' ET.';$('feed').classList.add('stale');}
    else $('feed').textContent='Gate comparison unavailable for this window. Waiting for a complete publication.';
    timer=setTimeout(()=>load(),20000);
  }
  $('recording').value=['archive','evening','audit'].includes(query.get('source'))?query.get('source'):'live';$('gate').value=/^(30|50|70)$/.test(query.get('gate'))?query.get('gate'):($('recording').value==='archive'?'30':'70');
  function shareView(){
    const url=new URL(location.href);
    url.searchParams.set('source',$('recording').value);
    if($('recording').value==='audit')url.searchParams.set('hour',$('audit-hour').value);
    else url.searchParams.delete('hour');
    if(live())url.searchParams.delete('bin');
    else url.searchParams.set('bin',$('interval').value);
    if(data?.gates[70].mapped)url.searchParams.set('strip',$('mask').value);
    else url.searchParams.delete('strip');
    url.searchParams.set('gate',$('gate').value);
    history.replaceState(null,'',url);
  }
  $('recording').onchange=async()=>{
    preferredBin=null;preferredStrip=null;$('follow').checked=true;
    $('gate').value=$('recording').value==='archive'?'30':'70';
    await load(true);if(data)shareView();
  };
  $('audit-hour').onchange=async()=>{preferredHour=$('audit-hour').value;preferredBin=null;await load(true);shareView();};
  $('starts').onchange=render;$('mask').onchange=()=>{preferredStrip=$('mask').value;shareView();render();};$('gate').onchange=()=>{shareView();render();};$('interval').onchange=()=>{$('follow').checked=false;if(!live())shareView();render();};
  $('follow').onchange=()=>{if($('follow').checked){$('interval').value='11';render();}};load(true);
})();
