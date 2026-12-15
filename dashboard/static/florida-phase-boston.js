/* Standalone November comparison. No scenario inputs are sent to a controller. */
'use strict';
const BostonPhase=(()=>{
  const $=id=>document.getElementById(id);
  const n=(v,k=2)=>Number.isFinite(v)?v.toFixed(k):'—';
  const pair=(x,y,k=2)=>n(x,k)+' → '+n(y,k);
  const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const grid=(cols,body)=>'<table><thead><tr>'+cols.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+body.join('')+'</tbody></table>';
  const row=(xs,active=false)=>'<tr'+(active?' class="active"':'')+'>'+xs.map(x=>'<td>'+x+'</td>').join('')+'</tr>';

  function valid(d,base){
    if(d?.version!==1||d.start!==base.start||d.end!==base.end||d.rows?.length!==168||
       d.csv?.trim().split('\n').length!==505||!d.four||!d.side)return false;
    const lookup=new Map(base.rows.map(r=>[[r.i,r.direction,r.bin].join(),r]));
    for(const r of d.rows){
      const key=[r.i,r.direction,r.bin].join(),old=lookup.get(key);
      if(!old||old.site!==r.site||old.start!==r.start||old.known!==r.known||old.added!==r.added||old.phase!==r.phase)return false;
      lookup.delete(key);
    }
    return ['before','after'].every(k=>d.trace[k]['2E'].timeline.length===120&&
      d.density[k].length===12&&d.density[k].every(a=>a.length===217)&&Math.abs(d.checks[k].maxError)<1e-6);
  }

  function chart(d){
    const x=t=>55+t*820/1200,y=p=>162-p*1.31;
    let svg='<svg viewBox="0 0 940 205" role="img" aria-label="Westbound CTM link occupancy over the first twenty minutes"><g fill="#395856" font-size="12">'+
      '<rect x="55" y="24" width="'+(x(620)-55)+'" height="138" fill="#f8f1e3"/>'+
      '<text x="60" y="16">Original phase gap · 620 s</text><path d="M'+x(620)+' 20V163" stroke="#b2946b" stroke-dasharray="4 3"/>';
    for(let p=0;p<=100;p+=25)svg+='<path d="M55 '+y(p)+'H875" stroke="#d9e3df"/><text x="48" y="'+(y(p)+4)+'" text-anchor="end">'+p+'%</text>';
    for(const [k,color] of [['before','#b35025'],['after','#007a69']]){
      const values=d.trace[k]['2E'].timeline;
      const path=values.map((r,i)=>(i?'V':'M55 ')+y(r.linkPct)+'H'+x(r.hi)).join('');
      svg+='<path d="'+path+'" stroke="'+color+'" stroke-width="2.9" fill="none"/>';
    }
    for(let t=0;t<=1200;t+=300)svg+='<text x="'+x(t)+'" y="187" text-anchor="middle">'+time(d.start+t)+'</text>';
    d.trace.before['2E'].timeline.forEach((r,i)=>{
      const a=d.trace.after['2E'].timeline[i];
      svg+='<rect x="'+x(r.lo)+'" y="23" height="141" width="'+(x(r.hi)-x(r.lo))+'" fill="transparent"><title>'+
        time(d.start+r.lo)+' · '+pair(r.linkPct,a.linkPct,1)+'% storage used</title></rect>';
    });
    $('flowChart').innerHTML=svg+'</g></svg>';
  }

  function display(d,geometry,chosen,go,origins){
    $('flow').hidden=!d.four;
    if(!d.four)return;
    const a=d.trace.before['2E'].windows.at(-1),b=d.trace.after['2E'].windows.at(-1);
    $('chainFinding').textContent='The baseline permitted no discharge on the unknown signal. The additional reports supplied '+b.green+
      ' seconds of green for assumed westbound phase 2. '+b.unknown+' seconds remained unknown. Boston demand stayed fixed at 1,437 entries.';
    $('jam').textContent='Over the initial 620 seconds, simulated occupancy reached at least 99% of upstream link storage for '+a.jamSeconds+
      ' s before recovery and '+b.jamSeconds+' s after. Total discharge at Renaissance changed from '+n(a.service,1)+' to '+n(b.service,1)+
      ' modeled vehicles, including vehicles already present at the start.';
    chart(d);
    const list=d.rows.filter(r=>r.i===3&&r.direction==='westbound'&&r.bin<=4);
    $('flowRows').innerHTML=grid(['Essex WB','Observed entries','CTM entries','Observed delay · s/veh','CTM delay · s/veh',
      'CTM exits used for delay','CTM queue p95 · m','Link to Renaissance · %'],list.map(r=>{
        const u=d.trace.before['2E'].timeline.slice(30*(r.bin-1),30*r.bin);
        const v=d.trace.after['2E'].timeline.slice(30*(r.bin-1),30*r.bin);
        const mean=q=>q.reduce((s,z)=>s+z.linkPct,0)/q.length;
        return row(['<button data-j="'+r.bin+'">'+time(r.start)+'</button>',r.observed.count,pair(r.before.count,r.after.count),
          n(r.observed.delay),pair(r.before.delay,r.after.delay),pair(r.before.trips,r.after.trips),pair(r.before.queue,r.after.queue,0),
          pair(mean(u),mean(v),1)],r.bin===chosen);
      }));
    for(const el of $('flowRows').querySelectorAll('button'))el.onclick=()=>go(el.dataset.j);
    const items=[['delay','Corridor delay · s/vehicle'],['eastDelay','Eastbound delay · s/vehicle'],['westDelay','Westbound delay · s/vehicle'],
      ['east','Eastbound entries · vehicles/5 min'],['west','Westbound entries · vehicles/5 min']];
    $('factorial').innerHTML=grid(['MAE','Intervals','Original inputs','Boston only','Reports only','Boston + reports'],items.map(([k,label])=>{
      const r=d.four[k];return row([label,r.n,n(r.original),n(r.boston),n(r.phase),n(r.combined)]);
    }));
    const headings=['Intersection','Approach','Modeled completions','Delay · s/vehicle','Queue p95 · m'];
    for(const id of ['sourceFinding','sourceLimits','sourceSystem'])$(id).hidden=!origins;
    if(origins){
      headings.push('Waiting outside at hour end');
      $('sourceFinding').textContent=FloridaOrigins.finding(origins);
      $('sourceSystem').textContent=FloridaOrigins.system(origins);
    }
    $('side').innerHTML=grid(headings,Object.entries(d.side.before).map(([key,x])=>{
      const y=d.side.after[key],name=geometry[+key[0]].name;
      const items=[name,key[1]==='N'?'From north':'From south',pair(x.trips,y.trips,1),pair(x.delay,y.delay),pair(x.queue,y.queue,1)];
      if(origins)items.push(FloridaOrigins.sideCell(origins.sides[key]));
      return row(items);
    }));
    for(const line of $('side').querySelectorAll('tbody tr')){
      [...line.cells].forEach((cell,i)=>{cell.dataset.label=headings[i];});
    }
  }
  return {display,valid};
})();
if(typeof module!=='undefined')module.exports=BostonPhase;
