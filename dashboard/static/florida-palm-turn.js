/* Optional November map of the westbound link from Palm Springs to Plaza.
 * The streets come from the local OpenStreetMap inventory. Neither access
 * location is a measured trajectory or a new traffic input. */
'use strict';
const PalmTurn=(()=>{
  const {num,time}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const views={link:'Both sites',turn:'Palm right turn',exit:'Plaza exit'};
  const colors={turn:'#ac511f',exit:'#047463',reference:'#415d65'};
  const sum=xs=>xs.reduce((s,x)=>s+x,0);
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  function check(ok){if(!ok)throw Error('Inconsistent Palm turn study');}
  function close(x,y){check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-7);}
  function adapt(raw,west,arrivals,coverage,mesh){
    const {geometry:g,flows:f}=raw,palm=west.geometry[5],plaza=west.geometry[4];
    check(raw.version===1&&raw.start===arrivals.start&&raw.start===coverage.start);
    check(raw.start===west.periods.nov.start&&palm.name==='Palm Springs Dr'&&plaza.name==='Plaza Entrance');
    check(same(g.origin,[palm.origin.lat,palm.origin.lng])&&g.radius===35);
    check(g.nw.way===863914649&&g.exit.way===549670326&&g.ws.way===863914653);
    check(g.nw.classified===null&&g.ws.classified==='WS');
    check(g.nw.station>70&&g.nw.station<palm.station-plaza.station&&g.exit.station>10&&g.exit.station<70);
    const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>28.66&&p[0]<28.67&&p[1]>-81.38&&p[1]<-81.37;
    for(const path of [g.nw,g.ws,g.exit])check(path.line.length>=2&&path.line.every(point));
    for(const path of [g.nw,g.ws]){
      check(point(path.near)&&Math.abs(path.distance-path.wgs84)<.2);
      close(path.distance,Math.hypot(111000*(path.near[0]-g.origin[0]),97600*(path.near[1]-g.origin[1])));
      check((path.distance>g.radius)===(path===g.nw));
    }
    const stems=mesh.edges.filter(e=>e.to===125);
    check(stems.length===9&&mesh.cells[125].approach==='4E');
    for(const [key,id,phase] of [['5N',177,8],['5S',181,4],['5E',167,2]]){
      const chosen=stems.filter(e=>e.from===id);
      check(chosen.length===3&&mesh.cells[id].approach===key);
      check(chosen.every(e=>e.phase===phase&&palm.approaches[key[1]].destinations[e.m]==='W'));
      close(sum(chosen.map(e=>e.weight)),1);
    }
    for(const arm of ['N','S','W']){
      const a=palm.approaches[arm];
      check(f.totals[arm]===sum(a.turnCounts));
      check(same(a.turnCounts,Array.from(a.destinations,d=>f.movements[arm+d])));
    }
    check(f.overlappingBlocks===0&&f.bins.length===12);
    f.bins.forEach((b,j)=>{
      const u=arrivals.upstream.bins[j],ex=coverage.stats[j+1].example;
      check([b.north,b.south,b.through].every(v=>Number.isFinite(v)&&v>=0));
      close(b.north+b.south,u.fromSide);close(b.through,u.fromPalm);
      const v=b.example;
      check(!!v===!!ex);
      if(v){
        check(v.start===ex.allowedStart&&v.end===ex.allowedEnd&&v.observed===ex.observed);
        close(v.supply,ex.ceiling);
        for(const k of [4,8]){
          const n=v['red'+k],m=v['green'+k];
          check([n,m].every(x=>Number.isInteger(x)&&x>=0)&&n+m<=v.end-v.start);
        }
      }
    });
    return raw;
  }
  function circle(g){
    return Array.from({length:97},(_,i)=>{
      const a=i*Math.PI/48;
      return [g.origin[0]+g.radius*Math.sin(a)/111000,g.origin[1]+g.radius*Math.cos(a)/97600];
    });
  }
  function extent(st,view,plaza,gate){
    const g=st.geometry;
    if(view==='turn')return [...circle(g),...g.nw.line];
    if(view==='exit')return [...gate,...g.exit.line];
    return [plaza,...g.exit.line,...g.nw.line,...circle(g)];
  }
  function draw(st,view,plaza,gate,map,group){
    const g=st.geometry,{x:width,y:height}=map.getSize(),compact=width<600;
    const line=(points,color,weight,cls,dash)=>L.polyline(points,{color,weight,interactive:false,
      opacity:.98,className:cls,dashArray:dash||null}).addTo(group);
    const dot=(p,color,r=4)=>L.circleMarker(p,{color:'white',weight:1.5,fillColor:color,radius:r,fillOpacity:1,interactive:false}).addTo(group);
    function route(points,color,cls){
      line(points,'white',8,cls+'Outline');
      line(points,color,4,cls);
      const a=map.latLngToLayerPoint(points.at(-2)),b=map.latLngToLayerPoint(points.at(-1));
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      const tips=[-.56,.56].map(d=>map.layerPointToLatLng(L.point(b.x-10*Math.cos(angle+d),b.y-10*Math.sin(angle+d))));
      line([tips[0],points.at(-1),tips[1]],color,3,cls+'Arrow');
    }
    function label(p,title,detail,color,side,top){
      const size=Math.min(compact?108:160,Math.floor((width-58)/2));
      const border=top?48:6;
      const x=side==='left'?Math.max(size/2+border,width*.22):Math.min(width-size/2-6,width*.78);
      const pos=map.containerPointToLatLng(L.point(x,top?35:height-43));
      line([p,pos],color,1.2,'turnLeader');dot(p,color);
      const icon=L.divIcon({className:'palmPin',iconSize:[size,47],
        html:'<b style="color:'+color+'">'+title+'</b><span>'+detail+'</span>'});
      L.marker(pos,{icon,keyboard:false,interactive:false}).addTo(group);
    }
    const {exit,turn,reference}=colors;
    if(view!=='exit'){
      line(circle(g),reference,2,'turnRadius','5 4');
      route(g.nw.line,turn,'palmConnector');
      if(view==='turn'){
        const end=g.origin.map((v,i)=>v+(g.nw.near[i]-v)*g.radius/g.nw.distance);
        line([g.origin,end],reference,1.5,'turnMeasure','3 3');
        line([end,g.nw.near],turn,3,'turnMargin');dot(end,reference,3);
        label(g.nw.near,'Closest point',num(g.nw.distance,1)+' m away',turn,'left',true);
        label(g.origin,compact?'Palm origin':'Palm Springs origin','35 m check',reference,'right',false);
      }else{
        label(g.nw.line.at(-1),'Right turn in','~'+num(g.nw.station,0)+' m upstream',turn,'right',true);
        label(g.origin,compact?'Palm Springs':'Palm Springs Dr','Sensor origin',reference,'right',false);
      }
    }
    if(view!=='turn'){
      route(g.exit.line,exit,'plazaExit');
      label(g.exit.line[0],'Exit only','~'+num(g.exit.station,0)+' m upstream',exit,'left',true);
      if(view==='link')label(plaza,compact?'Plaza':'Plaza Entrance','Sensor origin',reference,'left',false);
      else{
        for(const [i,p] of gate.entries()){
          line([[p[0]-.00005,p[1]],[p[0]+.00005,p[1]]],reference,2,'turnGate');
          label(p,i?'Entry gate':'End gate',i?'70 m':'10 m',reference,i?'right':'left',false);
        }
      }
    }
  }
  function render(st,view,bin){
    const g=st.geometry,f=st.flows,blocks=bin?[f.bins[bin-1]]:f.bins;
    const total=k=>num(sum(blocks.map(b=>b[k])),k==='north'?3:2);
    const example=bin&&blocks[0].example;
    const bothRed=example&&[4,8].every(k=>example['red'+k]===example.end-example.start);
    const geo='The dashed circle marks the 35 m test for classifying a movement. The mapped right turn stays at least <b>'+
      num(g.nw.distance,1)+' m</b> from the Palm Springs sensor origin. A vehicle following that centerline would miss the test. Actual paths and map alignment are uncertain.';
    const text=view==='turn'?geo+' The November hour supplied just '+f.movements.NW+' classified westbound right turn among '+f.totals.N+' movements approaching from the north. The model already represents that turn under assumed phase 8.':
      view==='exit'?'The mapped one-way exit leaves westbound SR-436 <b>inside the 60 m measurement section</b>. A vehicle taking it could cross the 70 m gate and miss the 10 m gate. Its actual volume is unknown. The CTM has no exit at this exact location.':
      'Traffic moves west, from right to left. The orange turn joins the road before Plaza’s 70 m gate. The green exit lies between its gates. '+geo;
    return '<div class="cellChoices">'+Object.entries(views).map(([id,t])=>'<button data-palm-view="'+id+'" aria-pressed="'+(id===view)+'">'+t+'</button>').join('')+
      '<button data-palm-csv>Export turn checks · CSV</button></div><p>'+text+'</p>'+
      '<p><b>Simulated flow toward Plaza · '+(bin?time(st.start+(bin-1)*300)+'–'+time(st.start+bin*300):'full hour')+
      '</b> &nbsp; Through '+total('through')+' &nbsp; · &nbsp; From north '+total('north')+' &nbsp; · &nbsp; From south '+total('south')+' vehicle equivalents.</p>'+
      (bothRed&&example.observed>example.supply?'<p>The timing check at '+time(st.start+example.start)+'–'+time(st.start+example.end)+
        ' compares '+example.observed+' recorded completions with a simulated supply ceiling of '+num(example.supply)+
        '. Palm phases 8 and 4 reported red throughout the comparison window. Adding turns here would require independent evidence.</p>':'');
  }
  function csv(st){
    const {geometry:g,flows:f}=st;
    const data=[['date_ny','zone','bin','start_ny','end_ny','ctm_through','ctm_from_north','ctm_from_south',
      'north_phase_assumed','south_phase_assumed','hour_north_classified','hour_north_to_west_classified','hour_south_to_west_classified',
      'classifier_radius_m','mapped_turn_min_m','local_wgs84_min_m','turn_upstream_m','exit_upstream_m',
      'example_allowed_start_ny','example_allowed_end_ny','example_recorded_completions','example_ctm_supply_ceiling',
      'example_phase8_red_s','example_phase4_red_s','example_phase8_green_s','example_phase4_green_s',
      'turn_way','exit_way','map_source','license']];
    f.bins.forEach((b,j)=>{
      const w=b.example;
      const stamp=t=>t==null?'':time(st.start+t);
      data.push(['2026-11-24','America/New_York',j+1,stamp(j*300),stamp((j+1)*300),b.through,b.north,b.south,8,4,
        f.totals.N,f.movements.NW,f.movements.SW,g.radius,g.nw.distance,g.nw.wgs84,g.nw.station,g.exit.station,
        stamp(w?.start),stamp(w?.end),w?.observed,w?.supply,w?.red8,w?.red4,w?.green8,w?.green4,
        g.nw.way,g.exit.way,g.attribution,g.license]);
    });
    return data.map(r=>r.map(x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,draw,extent,csv,views,circle};
})();
if(typeof module!=='undefined')module.exports=PalmTurn;
