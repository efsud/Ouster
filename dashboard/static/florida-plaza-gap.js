'use strict';
const FloridaPlazaGap=(()=>{
  const site='OBC-AG-SA-C257227';
  const series=[['recorded','Recorded','#864c1e'],['before','Original','#617384'],['after','Revised','#066559']];
  const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'});
  const fmt=x=>Number.isFinite(x)?x.toFixed(1):'—';
  function chart(rows,metric,title,labels={}){
    const fig=document.createElement('figure'),cap=document.createElement('figcaption');cap.textContent=title;
    const ns='http://www.w3.org/2000/svg';
    function svgNode(tag,attrib,text){
      const n=document.createElementNS(ns,tag);
      for(const [k,v] of Object.entries(attrib))n.setAttribute(k,v);
      if(text!==undefined)n.textContent=text;
      return n;
    }
    const svg=svgNode('svg',{viewBox:'0 0 550 198',role:'img','aria-label':title+' by five-minute interval. Exact values in the table.'});
    fig.append(cap,svg);
    const delay=metric==='delay',top=Math.max(...rows.flatMap(r=>series.map(([s])=>r[s][metric]??0)));
    const delayTicks=[0,1,5,20,100,800].filter(t=>t<top);
    const ticks=delay?[...delayTicks,Math.max(1,Math.ceil(top))]:Array.from({length:5},(_,j)=>j*Math.max(1,Math.ceil(top/4/5))*5);
    const scale=v=>delay?Math.log1p(v):v;
    const x=j=>45+j*43, y=v=>158-140*scale(v)/scale(ticks.at(-1));
    for(const tick of ticks){
      const h=y(tick);
      svg.append(svgNode('line',{x1:40,x2:531,y1:h,y2:h,stroke:'#d1dad6'}),svgNode('text',{x:34,y:h+4,'text-anchor':'end'},tick));
    }
    for(const j of [0,3,6,9,11])svg.append(svgNode('text',{x:x(j),y:182,'text-anchor':'middle'},time(rows[j].start)));
    for(const [key,label,color] of series){
      let prev=null;
      rows.forEach((row,j)=>{
        const value=row[key][metric];
        if(!Number.isFinite(value)){prev=null;return;}
        const cx=x(j),cy=y(value);
        if(prev)svg.append(svgNode('line',{x1:prev[0],y1:prev[1],x2:cx,y2:cy,stroke:color,'stroke-width':1.6,
          'stroke-dasharray':key==='before'?'5 4':'none'}));
        const marker=key==='before'?svgNode('rect',{x:cx-4,y:cy-4,width:8,height:8,fill:'white',stroke:color,'stroke-width':2}):
          key==='after'?svgNode('polygon',{points:[[cx,cy-3],[cx+3.8,cy+3],[cx-3.8,cy+3]].map(p=>p.join(',')).join(' '),fill:color}):
          svgNode('circle',{cx,cy,r:3.6,fill:color});
        marker.append(svgNode('title',{},time(row.start)+' · '+(labels[key]||label)+' '+fmt(value)));svg.append(marker);
        prev=[cx,cy];
      });
    }
    return fig;
  }
  function create(map){
    const $=id=>document.getElementById(id);
    let packet;
    function select(scenario,j){
      map.focusPlaza(scenario,j);sync();$('ctm-map').scrollIntoView({block:'start'});
    }
    function sync(){
      if(!packet)return;
      $('plaza-toggle').textContent=$('map-scenario').value==='plaza'?'Map original replay':'Map revised replay';
      const j=Number($('map-bin').value);
      $('plaza-intervals').querySelectorAll('tbody tr').forEach((tr,i)=>tr.classList.toggle('gap-selected',j===i));

    }
    for(const id of ['map-scenario','map-bin','map-direction'])$(id).addEventListener('change',sync);
    $('plaza-toggle').onclick=()=>select($('map-scenario').value==='plaza'?'replay':'plaza',Number($('map-bin').value));
    function table(){
      const t=document.createElement('table'),head=t.createTHead(),header=head.insertRow();
      for(const label of ['Start · ET','Entries · recorded','Original','Revised','Delay · recorded (s/veh)','Original','Revised','P2 complete (s)','P2 partial (s)']){
        const h=document.createElement('th');h.scope='col';h.textContent=label;header.append(h);
      }
      const body=t.createTBody();
      packet.rows.forEach((r,i)=>{
        const row=body.insertRow(),b=document.createElement('button');b.type='button';b.textContent=time(r.start);
        b.title='Map this five-minute interval at Plaza westbound';
        b.onclick=()=>select($('map-scenario').value==='replay'?'replay':'plaza',i);row.insertCell().append(b);
        for(const metric of ['count','delay'])for(const [k] of series)row.insertCell().textContent=k==='recorded'&&metric==='count'?r[k].count:fmt(r[k][metric]);
        const p=packet.evidence[2][i];row.insertCell().textContent=p.strict;row.insertCell().textContent=p.partial;
      });
      $('plaza-intervals').replaceChildren(t);
    }
    return {
      reset(){packet=null;$('plaza-study').hidden=true;$('plaza-content').hidden=true;$('plaza-toggle').disabled=true;},
      async load(period,mesh,current){
        $('plaza-study').hidden=false;$('plaza-status').textContent='Loading the December replay comparison…';
        try{
          const res=await fetch('/florida-simulation-plaza-gap.local.json',{cache:'no-store'});
          if(!res.ok)throw Error('Plaza comparison unavailable. Rebuild the local study with scripts/build_plaza_gap_study.py.');
          const p=await res.json();if(!current())return;
          if(p.schema!==1||p.site!==site||p.start!==period.start||p.sourceHash!==period.sourceHash||p.cells!==mesh.cells.length||
            p.rows.length!==12||p.density.length!==12||p.density.some(row=>row.length!==p.cells||!row.every(Number.isFinite)))
            throw Error('The Plaza comparison does not match this recording or CTM network.');
          packet=p;map.setGap(p);
          $('plaza-status').textContent='Original replay holds unknown movements closed. Revised replay uses fresh, individually reported Plaza phases during the incomplete snapshot. Both runs use the November 24 calibration.';
          const c=p.scores.count.paired,d=p.scores.delay.paired;
          $('plaza-scores').textContent='Mean absolute count error over '+c.bins+' paired bins: '+fmt(c.before)+' → '+fmt(c.after)+' vehicles. Delay error over '+d.bins+' common bins: '+fmt(d.before)+' → '+fmt(d.after)+' s/vehicle. A dash means less than one modeled vehicle completed the gates.';
          $('plaza-method').textContent=p.incompletePolls+' of '+p.inHourPolls+' in-hour polls lacked a complete snapshot. The revised run uses only fresh per-phase updates supported by consecutive polls from the same session. It leaves unsupported seconds closed. Phase 2 through/right and phase 5 left are assumed assignments. The recorded trajectories are the observed-only benchmark. Counts use the entry interval and delay uses the completion interval. Original signal-coverage exclusions still apply to the official validation scores.';
          $('plaza-charts').replaceChildren(chart(p.rows,'count','Approach entries · vehicles / 5 min'),chart(p.rows,'delay','Mean delay · s/vehicle · log(1 + delay) scale'));
          table();$('plaza-content').hidden=false;$('plaza-toggle').disabled=false;
          if(new URLSearchParams(location.search).get('gap')==='plaza'){
            const value=new URLSearchParams(location.search).get('bin');
            const bin=value!==null && /^(?:[1-9]|1[0-2])$/.test(value)?Number(value)-1:11;
            map.focusPlaza('plaza',bin);
          }
          sync();
        }catch(e){if(current())$('plaza-status').textContent=e.message;}
      }
    };
  }
  return {create,chart};
})();
