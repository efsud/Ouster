'use strict';
const FloridaBostonGap=(()=>{
  const $=id=>document.getElementById(id);
  const sites=['OBC-AG-SA-C257206','OBC-AG-SA-C257225','OBC-AG-SA-C257227'];
  const runs=['recorded','before','after'];
  const fmt=x=>Number.isFinite(x)?(Math.abs(x)<.05?0:x).toFixed(1):'—';
  const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'});
  const validMode=m=>m==='boston'||m==='boston-before';
  function table(heads){
    const grid=document.createElement('table'),header=grid.createTHead().insertRow();
    for(const name of heads){const th=document.createElement('th');th.scope='col';th.textContent=name;header.append(th);}
    return [grid,grid.createTBody()];
  }
  function create(map){
    let packet,selected;
    const currentMode=()=>validMode($('map-scenario').value)?$('map-scenario').value:'boston';
    function focus(id,bin,view='three'){
      map.focusWestbound(currentMode(),bin,id,view);
      sync();
    }
    function renderStation(id){
      const station=packet?.sites.find(s=>s.id===id);
      if(!station || selected===id)return;
      selected=id;$('boston-site').value=id;
      const countBins=station.rows.filter(r=>!r.countReasons.length).length,delayBins=station.rows.filter(r=>!r.delayReasons.length).length;
      $('boston-quality').textContent=station.boundary?
        'Boston supplies the westbound boundary demand. Modeled counts show how much demand the network admitted. They cannot independently validate arrival predictions.':
        station.id===sites[1]?'Palm Springs recorded at most three completed trips per interval. Its gate counts and delay means have limited coverage.':
        'Plaza provides the strongest downstream trajectory sample in this comparison.';
      $('boston-quality').textContent+=' Original observation and signal checks passed for '+(station.boundary?'':countBins+'/12 entry bins and ')+delayBins+'/12 delay bins.';
      const labels={before:'Plaza only',after:'Plaza + Boston'};
      $('boston-charts').replaceChildren(FloridaPlazaGap.chart(station.rows,'count','Entries · vehicles per five minutes',labels),
        FloridaPlazaGap.chart(station.rows,'delay','Delay · s/vehicle · log(1 + delay) scale',labels));
      const [grid,body]=table(['Start · ET','Recorded entries','Before','After','Recorded delay (s/veh)','Before','After','Recorded complete trips','Original comparison limits']);
      for(const [i,r] of station.rows.entries()){
        const tr=body.insertRow(),button=document.createElement('button');button.type='button';button.textContent=time(r.start);
        button.onclick=()=>{focus(id,i);$('ctm-map-canvas').scrollIntoView({block:'start'});};
        tr.insertCell().append(button);
        for(const metric of ['count','delay'])for(const k of runs)tr.insertCell().textContent=metric==='count'&&k==='recorded'?r.recorded.count??'—':fmt(r[k][metric]);
        tr.insertCell().textContent=r.recorded.n;
        const notes=tr.insertCell();notes.className='evidence';
        notes.textContent=[...new Set([...(station.boundary?['boundary demand']:[]),...r.countReasons,...r.delayReasons])].join(' · ')||'Passed reference checks';
      }
      $('boston-intervals').replaceChildren(grid);
      const totals=runs.map(k=>station.rows.reduce((v,r)=>v+(r[k].count??0),0));
      const paired=station.rows.filter(r=>runs.every(k=>Number.isFinite(r[k].delay)));
      const mae=k=>paired.reduce((v,r)=>v+Math.abs(r[k].delay-r.recorded.delay),0)/paired.length;
      $('boston-summary').textContent='Hourly entries · recorded '+fmt(totals[0])+' / before '+fmt(totals[1])+' / after '+fmt(totals[2])+
        '. Delay mean absolute error on '+paired.length+' intervals with all three values: '+fmt(mae('before'))+' → '+fmt(mae('after'))+
        ' s/vehicle. This descriptive comparison includes intervals with limited gate or signal coverage.';
    }
    function sync(){
      if(!packet)return;
      const active=validMode($('map-scenario').value),bin=Number($('map-bin').value);
      $('boston-controls').hidden=!active;$('boston-readout').hidden=!active;
      $('boston-intervals').querySelectorAll('tbody tr').forEach((r,i)=>r.classList.toggle('gap-selected',active&&i===bin));
      if(!active)return;
      const [grid,body]=table(['Westbound · '+time(packet.start+300*bin)+' ET','Entries · recorded / before / after','Delay (s/veh) · recorded / before / after']);
      for(const s of packet.sites){
        const r=s.rows[bin],tr=body.insertRow(),b=document.createElement('button');
        b.type='button';b.textContent=s.name;b.onclick=()=>focus(s.id,bin,'station');tr.insertCell().append(b);
        for(const key of ['count','delay'])tr.insertCell().textContent=runs.map(k=>fmt(r[k][key])).join(' / ');
      }
      $('boston-now').replaceChildren(grid);
    }
    $('boston-site').onchange=()=>{const id=$('boston-site').value;focus(id,Number($('map-bin').value));};
    $('boston-open').onclick=()=>{focus(selected,Number($('map-bin').value));$('ctm-map-canvas').scrollIntoView({block:'start'});};
    $('boston-csv').onclick=()=>{
      const headers=['start_unix','start_America_New_York','site','boundary_demand','recorded_entries','plaza_only_entries','plaza_boston_entries',
        'recorded_delay_s','plaza_only_delay_s','plaza_boston_delay_s','recorded_complete_trips','plaza_only_completed_mass','plaza_boston_completed_mass',
        'boston_P2_complete_s','boston_P2_partial_s','boston_P5_complete_s','boston_P5_partial_s','original_count_limits','original_delay_limits'];
      const rows=[headers],e=packet.signal.evidence;
      for(const s of packet.sites)for(const [i,r] of s.rows.entries())rows.push([r.start,time(r.start),s.name,s.boundary,
        ...runs.map(k=>r[k].count),...runs.map(k=>r[k].delay),r.recorded.n,r.before.trips,r.after.trips,
        e[2][i].strict,e[2][i].partial,e[5][i].strict,e[5][i].partial,r.countReasons.join(' | '),r.delayReasons.join(' | ')]);
      const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\n')+'\n';
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));a.download='sr436-boston-westbound-five-minute.csv';a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    return {
      reset(){
        packet=null;selected=null;
        for(const id of ['boston-study','boston-content','boston-controls','boston-readout'])$(id).hidden=true;
        $('boston-open').disabled=true;
      },
      async load(period,mesh,current){
        $('boston-study').hidden=false;$('boston-status').textContent='Loading the December 8 Boston comparison…';
        try{
          const res=await fetch('/florida-simulation-boston-gap.local.json',{cache:'no-store'});
          if(!res.ok)throw Error('Boston comparison unavailable. Build the local study with scripts/build_plaza_gap_study.py --boston.');
          const p=await res.json();if(!current())return;
          if(p.schema!==1||p.start!==period.start||p.sourceHash!==period.sourceHash||p.cells!==mesh.cells.length||p.signal.site!==sites[0]||
            p.sites.length!==3||p.sites.some((s,j)=>s.id!==sites[j]||s.rows.length!==12||s.rows.some((r,i)=>r.start!==p.start+i*300))||
            ['before','after'].some(k=>p.density[k].length!==12||p.density[k].some(row=>row.length!==p.cells||!row.every(Number.isFinite))))
            throw Error('The Boston comparison does not match the selected CTM recording.');
          packet=p;$('boston-site').replaceChildren(...p.sites.map(s=>new Option(s.name,s.id)));
          map.setBoston(p,renderStation,sync);renderStation(sites[0]);
          $('boston-status').textContent='Before uses the earlier Plaza updates. After adds supported Boston updates. Both use the same November 24 calibration, December demand and Plaza signal timing.';
          const ev=p.signal.evidence,sum=(phase,field)=>ev[phase].reduce((n,v)=>n+v[field],0);
          $('boston-method').textContent=p.signal.incompletePolls+' of '+p.signal.inHourPolls+' Boston polls lacked a complete snapshot. Individually time-stamped updates added '+sum(2,'partial')+' s of phase 2 ('+sum(2,'partialGreen')+' green) and '+sum(5,'partial')+' s of phase 5 ('+sum(5,'partialGreen')+' green). Remaining unknowns stay closed. Phase 2 is assigned to through/right and phase 5 to left turns. Controller confirmation is outstanding. Recorded figures use observed tracks only. Original scoring exclusions remain in the table.';
          $('boston-content').hidden=false;$('boston-open').disabled=false;
          const query=new URLSearchParams(location.search);
          if(query.get('gap')==='boston'){
            const bin=query.get('bin'),id=sites.includes(query.get('site'))?query.get('site'):sites[0];
            focus(id,/^(?:[1-9]|1[0-2])$/.test(bin)?Number(bin)-1:8);
          }
          sync();
        }catch(e){if(current())$('boston-status').textContent=e.message;}
      }
    };
  }
  return {create};
})();
