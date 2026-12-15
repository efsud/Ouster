'use strict';
const ApproachReview=(()=>{
  const $=id=>document.getElementById(id);
  const num=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
  const total=(a,fn)=>a.reduce((s,r)=>s+fn(r),0);
  const percent=(n,count)=>count?num(100*n/count,1)+'%':'—';
  const fmt=s=>num(s.before)+' → '+num(s.after);
  const time=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const tr=cols=>'<tr>'+cols.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  const grid=(head,rows)=>'<div class="scroll"><table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+
    '</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  const selected=(rows,bin)=>rows.filter(r=>!bin||r.bin===bin);
  // Entry and delay can use different strips. A valid count does not imply
  // that the delay on the same approach can be scored, or vice versa.
  function intervalError(r,metric){
    const api=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
    const v=api.values(r,metric,'full'),delay=metric==='delay';
    const sample=delay?r.ref:r.ref.countGate;
    const support=sample.n+'/'+sample.stop+' linked';
    const signed=x=>(x>0?'+':'')+num(x,3);
    const ok=v.change!==null,apply=delay&&r.applied;
    const reason=[...new Set(v.why)].join(' · ');
    const estimate=apply&&ok?' → '+signed(v.next):'';
    const label=ok?signed(v.old)+estimate:reason==='demand input'?'Demand input':'Excluded';
    let note=support;
    if(!ok&&label!=='Demand input')note+=' · '+reason;
    if(!ok&&apply)note+=' · adjustment unscored';
    return {label,note,ok};
  }
  function errorText(r,k,onMap=false){
    const {label,note,ok}=intervalError(r,k),delay=k==='delay';
    const title=onMap?(delay?'Delay':'Entries')+' · ':'';
    const units=ok&&onMap?(delay?' s/veh':' veh'):'';
    return '<span class="intervalError" data-measure="'+k+'"><b>'+title+label+units+'</b><small>'+note+'</small></span>';
  }
  function localRow(r,bin,calibrated){
    const fields=[num(r.ref.count,0),num(r.phase.count),num(r.ref.delay),num(r.phase.delay)];
    if(calibrated)fields.push(num(r.timed.delay)+(r.applied?'':' (raw)'));
    fields.push(r.known+' s',errorText(r,'count'),errorText(r,'delay'));
    return '<tr class="'+(r.bin===bin?'current':'')+'"><td><button data-bin="'+r.bin+'">'+time(r.start)+'</button></td>'+
      fields.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  }
  function observation(r){
    const entries=r.boundary?'Demand input '+num(r.ref.count,0)+' vehicles':
      'Entries '+num(r.ref.count,0)+' recorded, '+num(r.phase.count,3)+' CTM';
    const delay='Delay (s/veh) '+num(r.ref.delay,3)+' recorded, '+num(r.phase.delay,3)+' CTM'+
      (r.applied?', '+num(r.timed.delay,3)+' adjusted':'');
    return entries+' &nbsp; · &nbsp; '+delay;
  }
  function intervalNote(r,length){
    const label=r.applied&&!r.reasons.delay.length?' · CTM → separate estimate':'';
    return '<div class="intervalReadout"><b>'+time(r.start)+' · '+length+' m<br>Signed error'+label+'</b>'+
      errorText(r,'count',true)+errorText(r,'delay',true)+'</div>';
  }
  function reach(h,g,bin=0){
    const rr=selected(h.shorter[g].rows,bin);
    const n=total(rr,r=>r.ref.n),stop=total(rr,r=>r.ref.stop);
    return {n,stop,pct:percent(n,stop),bins:rr.filter(r=>r.reasons.delay.length===0&&Number.isFinite(r.phase.delay)).length};
  }
  function adapt(report,data){
    if(report.version!==1)throw Error('Incompatible local comparison');
    for(const [day,p] of Object.entries(report.periods)){
      const base=data.periods[day];
      if(p.start!==base.start||p.rows.length!==168)throw Error('Local study dates differ');
      p.rows.forEach((r,j)=>{
        const b=base.rows[j];
        if(b.i!==r.i||b.direction!==r.direction||b.start!==r.start||r.phase.count!==b.timed.count||
           r.phase.delay!==b.timed.delay||r.timed.count!==r.phase.count)throw Error('Local model changed');
      });
      p.density={phase:base.density.timed,timed:base.density.timed};
      p.scores={full:p.scores};
    }
    return report;
  }
  function overview(p,bin,site,dir,gate){
    const stats=p.scores.full,rr=selected(p.rows.filter(r=>r.direction==='westbound'&&r.i===4),bin);
    const score=WestboundMetrics.summary(rr,'delay','full');
    const old=reach(p.h,70,bin),next=reach(p.h,gate,bin);
    const jump=(i,label,big,small)=>'<button data-jump="'+i+'" aria-pressed="'+(site===i&&dir==='westbound')+'"><b>'+label+
      '</b><strong>'+big+'</strong><span>'+small+'</span></button>';
    $('compareLocal').innerHTML=jump(4,'Plaza Entrance · WB delay error',score.n?fmt(score)+' s/veh':'No eligible pair',
      (bin?'Selected five minutes':stats.plaza.n+' pairs')+' · CTM → calibrated estimate')+
      jump(1,'Hattaway Dr · WB track coverage',old.pct+' → '+next.pct,
      '60 m → '+(gate-10)+' m segment · '+next.n+' of '+next.stop+' crossings');
  }
  // These groups share a downstream crossing definition and a distance.
  // Their local means never feed a CTM score or an individual reconstruction.
  function attachGroups(report,groups){
    for(const [day,p] of Object.entries(report.periods)){
      const h=groups[day];
      if(h?.version!==1||h.start!==p.start||h.minimum!==15)throw Error('Different Hattaway archive');
      for(const g of [30,50]){
        const a=h.gates[g],xs=p.h.shorter[g].rows;
        if(a.length!==g-10||a.bins.length!==12)throw Error('Hattaway distance changed');
        a.bins.forEach((b,i)=>{
          const v=xs[i].ref;
          if(b.bin!==i+1||b.downstream!==v.stop||b.long.n!==p.h.shorter[70].rows[i].ref.n||
             b.long.n+b.added.n!==v.n||Math.abs(b.long.seconds+b.added.seconds-v.seconds)>1e-7)
            throw Error('Hattaway sample changed');
        });
        for(const key of ['long','added']){
          const t=a.overall[key];
          if(t.n!==total(a.bins,b=>b[key].n)||Math.abs(t.seconds-total(a.bins,b=>b[key].seconds))>1e-7)
            throw Error('Hattaway totals changed');
        }
      }
    }
    for(const [day,p] of Object.entries(report.periods))p.h.groups=groups[day];
  }
  function attachMix(report,extra){
    if(extra?.version!==1)throw Error('Unknown Hattaway movement comparison');
    for(const [day,p] of Object.entries(report.periods)){
      const study=extra.periods[day];
      if(study?.start!==p.start||!p.h.groups)throw Error('Different recording for Hattaway movements');
      for(const g of [30,50]){
        const rows=study.gates[g],prior=p.h.groups.gates[g].bins;
        if(rows.length!==12)throw Error('Incomplete movement archive');
        rows.forEach((b,i)=>{
          for(const key of ['long','added']){
            const x=b[key],r=prior[i][key];
            if(x.n!==r.n||x.over10!==r.over10||x.through!==r.through||!Number.isFinite(x.seconds)||
               Math.abs(x.seconds-r.seconds)>1e-7||!Number.isFinite(x.excess)||x.excess<0||
               !Number.isInteger(x.slow)||x.slow<0||x.slow>x.over10||
               (x.through>=15?!Number.isFinite(x.throughSeconds):x.throughSeconds!==null))
              throw Error('Hattaway movement groups changed');
          }
        });
      }
    }
    for(const [day,p] of Object.entries(report.periods))p.h.mix=extra.periods[day].gates;
  }
  function waitParts(h,bin,g){
    const data=h.mix?.[g];
    if(!data)return null;
    const rows=data.filter((r,j)=>(!bin||j+1===bin)&&Math.min(r.long.n,r.added.n)>=15);
    if(!rows.length)return null;
    const w=r=>Math.min(r.long.n,r.added.n),mass=total(rows,w);
    const difference=(value,n='n')=>total(rows,b=>w(b)*(b.added[value]/b.added[n]-b.long[value]/b.long[n]))/mass;
    const excess=difference('excess');
    const through=rows.every(b=>Math.min(b.long.through,b.added.through)>=15)?
      difference('throughSeconds','through'):null;
    return {excess,capped:difference('seconds')-excess,through,
      slow:total(rows,r=>r.long.slow+r.added.slow),tail:total(rows,r=>r.long.over10+r.added.over10)};
  }
  function waitNote(h,bin,g){
    const x=waitParts(h,bin,g);
    if(!x)return '';
    const signed=v=>(v>0?'+':'')+num(v);
    const movement=x.through===null?'Too few through trips to compare.':
      'For tracks classified as through, the difference is <b>'+signed(x.through)+' s/vehicle</b> using the same time weights.';
    const slow=x.tail?x.slow+' of '+x.tail+' trips with more than 10 seconds of delay included a speed at or below 2.5 m/s. ':'';
    return '<details id="waitParts"><summary>How much of the difference comes from long waits?</summary>'+
      '<p>Additional tracks minus longer tracks, in seconds per vehicle</p>'+
      grid(['First 10 s','Beyond 10 s','Difference'],[tr([signed(x.capped),signed(x.excess),signed(x.capped+x.excess)])])+
      '<p>'+slow+movement+'</p><p class="muted">The split keeps every trip and divides its delay at 10 seconds. '+
      'Through traffic is a separate comparison. Classification depends on how much of each track is visible.</p></details>';
  }
  function groupTable(p,bin,g){
    if(!p.h.groups)return '';
    if(g===70)return '<p class="muted">Only the longer tracks cover all 60 m. Choose 30 → 10 m or 50 → 10 m to compare two groups over the same distance.</p>';
    const layer=p.h.groups.gates[g],x=bin?layer.bins[bin-1]:layer.overall;
    const diff=bin?x.added.mean-x.long.mean:layer.contrast.addedMinusLong;
    const supported=bin?layer.contrast.bins.includes(bin):Number.isFinite(diff);
    const desc=bin?'This interval':('After giving both groups the same mix of five-minute intervals ('+
      layer.contrast.bins.length+' of 12)');
    const result=supported?desc+', the additional tracks averaged <b>'+num(Math.abs(diff))+' s/vehicle '+
      (diff<0?'less':'more')+' delay</b> over the final '+layer.length+' m.':'Too few tracks to compare the groups.';
    const rows=[['Also seen at 70 m',x.long],['Additional tracks',x.added]].map(([name,v])=>
      tr([name,v.n,num(v.mean),num(v.median),percent(v.over10,v.n),percent(v.through,v.n)]));
    return '<div id="sameDistance"><div class="row"><h3>Same final '+layer.length+' m · Observed westbound delay</h3>'+
      '<button type="button" data-groups>Export groups · CSV</button></div><p>'+result+'</p>'+
      grid(['Visibility upstream','Tracks','Mean (s/veh)','Median (s/veh)','Over 10 s','Classified through'],rows)+
      '<p class="muted">The table counts each trip once. Additional tracks missed the 70 m gate. '+
      (bin?'':'The comparison above weights each interval by the smaller group size. ')+
      'Each group needs 15 trips per interval for the comparison. Delay is time above the 40 mph reference and can be negative. '+
      'Movement labels are provisional. Upstream waits remain unknown.</p>'+waitNote(p.h,bin,g)+'</div>';
  }
  function groupCsv(report){
    const lines=[['recording','start_utc','start_ny','site','direction','segment_m','seen_at_70m','tracks','total_delay_s',
      'mean_delay_s_per_veh','median_delay_s_per_veh','over_10s','classified_through','common_weight']];
    for(const [day,p] of Object.entries(report.periods))for(const g of [30,50]){
      const a=p.h.groups.gates[g];
      for(const b of a.bins){
        const start=p.start+300*(b.bin-1),date=new Date(start*1000);
        const weight=a.contrast.bins.includes(b.bin)?Math.min(b.long.n,b.added.n):0;
        for(const key of ['long','added']){
          const v=b[key];
          lines.push([day,date.toISOString(),date.toLocaleString('en-CA',{timeZone:'America/New_York',hourCycle:'h23'}),
            'Hattaway Dr','westbound',a.length,key==='long',v.n,v.seconds,v.mean,v.median,v.over10,v.through,weight]);
        }
      }
    }
    return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  function hattaway(p,bin,gate){
    const h=p.h;
    const buttons=[70,50,30].map(g=>{
      const a=reach(h,g,bin);
      return '<button data-gate="'+g+'" aria-pressed="'+(gate===g)+'"><b>'+g+' → 10 m</b><span>'+a.n+' / '+a.stop+' · '+a.pct+
         '</span><i><em style="width:'+(a.stop?100*a.n/a.stop:0)+'%"></em></i><small>'+a.bins+' of '+(bin?1:12)+' usable intervals</small></button>';
    }).join('');
    const head='<div class="row"><h2>Hattaway · Where tracks start</h2><span class="muted">Westbound · '+(bin?'Selected interval':'Full hour')+'</span></div>';
    const desc='<p>Of '+h.missing+' incomplete tracks in this hour, <b>'+h.neverBeyond70+' ('+percent(h.neverBeyond70,h.missing)+
      ')</b> had no earlier raw position beyond 70 m under the same local ID. Across all incomplete tracks, the median farthest position was '+num(h.medianMax,1)+
      ' m upstream. The recording cannot distinguish late tracking, a new ID, an obstruction or a driveway entry.</p>';
    const cols=['Segment','Matched / downstream','Measured entries','CTM entries','Entry MAE','Delay MAE','Delay pairs'];
    const rows=[70,50,30].map(g=>{
      const xs=selected(h.shorter[g].rows,bin),a=reach(h,g,bin);
      const score=k=>num(WestboundMetrics.summary(xs,k,'full').before);
      return tr([(g-10)+' m',a.n+' / '+a.stop,total(xs,r=>r.ref.count),num(total(xs,r=>r.phase.count),1),
        score('count'),score('delay'),a.bins]);
    });
    $('explainLocal').innerHTML=head+desc+'<div id="reach">'+buttons+'</div>'+
      '<p class="muted">Choose a gate above to change the charts below. Every segment ends at 10 m. Shorter segments exclude unobserved road and remain outside the corridor scores. Coverage is the share of downstream crossings observed at both gates on one continuous track.</p>'+
      grid(cols,rows)+groupTable(p,bin,gate);
  }
  const indications={green:'Green',redYellow:'Red or yellow',unknown:'Unknown'};
  function attachWaits(report,study){
    const p=report.periods.nov;
    if(study.version!==1||study.start!==p.start||study.rows.length!==12)
      throw Error('Different Plaza recording');
    const near=(a,b)=>{
      if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>1e-7)throw Error('Plaza decomposition changed');
    };
    study.rows.forEach((r,j)=>{
      const archive=p.p.byBin[j],prior=p.rows.find(x=>x.i===4&&x.bin===j+1&&x.direction==='westbound');
      if(r.bin!==j+1||r.scored!==archive.scored||r.known!==prior.known)
        throw Error('Different Plaza support');
      near(r.observed,prior.ref.delay);
      near(r.modeled,prior.phase.delay);
      near(r.signed,r.modeled-r.observed);
      near(r.signed,r.wait+r.mix+r.unmatched);
      const states=Object.keys(indications);
      near(total(states,s=>r.states[s].observedSeconds),r.observed*prior.ref.n);
      near(total(states,s=>r.states[s].signed),r.signed);
      for(const s of states){
        const t=r.states[s];
        near(t.observed,archive.refs[s]);
        near(t.modeled,archive.timed.split[s].trips);
        near(t.modelSeconds,archive.timed.split[s].delaySeconds);
      }
    });
    for(const [key,complete] of [['overall',false],['complete',true]]){
      const group=study[key],rows=study.rows.filter(r=>r.scored&&(!complete||r.known===300));
      if(group.bins.join()!==rows.map(r=>r.bin).join())throw Error('Different Plaza intervals');
      for(const k of ['signed','mix','wait','unmatched'])near(group[k],total(rows,r=>r[k])/rows.length);
      near(group.mae,total(rows,r=>Math.abs(r.signed))/rows.length);
      if(rows.every(r=>Number.isFinite(r.standardized)))
        near(group.mixMae,total(rows,r=>Math.abs(r.standardized-r.observed))/rows.length);
      else if(group.mixMae!==null)throw Error('Missing Plaza state support');
      for(const s of Object.keys(indications))for(const k of ['observed','modeled','observedSeconds','modelSeconds'])
        near(group.states[s][k],total(rows,r=>r.states[s][k]));
    }
    p.plazaWaits=study;
  }
  function waitTable(p,bin){
    const study=p.plazaWaits;
    if(!study)return '';
    const a=study.overall,c=study.complete,x=bin?study.rows[bin-1]:a;
    const rows=Object.entries(indications).map(([k,label])=>{
      const t=x.states[k],count=t.modeled>0&&t.modeled<.05?'&lt;0.05':num(t.modeled,1);
      return tr([label,t.observed,count,t.observed>=2?num(t.observedSeconds/t.observed):'—',
        t.modeled>=1?num(t.modelSeconds/t.modeled):'—']);
    });
    const places=bin?('Five minutes from '+time(p.start+300*(bin-1))+(x.scored?' · Scored':' · Excluded')):
      (a.bins.length+' scored intervals · Pooled trips');
    const explanation=bin?('The CTM minus measured delay was <b>'+num(x.signed)+' s/vehicle</b>. '+
      x.known+' of 300 seconds had known phase reports.'):
      ('Replacing only the modeled entry shares with observed shares changed five-minute MAE from <b>'+
       num(a.mae)+' to '+num(a.mixMae)+' s/vehicle</b>. Across the '+c.bins.length+
       ' intervals with complete reports, the same calculation gave '+num(c.mae)+' to '+num(c.mixMae)+'.');
    return '<div id="plazaWaits"><div class="row"><h3>Delay by signal at entry · Nov 24</h3>'+
      '<button type="button" data-waits>Export 12 intervals · CSV</button></div>'+
      '<p class="muted">'+places+' · Phase 2 is assumed at the 70 m gate. Each row shows the mean delay for that group.</p>'+
      grid(['Entry state','Measured trips','CTM trips','Measured (s/veh)','CTM (s/veh)'],rows)+
      '<p>'+explanation+'</p><details><summary>What explains the signed error?</summary>'+
      grid(['Entry shares','Wait within each state','One-sided states','CTM − measured'],
        [tr([x.mix,x.wait,x.unmatched,x.signed].map(v=>num(v,3)))])+
      '<p class="muted">Seconds per vehicle, averaged equally across selected five-minute intervals. '+
      'First change the modeled shares to measured shares, then compare waiting within each state. '+
      'A state seen on just one side contributes separately. This calculation uses observations and cannot predict a new signal plan.</p></details>'+
      '<p class="muted">Completion time determines the interval. A dash hides means below two observed trips or one CTM vehicle equivalent. '+
      'Unknown signals prevent simulated discharge and leave the actual indication unresolved.</p></div>';
  }
  function waitCsv(p){
    const lines=[['start_utc','start_ny','bin','scored','known_s','assumed_phase','entry_state','observed_trips',
      'ctm_trips','observed_mean_s','ctm_mean_s','share_term_s','within_state_term_s','one_sided_term_s','ctm_minus_observed_term_s']];
    for(const r of p.plazaWaits.rows)for(const s of Object.keys(indications)){
      const d=new Date(1000*(p.start+(r.bin-1)*300)),t=r.states[s];
      lines.push([d.toISOString(),d.toLocaleString('en-CA',{timeZone:'America/New_York',hourCycle:'h23'}),
        r.bin,r.scored,r.known,2,indications[s],t.observed,t.modeled,
        t.observed>=2?t.observedSeconds/t.observed:null,t.modeled>=1?t.modelSeconds/t.modeled:null,
        t.mix,t.wait,t.unmatched,t.signed]);
    }
    return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  // Equal weight per eligible five-minute interval. Compare physical
  // replays here, separately from the experimental delay adjustment.
  function plazaContribution(r,observed,n){
    if(!r.scored||!Number.isInteger(n)||n<1||
       ![observed,r.phase.delay,r.timed.delay].every(Number.isFinite))return null;
    const earlier=Math.abs(r.phase.delay-observed),current=Math.abs(r.timed.delay-observed);
    return {earlier,current,contribution:(current-earlier)/n};
  }
  function plazaExplanation(z,r,observed){
    const {n,change}=z.combined;
    const value=plazaContribution(r,observed,n);
    if(!value)return 'This interval is excluded from the full-hour error comparison.';
    const signed=x=>(x>0?'+':'')+num(x,3);
    return 'From the earlier Boston demand to the timed CTM, absolute delay error changed from '+
      num(value.earlier)+' to '+num(value.current)+' s/vehicle. Dividing the difference by '+n+
      ' eligible intervals gives <b>'+signed(value.contribution)+' s/vehicle</b> of the full-hour change ('+
      signed(change)+' s/vehicle). This comparison excludes the separate adjustment.';
  }
  function plaza(p,bin){
    const z=p.p,example=bin||(z.byBin[0].scored?1:4),r=z.byBin[example-1];
    const row=p.rows.find(x=>x.i===4&&x.direction==='westbound'&&x.bin===example);
    const supported=z.byBin.filter(b=>b.scored);
    function share(key){
      return percent(total(supported,b=>b[key].split.green.trips),total(supported,b=>b[key].trips));
    }
    const errors=p.rows.filter(x=>x.i===4&&x.direction==='westbound'&&!x.reasons.delay.length&&Number.isFinite(x.phase.delay));
    const delta=x=>Math.abs(x.timed.delay-x.ref.delay)-Math.abs(x.phase.delay-x.ref.delay);
    const better=errors.filter(x=>delta(x)<-1e-8),worse=errors.filter(x=>delta(x)>1e-8);
    const details='The calibration lowered error in '+better.length+' intervals, raised it in '+worse.length+
      ' and left '+(errors.length-better.length-worse.length)+' unchanged.'+
      (worse.length?' Largest increase at '+time(worse.slice().sort((a,b)=>delta(b)-delta(a))[0].start)+
        ' (+'+num(Math.max(...worse.map(delta)))+' s/vehicle).':'');
    const note='On the scored intervals this hour, the share of modeled completions that entered on the assumed through green rose from <b>'+
      share('phase')+' to '+share('timed')+'</b>. More traffic reached Plaza with little modeled waiting. Missing reports can also produce long simulated waits.';
    const stages=['phase','flat','timed'].map((k,i)=>{
      const x=r[k];
      return tr([['Earlier Boston demand','Corrected gate','Current CTM'][i],num(x.trips,1),
        num(x.delaySeconds,1),num(x.split.green.contribution),num(x.split.redYellow.contribution),
        num(x.split.unknown.contribution),num(x.delay)]);
    });
    const stamp=time(row.start)+'–'+time(row.start+300);
    $('explainLocal').innerHTML='<h2>Plaza · Why the delay changed</h2><p>Westbound delay error went from <b>'+
      num(z.combined.before)+' to '+num(z.gate.after)+'</b> with the revised Boston gate, then to <b>'+num(z.combined.after)+
      '</b> with arrival timing. The same recorded phases drive all three replays.</p><p>'+note+'</p>'+
      '<div class="row"><h3>'+stamp+' · '+(r.scored?'Scored':'Excluded')+'</h3><button data-example="'+example+'">'+
      (bin?'Show full hour':'Show this interval on the map')+'</button></div>'+
      grid(['Replay','Completions','Total delay (s)','Green','Red / yellow','Unknown','Mean (s/veh)'],stages)+
      '<p class="muted">The three signal columns add to mean delay, apart from rounding. Each is the total delay for vehicles entering the segment in that state divided by all modeled completions. Signal state on entry alone does not establish the cause of a wait.</p>'+
      '<p><b>Measured '+num(row.ref.delay)+' · CTM '+num(row.phase.delay)+' · Estimate '+num(row.timed.delay)+' s/vehicle.</b> '+
      row.known+' of 300 through-phase seconds known. '+(row.applied?'The November correction applies.':'Signal coverage is incomplete, so the estimate stays at the CTM value.')+
      ' '+r.refs.unknown+' of '+row.ref.n+' measured trips entered with unknown phase.</p>'+
      '<p id="plazaContribution">'+plazaExplanation(z,r,row.ref.delay)+'</p><p class="muted">'+details+'</p>'+waitTable(p,bin);
  }
  function method(report,p){
    const s=p.scores.full;
    $('method').textContent='All '+report.physical+' changes to local lanes, speeds or discharge failed one or more November checks. The CTM still uses its original physics. The separate Plaza estimate adds '+
      num(report.fit.shift,3)+' s/vehicle, the median observed minus simulated delay over '+report.fit.n+
      ' November pairs, only when all 300 seconds of the through phase are known. All eligible intervals remain in the score.';
    $('stages').innerHTML=grid(['Mean absolute error','Before','After','Pairs','Lost'],[['Plaza WB delay','plaza'],
      ['Corridor delay','delay'],['WB entries','west'],['EB entries','east']].map(([name,key])=>{
        const x=s[key];return tr([name,num(x.before),num(x.after),x.n,x.lost]);
      }));
    $('sensitivity').textContent='Leaving out each quarter-hour in November and refitting on the rest gave '+
      num(report.cv.before)+' → '+num(report.cv.guarded)+' s/vehicle across the held-out pairs. Applying the correction even during signal gaps gave '+
      num(report.cv.all)+'. Both recordings were previously reviewed. This experimental calibration has no effect on queues, flows or travel times in the physical simulation.';
  }
  return {plazaContribution,intervalError,localRow,intervalNote,observation,adapt,overview,hattaway,plaza,method,reach,attachGroups,groupTable,groupCsv,attachMix,waitParts,attachWaits,waitTable,waitCsv};
})();
if(typeof module!=='undefined')module.exports=ApproachReview;
