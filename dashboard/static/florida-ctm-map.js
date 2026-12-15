'use strict';
const FloridaCellMap=(()=>{
  const latM=111000,lngM=97600;
  const palette=['#9fbfc8','#6eb2ae','#287d79','#d99c48','#c05b31','#832f2b'];
  const thresholds=[10,30,50,75,100];
  const directions={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const limits=['<10','10–<30','30–<50','50–<75','75–<100','100+'];
  const distance=(a,b)=>Math.hypot((a[0]-b[0])*latM,(a[1]-b[1])*lngM);
  function geometry(sites,roads,axes={}){
    const lines={};
    for(const d of ['eastbound','westbound']){
      const line=[];
      for(let i=1;i<sites.length;i++){
        const left=sites[i-1],right=sites[i];
        const points=roads.links[left.id+'|'+right.id]?.[d];
        if(!points || points.length<2)throw Error('Missing SR-436 carriageway geometry');
        const cumulative=[0];
        for(let j=1;j<points.length;j++)cumulative.push(cumulative[j-1]+distance(points[j-1],points[j]));
        if(cumulative.at(-1)<=0)throw Error('Empty SR-436 carriageway');
        points.forEach((p,j)=>{
          const station=left.station+(right.station-left.station)*cumulative[j]/cumulative.at(-1);
          if(!line.length || station>line.at(-1).s+1e-8)line.push({s:station,p});
        });
      }
      lines[d]=line;
    }
    function onRoad(line,s){
      let j=1;
      while(j<line.length-1 && line[j].s<s)j++;
      const a=line[j-1],b=line[j],f=(s-a.s)/(b.s-a.s);
      return a.p.map((x,k)=>x+f*(b.p[k]-x));
    }
    return cell=>{
      const id=Number.parseInt(cell.approach),arm=cell.approach.at(-1),site=sites[id];
      const main=arm==='W'||arm==='E',sign=arm==='W'?1:-1;
      let coords,basis;
      if(main){
        const line=lines[arm==='W'?'eastbound':'westbound'];
        const start=site.station+sign*cell.start,end=site.station+sign*cell.end;
        const inner=line.filter(p=>p.s>Math.min(start,end)&&p.s<Math.max(start,end));
        if(sign<0)inner.reverse();
        coords=[onRoad(line,start),...inner.map(n=>n.p),onRoad(line,end)];
        basis=Math.min(start,end)<line[0].s || Math.max(start,end)>line.at(-1).s?'Carriageway tangent extended at the outer boundary':'Mapped carriageway, scaled to CTM station distances';
      }else{
        const axis=axes[site.id+'|'+arm];
        const base=axis?.point??[site.origin.lat,site.origin.lng];
        const east=axis?.east??0,north=axis?.north??(arm==='N'?1:-1);
        coords=[cell.start,cell.end].map(s=>[base[0]-s*north/latM,base[1]-s*east/lngM]);
        basis=axis?'Approximate inbound axis from OSM way '+axis.way:'Assumed north/south axis from the sensor origin';
      }
      // Offset movement groups only to make coincident model cells selectable.
      const offset=cell.group==='left'?3.5:cell.group==='right'?-3.5:0;
      if(offset){
        const a=coords[0],b=coords.at(-1),length=distance(a,b);
        const north=(b[0]-a[0])*latM/length,east=(b[1]-a[1])*lngM/length;
        coords=coords.map(p=>[p[0]+offset*east/latM,p[1]-offset*north/lngM]);
      }
      return {coords,site,arm,basis};
    };
  }
  function create(){
    const $=id=>document.getElementById(id);
    const map=L.map('ctm-map-canvas',{zoomSnap:.25,scrollWheelZoom:false,maxZoom:21,minZoom:13}).setView([28.663,-81.378],16);
    map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('Roads © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>');
    L.control.scale({imperial:false}).addTo(map);
    const background=L.layerGroup().addTo(map),marks=L.layerGroup().addTo(map);
    let roads,dataset,mesh,results,gap,boston,onBostonInspect,onBostonDraw,features=[],axes={},selection=null,loadError='';
    map.createPane('ctm-selection').style.zIndex=399;
    let outline;
    const key=L.control({position:'topright'}),caption=document.createElement('div');
    caption.className='boston-map-key';caption.hidden=true;
    key.onAdd=()=>caption;key.addTo(map);
    function fit(){if(dataset)map.fitBounds(dataset.sites.map(s=>[s.origin.lat,s.origin.lng]),{padding:[22,25],maxZoom:18,animate:false});}
    const fmt=v=>v.toLocaleString('en-US',{maximumFractionDigits:1});
    const time=t=>new Date(t*1000).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    function visible(a){const dir=$('map-direction').value;return dir==='all'||(dir==='side'?['N','S'].includes(a):a===dir);}
    const isBoston=scenario=>scenario==='boston'||scenario==='boston-before';
    function fitBoston(){
      if(!boston)return;
      const sites=dataset.sites.filter(s=>boston.sites.some(x=>x.id===s.id));
      const pad=Math.min(65,Math.floor(map.getSize().x*.19));
      map.stop();map.fitBounds(sites.map(s=>[s.origin.lat,s.origin.lng]),{padding:[pad,35],maxZoom:18,animate:false});
    }
    function densities(scenario){
      if(isBoston(scenario))return boston?.density[scenario==='boston'?'after':'before'];
      return scenario==='plaza' ? gap?.density : results?.[scenario]?.cellDensity;
    }
    function inspect(id){
      selection=id;
      if(outline)outline.remove();
      outline=L.polyline(features[id].coords,{color:'#152c31',weight:9,opacity:.9,interactive:false,pane:'ctm-selection'}).addTo(map);
      const f=features[id],c=mesh.cells[id],values=densities($('map-scenario').value);
      const bin=Number($('map-bin').value),density=values?.[bin]?.[id];
      const showGap=gap && f.site.id===gap.site && f.arm==='E' && ['plaza','replay'].includes($('map-scenario').value);
      $('map-gap-readout').hidden=!showGap;
      if(showGap){
        const r=gap.rows[bin],v=x=>Number.isFinite(x)?fmt(x):'—';
        $('map-gap-name').textContent='Plaza westbound · '+time(r.start).slice(0,5)+' ET';
        $('map-gap-count').textContent='Entries · recorded '+v(r.recorded.count)+' / original '+v(r.before.count)+' / revised '+v(r.after.count);
        $('map-gap-delay').textContent='Delay (s/veh) · recorded '+v(r.recorded.delay)+' / original '+v(r.before.delay)+' / revised '+v(r.after.delay);
      }
      if(isBoston($('map-scenario').value) && f.arm==='E' && boston?.sites.some(s=>s.id===f.site.id))onBostonInspect(f.site.id);
      $('map-cell').value=String(id);
      const link=$('map-to-check'),windowId=$('window').value;
      link.hidden=!['W','E'].includes(f.arm)||!windowId.startsWith('fit-');
      if(!link.hidden){
        const query=new URLSearchParams({recording:windowId.slice(4),site:f.site.id,direction:directions[f.arm],bin:$('map-bin').value});
        link.href='/florida-model-check.html?'+query+'#intervals';
        link.textContent='Check the recorded-phase replay at '+f.site.name+' · '+directions[f.arm];
      }
      $('map-detail').textContent='Cell '+id+' · '+f.site.name+' · '+directions[f.arm]+' · '+c.group+' · '+fmt(c.dx)+' m · '+c.lanes+' lane(s) · storage '+fmt(c.storage)+' vehicles'+(Number.isFinite(density)?' · mean density '+fmt(density)+' veh/km/lane':'')+'. '+f.basis+'.';
    }
    function draw(){
      marks.clearLayers();caption.hidden=true;
      if(!dataset||!mesh||!roads){$('map-message').textContent=loadError||'Loading local road geometry…';return;}
      const bin=Number($('map-bin').value),scenario=$('map-scenario').value;
      const values=densities(scenario)?.[bin];
      const shown=mesh.cells.filter(c=>visible(features[c.id].arm));
      const choose=$('map-cell');
      choose.replaceChildren(...shown.map(c=>new Option(c.id+' · '+features[c.id].site.name+' · '+directions[features[c.id].arm]+' · '+c.group,String(c.id))));
      for(const c of shown)L.polyline(features[c.id].coords,{weight:8,color:'#fffdf8',interactive:false,lineCap:'butt'}).addTo(marks);
      for(const c of shown){
        const f=features[c.id],v=values?.[c.id];
        const colour=Number.isFinite(v)?palette[thresholds.filter(threshold=>v>=threshold).length]:'#9daba7';
        const shape=L.polyline(f.coords,{weight:5,color:colour,lineCap:'butt'}).addTo(marks);
        shape.bindTooltip(f.site.name+' · '+directions[f.arm]+' · cell '+c.id+(Number.isFinite(v)?' · '+fmt(v)+' veh/km/lane':''));
        shape.on('click',()=>inspect(c.id));
      }
      for(const c of shown)L.circleMarker(features[c.id].coords[0],{radius:1.4,stroke:false,fillColor:'#fff',fillOpacity:.94,
        interactive:false,className:'ctm-cell-tick'}).addTo(marks);
      for(const [i,site] of dataset.sites.entries()){
        const point=L.circleMarker([site.origin.lat,site.origin.lng],{radius:4,color:'#173b40',fillColor:'#fff',fillOpacity:1,weight:2}).addTo(marks);
        const edge=i===0||i===dataset.sites.length-1;
        const plazaFocus=site.id===gap?.site && ['replay','plaza'].includes(scenario);
        const comparison=isBoston(scenario) && ['E','all'].includes($('map-direction').value) && boston?.sites.find(s=>s.id===site.id);
        let label=site.name;
        if(comparison){
          const metric=$('boston-metric').value,row=comparison.rows[bin],numbers=document.createElement('span');
          numbers.textContent=['recorded','before','after'].map(k=>Number.isFinite(row[k][metric])?fmt(row[k][metric]):'—').join(' / ');
          label=document.createElement('div');label.append(site.name,numbers);
        }
        point.bindTooltip(label,{permanent:true,direction:i%2?'bottom':'top',offset:[0,i%2?7:-7],
          className:'ctm-site-label '+(comparison?'key-station boston-label':edge||i===3||plazaFocus?'key-station':'minor-station')});
        point.on('click',()=>{
          const c=shown.find(c=>features[c.id].site.id===site.id && (!comparison||features[c.id].arm==='E') && c.group==='shared');
          if(c)inspect(c.id);
        });
      }
      $('map-message').textContent=shown.length+' of '+mesh.cells.length+' cells · '+time(dataset.start+bin*300)+'–'+time(dataset.start+(bin+1)*300)+' America/New_York · '+(values?'five-minute mean simulated density':'waiting for simulation');
      if(gap && (scenario==='plaza'||scenario==='replay')){
        const p=gap.evidence[2][bin];
        $('map-message').textContent+=' · Plaza phase 2: '+p.strict+' s complete'+(scenario==='plaza'?', '+p.partial+' s from partial reports':'');
      }
      if(isBoston(scenario) && boston){
        if(['E','all'].includes($('map-direction').value)){
          caption.hidden=false;
          const metric=$('boston-metric').value==='delay'?'Delay (s/veh)':'Entries (vehicles)';
          caption.textContent=metric+' · '+time(dataset.start+300*bin).slice(0,5)+' ET';
          const order=document.createElement('small');order.textContent='Recorded / Before / After';caption.append(order);
        }
        const e=boston.signal.evidence[2][bin];
        $('map-message').textContent+=' · Boston phase 2: '+e.strict+' s complete, '+(scenario==='boston'?e.partial:0)+' s used from partial reports';
      }
      if(shown.length)inspect(shown.some(c=>c.id===selection)?selection:shown[0].id);
      else $('map-detail').textContent='No active cells for this selection.';
      if(onBostonDraw)onBostonDraw();
    }
    function locate(){if(roads&&dataset&&mesh){const locateCell=geometry(dataset.sites,roads,axes);features=mesh.cells.map(locateCell);}draw();}
    fetch('/sr436-heatmap-roads.json').then(r=>{if(!r.ok)throw Error();return r.json();}).then(g=>{
      roads=g;for(const [kind,points] of g.roads)L.polyline(points,{weight:kind==='arterial'?3:1.2,color:kind==='arterial'?'#d1d2c8':'#d8ded6',interactive:false}).addTo(background);
      locate();
    }).catch(()=>{loadError='Local road geometry is unavailable.';$('map-message').textContent=loadError;});
    for(const id of ['map-bin','map-scenario','map-direction'])$(id).onchange=draw;
    $('map-cell').onchange=()=>{const id=Number($('map-cell').value);inspect(id);map.fitBounds(features[id].coords,{maxZoom:19,padding:[40,40]});};
    $('map-fit').onclick=fit;
    $('boston-fit').onclick=fitBoston;
    $('boston-metric').onchange=draw;
    $('map-scenario').onchange=()=>{
      if(boston && isBoston($('map-scenario').value)){
        focusWestbound($('map-scenario').value,Number($('map-bin').value),$('boston-site').value,'three');
      }else draw();
    };
    for(const [i,color] of palette.entries()){
      const chip=document.createElement('span'),dot=document.createElement('i');dot.style.background=color;chip.append(dot,limits[i]);$('map-legend').append(chip);
    }
    const labelScale=()=>{
      const canvas=$('ctm-map-canvas'),zoom=map.getZoom();
      canvas.classList.toggle('ctm-full-labels',zoom>=17.5 || (zoom>=16.5 && map.getSize().x>700));
      canvas.classList.toggle('ctm-cell-boundaries',zoom>=16);
    };
    map.on('zoomend',labelScale);labelScale();
    new ResizeObserver(()=>{map.invalidateSize({pan:false});labelScale();}).observe($('ctm-map-canvas'));
    function focusWestbound(scenario,bin,siteId,view){
      if(!mesh)return;
      const siteIndex=dataset.sites.findIndex(site=>site.id===siteId);
      const cell=mesh.cells.find(c=>c.approach===siteIndex+'E' && c.group==='shared');
      if(!cell)return;
      $('map-direction').value='E';$('map-scenario').value=scenario;$('map-bin').value=String(bin);
      selection=cell.id;
      if(view==='three')fitBoston();
      if(view==='station'){
        const origin=dataset.sites[siteIndex].origin;
        map.stop();map.setView([origin.lat,origin.lng],17.25,{animate:false});
      }
      draw();
    }
    return {
      setData(input,network){
        if(outline){outline.remove();outline=null;}
        boston=null;onBostonInspect=null;onBostonDraw=null;$('boston-options').hidden=true;$('boston-options').disabled=true;
        if(isBoston($('map-scenario').value))$('map-scenario').value='replay';
        gap=null;$('map-gap-readout').hidden=true;$('map-gap-option').hidden=true;$('map-gap-option').disabled=true;
        if($('map-scenario').value==='plaza')$('map-scenario').value='replay';
        dataset=input;mesh=network;results=null;selection=null;features=[];marks.clearLayers();
        $('map-to-check').hidden=true;$('map-detail').textContent='';$('map-cell').replaceChildren();$('map-bin').replaceChildren();
        if(input)for(let i=0;i<12;i++)$('map-bin').add(new Option(time(input.start+i*300)+' – '+time(input.start+(i+1)*300),i));
        locate();if(input)fit();
      },
      setGap(value){
        gap=value;$('map-gap-option').hidden=false;$('map-gap-option').disabled=false;draw();
      },
      focusPlaza(scenario,bin){if(gap)focusWestbound(scenario,bin,gap.site,'station');},
      setBoston(packet,inspectSite,updateView){
        boston=packet;onBostonInspect=inspectSite;onBostonDraw=updateView;
        $('boston-options').hidden=false;$('boston-options').disabled=false;
      },
      focusWestbound,
      setAxes(value){axes=value??{};locate();},
      setResults(value){results=value;draw();}
    };
  }
  return {geometry,create};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FloridaCellMap;
