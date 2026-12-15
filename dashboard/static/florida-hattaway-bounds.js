/* Conditional consistency, never a full-length score or track completion. */
'use strict';
const HattawayBounds=(()=>{
  const {time,num,table}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const samples=['last40','last20','downstream'];
  const labels=['At least 40 m','At least 20 m','All downstream'];
  const zone='America/New_York',tol=1e-8;
  const stamp=new Intl.DateTimeFormat('en-CA',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric'});
  function check(ok){if(!ok)throw Error('Inconsistent Hattaway travel times');}
  function near(a,b){check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7);}
  function adapt(packet,local){
    check(packet.version===1);
    const result=new Map();
    for(const day of ['nov','dec']){
      const period=local.periods[day],h=period.h,study=packet.periods[day];
      check(study.start===period.start&&study.rows.length===12&&study.speed===17.8816&&study.scored===false);
      const speed=study.speed,free=60/speed;
      const obs=period.rows.filter(r=>r.i===1&&r.direction==='westbound');
      check(obs.length===12);
      for(const [j,r] of study.rows.entries()){
        const full=h.shorter[70].rows[j],a=full.ref;
        check(r.bin===j+1&&r.bin===full.bin&&r.start===study.start+300*j&&r.start===obs[j].start);
        check(r.complete===a.n&&2*a.n<a.stop&&r.measured===a.delay);
        check(r.model===obs[j].phase.delay&&r.model===full.phase.delay&&Number.isFinite(r.model));
        check(r.reasons.includes('weak two-gate visibility')&&JSON.stringify(r.reasons)===JSON.stringify(full.reasons.delay));
        const elapsed=a.seconds+a.n*free,partial=[];
        for(const g of [50,30]){
          const x=h.shorter[g].rows[j].ref,pair=h.groups.gates[g].bins[j];
          const prefix=g===50?r.prefix40:r.prefix20;
          check(pair.downstream===a.stop&&a.stop===x.stop&&prefix.added===x.n-a.n&&prefix.length===70-g);
          const v=pair.added.seconds+prefix.added*(g-10)/speed;
          partial.push(v);
          near(prefix.seen,(a.seconds-pair.long.seconds)/a.n+(70-g)/speed);
          if(prefix.added)near(prefix.required,(x.n*(r.model+free)-elapsed-v)/prefix.added);
          else check(prefix.required===null);
        }
        const n40=h.shorter[50].rows[j].ref.n,n20=h.shorter[30].rows[j].ref.n;
        near(r.last40.elapsedFloor,elapsed+partial[0]);
        near(r.overlapFloor,(elapsed+Math.max(...partial))/n20-free);
        check(r.overlapFloor<=r.movementFloor+tol&&r.movementFloor<=r.last20.floor+tol);
        check(r.last20.elapsedFloor<=elapsed+partial[0]+partial[1]+tol);
        near(r.downstream.elapsedFloor,r.last20.elapsedFloor);
        const missing=20*(n40-a.n)+40*(n20-n40);
        for(const [i,k] of samples.entries()){
          const s=r[k];
          check(s.n===[n40,n20,a.stop][i]&&s.missingMetres===[20*(n40-a.n),missing,missing+60*(a.stop-n20)][i]);
          near(s.floor,s.elapsedFloor/s.n-free);
          near(s.margin,r.model-s.floor);near(s.budget,s.n*s.margin);
          near(s.referenceFloor,s.floor+s.missingMetres/(speed*s.n));
          check(s.below===(r.model<s.floor-tol)&&s.referenceBelow===(r.model<s.referenceFloor-tol));
          if(s.budget>tol&&s.missingMetres)near(s.minimumSpeed,s.missingMetres/s.budget);
          else check(s.minimumSpeed===null);
        }
      }
      result.set(period,study);
    }
    return result;
  }

  function scale(r,k,field){
    if(k==='last40')return null;
    const free=60/17.8816;
    return (r[field]+free)*r.last20.n/r[k].n-free;
  }
  function message(r){
    const s=r.downstream;
    const explanation=s.below?'The CTM allows '+num(-s.budget)+' fewer vehicle-seconds than the measured pieces already require.':
      'The CTM leaves at most '+num(s.budget)+' vehicle-seconds for '+s.missingMetres+' missing metres across the sample. This comparison alone cannot confirm agreement.';
    const simple=scale(r,'downstream','overlapFloor');
    const warning=s.below&&r.model>=simple-tol?' The result depends on separating the existing movement labels. Pooling all movement labels removes the conflict and gives a lower bound of '+num(simple,3)+' s/vehicle.':'';
    return '<p><b>'+time(r.start)+' · All '+s.n+' downstream detections</b> · '+r.complete+' cover the full 60 m. '+
      'The CTM gives '+num(r.model,3)+' s/vehicle. The lower bound is '+num(s.floor,3)+' s/vehicle. '+explanation+warning+'</p>';
  }
  function render(study,bin,expanded=false){
    const rows=study.rows,chosen=bin?rows[bin-1]:null;
    const conflicts=k=>rows.filter(r=>r[k].below).length;
    const css=(n,k)=>n===bin?'current':k?'boundConflict':'';
    const item=s=>'<td class="'+(s.below?'boundBelow':'')+'">'+num(s.floor,3)+(s.below?' <b>↑</b>':'')+'</td>';
    const cells=rows.map(r=>'<tr class="'+css(r.bin,r.downstream.below)+'"><td><button data-bound-bin="'+r.bin+
      '" aria-pressed="'+(bin===r.bin)+'">'+time(r.start)+'</button></td><td>'+num(r.model,3)+'</td>'+
      samples.map(k=>item(r[k])).join('')+'<td>'+r.complete+' / '+r.downstream.n+'</td></tr>');
    const base=rows.reduce((v,r)=>v+r.complete,0),n=rows.reduce((v,r)=>v+r.downstream.n,0);
    const scores=samples.map((k,i)=>'<div><span>'+labels[i]+'</span><strong>'+conflicts(k)+' of 12</strong></div>').join('');
    const summary=chosen?message(chosen):'<p>'+base+' of '+n+' downstream detections have a full 60 m path. Choose a time to see what would have to be true for that five-minute sample.</p>';
    const prefix=chosen?.prefix40;
    const upstream=prefix?.added?'<p>Of the '+chosen.last40.n+' tracks visible for at least 40 m, '+prefix.added+
      ' lack the first 20 m. To match the CTM, that group would have to average <b>'+num(prefix.required)+
      ' s</b> on those missing metres. '+(prefix.required<0?'Negative travel time is impossible. ':'')+
      'The complete tracks averaged '+num(prefix.seen)+' s on that stretch.</p>':'';
    return '<div class="row"><h2>Could missing travel time explain the difference?</h2>'+
      '<button data-bound-csv>Export time checks · CSV</button></div>'+
      '<p><b>Hattaway westbound · '+new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric'}).format(study.start*1000)+
      ' · The 60 m comparison stays unscored.</b> This check always uses 60 m, whichever gate you select above. Suppose every detection in a sample traveled that far. How often does the CTM predict less delay than the measured stretches require, even allowing zero time for missing travel?</p>'+
      '<div class="boundCounts">'+scores+'</div>'+
      '<p class="muted">Each number counts five-minute intervals across the hour. The samples overlap. The last includes even detections without a measured 20 m stretch.</p>'+
      '<div class="boundSummary" aria-live="polite">'+summary+upstream+'</div>'+
      '<div class="row"><h3>CTM and lower bounds · seconds per vehicle</h3><button data-bound-bin="0">Full hour</button></div>'+
      '<p class="muted">↑ means the lower bound exceeds the CTM prediction. An unmarked value leaves the question open. Select a time to update the map.</p>'+
      '<div class="scroll">'+table(['Start · NY','Timed CTM',...labels,'Full / downstream'],cells)+'</div>'+
      '<details'+(expanded?' open':'')+'><summary>What this check can establish</summary>'+
      '<p>First restore travel time by adding the free-flow time on each measured length. Combine complete paths with the longest known parts of incomplete paths. The shorter observations overlap, so we bound their total separately by movement and delay above ten seconds. Divide by the sample size and subtract the 60 m free-flow time of 3.355 seconds.</p>'+
      '<p>Drivers may join partway along the approach. A detector may lose or change a track ID. The sampled vehicles may have a different movement mix from the CTM. A conflict can reflect any of these differences. No missing crossing or delay was filled in. The original 50% visibility check still applies.</p>'+
      '<p>The download includes all three samples on both dates, plus a separate calculation assuming that missing sections take at least the 40 mph reference travel time. A reference assumption cannot prove a physical contradiction.</p></details>';
  }

  function csv(result){
    const rows=[['date_ny','start_ny','zone','start_utc','bin','site','direction','sample','n','full_n','downstream_n',
      'ctm_full_delay_s_per_vehicle','delay_floor_s_per_vehicle','ctm_minus_floor_s_per_vehicle','below_floor',
      'minimum_elapsed_veh_s','remaining_budget_veh_s','missing_metres','ref_speed_m_s','reference_floor_s_per_vehicle',
      'below_reference_floor','prefix_m','added_n','required_mean_prefix_s','complete_mean_prefix_s',
      'pooled_floor_s_per_vehicle','movement_floor_s_per_vehicle','original_scored','exclusion']];
    for(const study of result.values())for(const r of study.rows){
      const t=new Date(r.start*1000),f=Object.fromEntries(stamp.formatToParts(t).map(x=>[x.type,x.value]));
      for(const [i,k] of samples.entries()){
        const s=r[k],prefix=[r.prefix40,r.prefix20,null][i];
        rows.push([[f.year,f.month,f.day].join('-'),time(r.start),zone,t.toISOString(),r.bin,'Hattaway Dr','westbound',
          labels[i],s.n,r.complete,r.downstream.n,r.model,s.floor,s.margin,s.below,s.elapsedFloor,s.budget,
          s.missingMetres,study.speed,s.referenceFloor,s.referenceBelow,prefix?.length,prefix?.added,
          prefix?.required,prefix?.seen,scale(r,k,'overlapFloor'),scale(r,k,'movementFloor'),
          study.scored,r.reasons.join(' | ')]);
      }
    }
    const quote=x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"';
    return rows.map(r=>r.map(quote).join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv};
})();
if(typeof module!=='undefined')module.exports=HattawayBounds;
