/* Optional read-only development comparison. The two November settings
 * are diagnostics, never substituted for the existing timed replay. */
'use strict';
const DischargeReview=(()=>{
  const {summary,values,tolerance}=typeof module!=='undefined'?
    require('./florida-westbound-metrics.js'):WestboundMetrics;
  const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=t=>stamp.format(t*1000);
  const num=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):'—';
  const sign=(x,d=3)=>!Number.isFinite(x)?'—':Math.abs(x)<tolerance?num(0,d):
    (x<0?'−':'+')+(Math.abs(x)<10**(-d)?Math.abs(x).toExponential(1):num(Math.abs(x),d));
  const fmt=(s,d=3)=>s.n?num(s.before,d)+' → '+num(s.after,d):'—';
  const table=(head,body)=>'<table><thead><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+
    '</tr></thead><tbody>'+body.join('')+'</tbody></table>';
  const row=(cells,css='')=>'<tr class="'+css+'">'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  const metricNames=['west','east','delay','plaza'];
  const wb=r=>r.direction==='westbound';
  function adapt(packet,archive,local){
    return adaptTrials(packet,archive,local,'discharge',(t,index,check)=>{
      check(packet.selected===2&&t.periods===index+1&&Number.isFinite(t.duration)&&t.duration>0);
      check(!t.scores.full.pass&&!t.scores.later.pass&&t.scores.full.west.change>tolerance);
    });
  }
  // The two studies share the recorded hour, timed control, masks and map.
  // Validate each study's actual intervention separately.
  function adaptTrials(packet,archive,local,name,verify){
    function check(ok){if(!ok)throw Error('Inconsistent November '+name+' comparison');}
    const base=archive.periods.nov,estimate=local?.periods.nov;
    check(packet.version===1&&packet.retained==='timed'&&packet.start===base.start);
    check(packet.sites.length===7&&packet.sites.every((v,i)=>v===archive.geometry[i].name));
    check(packet.trials.length===2&&packet.csv.trim().split('\r\n').length===337);
    function checkScores(scores,rows){
      const parts={west:rows.filter(wb),east:rows.filter(r=>!wb(r)),delay:rows,plaza:rows.filter(r=>r.i===4&&wb(r))};
      for(const [k,group] of Object.entries(parts)){
        const s=summary(group,k==='west'||k==='east'?'count':'delay','full');
        check(!s.lost&&!s.gained&&s.n);
        for(const field of ['n','before','after','change','lost','gained'])
          check(Math.abs(scores[k][field]-s[field])<1e-8);
      }
      const pass=scores.plaza.change< -tolerance&&['west','east','delay'].every(k=>scores[k].change<=tolerance);
      check(pass===scores.pass);
    }
    for(const [index,t] of packet.trials.entries()){
      check(t.rows.length===168);
      check(t.maxError>=0&&t.maxError<1e-6&&t.density.timed.length===12);
      check(t.density.timed.every(b=>b.length===217&&b.every(v=>Number.isFinite(v)&&v>=-1e-6&&v<=145.000001)));
      t.rows.forEach((r,i)=>{
        const b=base.rows[i];
        for(const k of ['i','direction','start','bin','known','assumed','boundary'])check(b[k]===r[k]);
        check(r.replayKnown>=r.known&&r.replayKnown<=300);
        check(JSON.stringify(r.ref)===JSON.stringify(b.ref)&&JSON.stringify(r.reasons)===JSON.stringify(b.reasons));
        check(b.timed.count===r.phase.count&&b.timed.delay===r.phase.delay);
        for(const item of [r.phase,r.timed]){
          check(Number.isFinite(item.count)&&item.count>=0&&Number.isFinite(item.trips)&&item.trips>=0);
          check(item.delay===null||Number.isFinite(item.delay));
          check([item.queueMean,item.queue95].every(x=>Number.isFinite(x)&&x>=0&&x<=60+1e-6));
        }
        if(estimate){
          const x=estimate.rows.find(z=>z.i===r.i&&z.direction===r.direction&&z.bin===r.bin);
          check(x.start===r.start&&x.timed.delay===r.estimate&&x.applied===r.applied);
        }
        if(!r.applied)check(r.estimate===r.phase.delay);
        else check(r.i===4&&wb(r)&&r.known===300);
      });
      checkScores(t.scores.full,t.rows);
      checkScores(t.scores.early,t.rows.filter(r=>r.bin<=6));
      checkScores(t.scores.later,t.rows.filter(r=>r.bin>6));
      verify(t,index,check,checkScores);
      checkScores(packet.empirical,t.rows.map(r=>({...r,timed:{count:r.phase.count,delay:r.estimate}})));
    }
    return {...packet,trials:packet.trials.map(t=>({...t,start:packet.start,
      density:{phase:base.density.timed,timed:t.density.timed}}))};
  }

  function headline(p){
    return '<b>Nov 24 · '+time(p.start)+'–'+time(p.start+3600)+' America/New_York · Baseline retained.</b> The '+num(p.duration)+' s discharge trial lowered Plaza delay error '+
      'but raised westbound count error. Neither trial advanced to December. Full-hour mean absolute errors follow.';
  }
  function focus(p,bin,site,dir){
    const z=p.scores.full;
    const essex=p.rows.filter(r=>r.i===3&&wb(r)),before=essex[5],after=essex[6];
    const visible=r=>r.ref.countGate.n+'/'+r.ref.countGate.stop;
    const button=(i,b,label,main,description)=>'<button data-ramp-site="'+i+'" data-ramp-bin="'+b+
      '" aria-pressed="'+(dir==='westbound'&&site===i&&bin===b)+'"><span>'+label+'</span><strong>'+main+
      '</strong><small>'+description+'</small></button>';
    const gain=after.timed.count-after.phase.count;
    const contrast=r=>num(r.phase.count,3)+' → '+num(r.timed.count,3);
    return '<h3>Why the trial failed the count check</h3>'+
      '<p>At Essex the model moved <b>'+num(gain,4)+' vehicles</b> into the next five minutes. '+
      'Only the second interval met the 50% visibility rule. The total across both intervals stayed the same.</p>'+
      '<div class="dischargeChoices">'+button(4,0,'Plaza WB · Delay error',fmt(z.plaza),'s/vehicle · '+z.plaza.n+' intervals')+
      button(3,6,'Essex WB · '+time(before.start),contrast(before),'Modeled entries · '+visible(before)+' linked · Excluded')+
      button(3,7,'Essex WB · '+time(after.start),contrast(after),'Modeled entries · '+visible(after)+' linked · Scored')+'</div>';
  }
  function tag(r,metric){
    const k=metric==='delay'?'delay':'count',x=values(r,k,'full');
    return 'Recorded '+num(x.obs,k==='count'?0:2)+(k==='count'?' veh':' s')+
      (x.change===null&&(k==='delay'||!r.boundary)?' · Excluded':'');
  }
  function highlight(current,metric){
    if(current.length!==1)return '';
    const r=current[0],k=metric==='delay'?'delay':'count';
    const v=values(r,k,'full');
    return '<br><b>'+time(r.start)+'</b> · '+tag(r,k)+' · Timed CTM '+num(v.x,3)+' → trial '+num(v.y,3)+
      (v.change!==null?' · Signed error '+sign(v.old)+' → '+sign(v.next):' · '+v.why.join(', '));
  }
  function legend(show,label='Discharge trial'){
    return '<i style="background:#143f41"></i>Recorded <i style="background:#af6c30"></i>Timed CTM '+
      '<i style="background:#276ca3"></i>'+label+' '+
      (show?'<i class="estDiamond"></i>Separate delay estimate when applied ':'')+' · Shaded intervals are unscored. The dashed line marks the 30-minute split.';
  }
  function intervalTable(all,bin,metric){
    const k=metric==='delay'?'delay':'count',estimate=k==='delay'&&all[0].i===4&&wb(all[0]);
    const head=['Start · NY',k==='count'?'Recorded veh':'Recorded s/veh','Timed CTM','Trial'];
    if(estimate)head.push('Estimate¹');
    head.push('Signed error','Absolute error','Δ absolute','Score');
    return table(head,all.map(r=>{
      const x=values(r,k,'full'),ok=x.change!==null;
      const cells=['<button data-bin="'+r.bin+'">'+time(r.start)+'</button>',num(x.obs,k==='count'?0:3),num(x.x,3),num(x.y,3)];
      if(estimate)cells.push(r.applied?num(r.estimate,3):'—');
      cells.push(ok?sign(x.old)+' → '+sign(x.next):'—',ok?num(Math.abs(x.old),3)+' → '+num(Math.abs(x.next),3):'—',
        ok?sign(x.change,4):'—',ok?'Included':x.why.join(' · '));
      return row(cells,r.bin===bin?'current':'');
    }));
  }
  function support(all,bin,clock=false){
    const site=all[0].i,plaza=site===4&&wb(all[0]);
    const head=['Start · NY','Frame s','Scoring s','Replay s','Entry coverage','Delay coverage','Mean queue m','P95 queue m'];
    if(clock)head.splice(4,0,'Phase','Timed green s','Assumed green s','Assumed yellow s','Still unknown s');
    else if(plaza)head.push('Starts','Capped s');
    const rows=all.map(r=>{
      const linked=r.ref.countGate;
      const compare=k=>num(r.phase[k],1)+' → '+num(r.timed[k],1);
      const fields=[time(r.start),r.ref.covered,r.known,r.replayKnown,linked.n+'/'+linked.stop,
        r.ref.n+'/'+r.ref.stop,compare('queueMean'),compare('queue95')];
      if(clock)fields.splice(4,0,r.through,r.baseGreen,r.addGreen,r.addYellow,300-r.replayKnown-r.addGreen-r.addYellow);
      else if(plaza)fields.push(r.activations,r.limited);
      return row(fields,r.bin===bin?'current':'');
    });
    return '<p>Signal seconds used for scoring stay fixed. The replay includes recovered reports. '+
      (clock?'Assumed seconds are drawn from the unknown part of the replay and never increase scoring coverage. ':'')+
      'Coverage gives linked tracks / downstream detections under each gate check. '+
      'Queues show the congested length in the last 60 m of the modeled through movement, timed CTM → trial.</p>'+
      '<div class="scroll">'+table(head,rows)+'</div>';
  }
  function stages(packet,p){
    const format=(label,metrics)=>row([label,...metricNames.map(k=>fmt(metrics[k],k==='west'?5:3)),
      metrics.pass?'Passed':'WB count rose']);
    const lines=[format('Selection · first 30 min',p.scores.early),format('Check · last 30 min',p.scores.later),
      format('Full hour',p.scores.full)];
    const menu=['Timed physical baseline',...packet.trials.map(t=>num(t.duration)+' s trial'),'Separate estimate'];
    const compare=[p.scores.full,...packet.trials.map(t=>t.scores.full),packet.empirical];
    return table(['Full hour','WB entry MAE','EB entry MAE','Corridor delay MAE','Plaza WB delay MAE','Decision'],
      compare.map((s,i)=>row([menu[i],...metricNames.map(k=>num(i?s[k].after:s[k].before,5)),
        ['Retained','Rejected','Rejected','Calibration only'][i]],i===p.periods?'current':'')))+
      '<h3>Time split · '+num(p.duration)+' s trial</h3>'+
      table(['Nov 24','WB entry MAE','EB entry MAE','Corridor delay MAE','Plaza WB delay MAE','Check'],lines);
  }
  return {adapt,adaptTrials,headline,focus,tag,highlight,legend,intervalTable,support,stages,
    time,num,sign,fmt,table,row,metricNames};
})();
if(typeof module!=='undefined')module.exports=DischargeReview;
