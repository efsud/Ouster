/* Expose the timed CTM's movement assumptions and signal coverage.
 * Display only. This module cannot change a replay, mask, or timing plan. */
'use strict';
const FloridaMovements=(()=>{
  const directions={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const arms=Object.keys(directions),moves=['Through','Left','Right'];
  const phases=['G','Y','R','missing','addedG','addedY','addedR'];
  const pairs=[[2,4],[2,6],[3,8]];
  const days=['nov','dec'];
  const fmt=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const sum=a=>a.reduce((n,x)=>n+x,0);
  const fields=(rows,keys)=>Object.fromEntries(keys.map(k=>[k,sum(rows.map(x=>x[k]))]));
  const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const count=x=>Number.isSafeInteger(x)&&x>=0;
  const check=x=>{if(!x)throw Error('Incompatible movement or phase evidence');};
  const known=p=>p.G+p.Y+p.R, recovered=p=>p.addedG+p.addedY+p.addedR;
  function adapt(packet,base){
    check(packet.version===1&&packet.sites.length===7&&base.geometry.length===7);
    for(const [i,s] of packet.sites.entries()){
      const g=base.geometry[i];
      check(s.name===g.name);
      for(const arm of arms){
        const a=s.arms[arm],v=g.approaches[arm];
        check(a.nov.length===3&&a.dec.length===3&&a.phases.length===3);
        check([...a.nov,...a.dec].every(count)&&a.nov.every((v1,j)=>v1===v.turnCounts[j]));
        check(a.phases.every((x,j)=>x===v.phases[j]&&count(x)&&x>=1&&x<=8)&&a.assumed===v.assumed);
        check(a.active===(sum(a.nov)>0));
        if(a.active){
          check(a.groups.length===3&&a.groups.every((x,k)=>{
            const lane=['shared','left','right'][k];
            return x===(v.groups[lane]?lane:'shared');
          }));
        }else check(a.groups===null);
      }
    }
    for(const d of days){
      const p=packet.periods[d],ref=base.periods[d];
      check(p.start===ref.start&&p.bins.length===7);
      for(const [i,series] of p.bins.entries()){
        check(series.length===12);
        let added=0;
        for(const [j,b] of series.entries()){
          check(b.phases.length===8&&b.joint.length===pairs.length);
          for(const ph of b.phases){
            check(phases.every(k=>count(ph[k]))&&known(ph)+recovered(ph)+ph.missing===300);
            added+=recovered(ph);
          }
          for(const [k,c] of b.joint.entries()){
            check(c.a===pairs[k][0]&&c.b===pairs[k][1]&&[c.known,c.different,c.bothGreen].every(count));
            const x=b.phases[c.a-1],y=b.phases[c.b-1];
            check(c.known<=Math.min(known(x),known(y))&&c.known>=known(x)+known(y)-300);
            check(c.bothGreen<=Math.min(x.G,y.G)&&c.different+c.bothGreen<=c.known);
          }
          for(const arm of ['W','E']){
            const matches=ref.rows.filter(r=>r.i===i&&r.direction===directions[arm].toLowerCase()&&r.bin===j+1);
            const phase=packet.sites[i].arms[arm].phases[0];
            check(matches.length===1&&matches[0].start===p.start+j*300&&matches[0].known===known(b.phases[phase-1]));
          }
        }
        check(added===ref.recovered[i]);
      }
    }
    return packet;
  }
  function slice(packet,d,i,bin){
    const p=packet.periods[d],all=p.bins[i];
    check(Number.isInteger(bin)&&bin>=0&&bin<=12);
    const rows=bin?[all[bin-1]]:all;
    const start=p.start+(bin?300*(bin-1):0),seconds=rows.length*300;
    const site=packet.sites[i],used=new Set(),turns=[];
    for(const arm of arms){
      const a=site.arms[arm],total=sum(a.nov);
      for(const [j,movement] of moves.entries()){
        const n=a.nov[j],phase=a.active?a.phases[j]:null;
        if(n)used.add(phase);
        turns.push({arm,movement,n,share:total?n/total:null,classified:a[d][j],phase,
          group:a.groups?.[j]??null,assumed:a.assumed,active:a.active});
      }
    }
    const signals=Array.from({length:8},(_,j)=>{
      const ph=fields(rows.map(r=>r.phases[j]),phases);
      return {...ph,phase:j+1,inUse:used.has(j+1),known:known(ph),added:recovered(ph)};
    });
    const joint=pairs.map(([a,b],j)=>({a,b,...fields(rows.map(r=>r.joint[j]),['known','different','bothGreen'])}));
    return {site,turns,start,seconds,signals,joint};
  }
  function movementTable(view,dir){
    const header='<thead><tr><th>Approach</th>'+moves.map(m=>'<th>'+m+'</th>').join('')+'</tr></thead>';
    const rows=arms.map(arm=>{
      const a=view.site.arms[arm];
      const cells=view.turns.filter(x=>x.arm===arm);
      const current=directions[arm].toLowerCase()===dir;
      const title='<th scope="row">'+directions[arm]+'<small>'+(a.active?(a.assumed?'Assumed mapping':'Through phase mapped'):'No supported input')+'</small></th>';
      if(!a.active)return '<tr>'+title+'<td colspan="3" class="moveOff">Omitted · no November classifications</td></tr>';
      const parts=cells.map(x=>{
        const label=x.n===0?'Zero share':(100*x.share).toFixed(x.share<.01?2:1)+'%';
        const sample=x.classified+' classified';
        const group=x.group==='shared'?'shared lane':x.group+' pocket';
        return '<td data-move="'+x.movement+'" class="'+(!x.n?'moveOff':'')+'"><b>'+label+'</b> · '+sample+
          '<small>'+(x.n?'P'+x.phase+' · '+group:x.classified?'Review · outside split':'No modeled flow')+'</small></td>';
      });
      return '<tr'+(current?' class="current"':'')+'>'+title+parts.join('')+'</tr>';
    });
    return '<div class="scroll"><table class="movementTable" aria-label="Fixed November shares and dated full-hour movement classifications">'+
      header+'<tbody>'+rows.join('')+'</tbody></table></div>';
  }
  function signalRow(p,seconds){
    const cells=[p.G+p.addedG,p.Y+p.addedY,p.R+p.addedR,p.missing];
    const bar=cells.map((n,j)=>'<i class="clockPart'+j+'" style="width:'+(100*n/seconds)+'%"></i>').join('');
    return '<tr><th scope="row">P'+p.phase+(p.inUse?'':' <small>Unused</small>')+'</th><td><span aria-hidden="true" class="phaseBar">'+bar+'</span></td>'+
      [...cells,p.known,p.added].map((n,j)=>'<td data-label="'+['Green','Yellow','Red','Unknown','Original','Recovered'][j]+'"'+
        (j===3&&n&&p.inUse?' class="bad"':'')+'>'+n+'</td>').join('')+'</tr>';
  }
  function render(packet,d,i,bin,dir){
    const v=slice(packet,d,i,bin),day=d==='nov'?'Nov 24':'Dec 10';
    const unsupported=v.turns.filter(x=>x.classified>0&&!x.n);
    const summary=unsupported.map(x=>directions[x.arm]+' '+x.movement.toLowerCase()+' has '+x.classified+
      ' classified this hour and zero November share.').join(' ');
    const read=v.signals.filter(x=>x.inUse&&x.missing>0);
    const most=read.sort((a,b)=>b.missing-a.missing)[0];
    const intro='<h3>'+safe(v.site.name)+' · '+day+' · Full-hour movements</h3>'+
      '<p>Each percentage is the November split used on both dates. The counts are '+day+' classifications for the full hour. They are separate from the five-minute gate counts.</p>';
    const notes='<p class="muted">Right turns use the through phase. Left turns use the phase shown. A shared lane can serve more than one movement. A zero share reflects a missing November sample. The legal turn restriction is unknown. Side-street arrivals use hourly totals spread evenly in time.</p>';
    const signals='<h3>Timed CTM · '+fmt(v.start)+'–'+fmt(v.start+v.seconds)+' · America/New_York</h3>'+
      '<p>Seconds by phase. Original reports set scoring coverage. Recovered seconds are already included in the three colors. Unknown seconds remain unfilled. No trial assumptions are included.</p>'+
      (most?'<p><strong>P'+most.phase+'</strong> has the most missing time among assigned phases with positive flow shares · '+most.missing+' of '+v.seconds+' seconds.</p>':'')+
      '<div class="scroll"><table class="movementClock" aria-label="Signal state coverage in seconds"><thead><tr><th>Phase</th><th>Share of time</th>'+
      ['Green','Yellow','Red','Unknown','Original','Recovered'].map((k,j)=>'<th>'+(j<4?'<i class="phaseDot clockPart'+j+'"></i>':'')+k+'</th>').join('')+
      '</tr></thead><tbody>'+v.signals.map(p=>signalRow(p,v.seconds)).join('')+'</tbody></table></div>';
    const pairs='<h3>Do the phase IDs agree?</h3><div class="clockPairs">'+v.joint.map(x=>'<div><b>P'+x.a+' and P'+x.b+'</b><br>'+
      (x.known?x.different+' s different out of '+x.known+' s<br>Green together for '+x.bothGreen+' s':'No jointly known seconds')+'</div>').join('')+
      '</div><p class="muted">Only simultaneous original reports count here. Agreement over one window cannot establish controller wiring or justify filling missing phases.</p>';
    return intro+movementTable(v,dir)+(summary?'<p class="bad">'+summary+'</p>':'')+notes+signals+pairs;
  }
  function csv(packet,d,bin){
    const rows=[['date_ny','window_start_ny','seconds','intersection','approach','movement','active_approach','nov_classified_hour',
      'nov_fixed_share','selected_date_classified_hour','lane_group','assigned_phase','positive_share','assumed_approach',
      'original_s','recovered_s','green_s','yellow_s','red_s','unknown_s']];
    for(const i of packet.sites.keys()){
      const w=slice(packet,d,i,bin);
      for(const x of w.turns){
        const p=w.signals[x.phase-1];
        rows.push([d==='nov'?'2026-11-24':'2026-12-10',fmt(w.start),w.seconds,w.site.name,directions[x.arm],
          x.movement,x.active,x.n,x.share,x.classified,x.group,x.phase,x.n>0,x.active?x.assumed:null,
          ...(p?[p.known,p.added,p.G+p.addedG,p.Y+p.addedY,p.R+p.addedR,p.missing]:Array(6).fill(null))]);
      }
    }
    return rows.map(r=>r.map(x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,slice,render,csv};
})();
if(typeof module!=='undefined')module.exports=FloridaMovements;
