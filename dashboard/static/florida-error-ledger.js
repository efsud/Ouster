/* Attribute changes in the November comparisons without touching the
 * solvers. Each row comes from the existing masked, paired map sample. */
'use strict';
const ErrorLedger=(()=>{
  const {values,tolerance}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const total=(rows,fn)=>sum(rows.map(fn));
  const mean=(rows,fn)=>rows.length?total(rows,fn)/rows.length:null;
  const valid=x=>Number.isFinite(x);
  const check=b=>{if(!b)throw Error('November comparison could not be reconciled');};
  const close=(a,b)=>check(valid(a)&&valid(b)&&Math.abs(a-b)<1e-8);
  const zone='America/New_York';
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const clock=start=>time.format(start*1000);
  const side=r=>r.direction==='eastbound'?'east':'west';
  const id=r=>r.i+(side(r)==='east'?'W':'E')+'/'+r.bin;
  const metrics=['delay','east','west'];

  // Symmetric product identity on S * (1 / trips). Multiplication by
  // (oldError+newError)/(|oldError|+|newError|) converts the signed change
  // to the absolute-error change even when a trial crosses the observation.
  function split(a,b,observed){
    const n=a.trips,m=b.trips,x=a.delaySeconds,y=b.delaySeconds;
    check([n,m,x,y,observed].every(valid)&&n>0&&m>0);
    const before=x/n-observed,after=y/m-observed,scale=Math.abs(before)+Math.abs(after);
    const slope=scale?(before+after)/scale:0;
    const seconds=(y-x)*(.5/n+.5/m);
    const trips=(n-m)*(x+y)/(2*n*m);
    const timeTerm=seconds*slope,massTerm=trips*slope;
    close(seconds+trips,after-before);
    close(timeTerm+massTerm,Math.abs(after)-Math.abs(before));
    return {seconds,trips,slope,timeTerm,massTerm};
  }
  function balance(bin,initial){
    const n=bin.trips,entered=bin.count,service=bin.service,seconds=bin.delaySeconds;
    check([initial,n,entered,service,seconds].every(valid));
    check(entered>=0&&n>=0&&service>=n-1e-7&&initial>=-1e-7);
    const end=initial+entered-n;
    check(end>=-1e-7);
    if(n>=1)close(seconds/n,bin.delay);
    else check(bin.delay===null);
    return {initial,entered,n,end,service,untagged:service-n,seconds};
  }
  function absolute(before,after,obs){
    const x=before-obs,y=after-obs;
    return {old:x,next:y,change:Math.abs(y)-Math.abs(x)};
  }
  function inspect(p){
    check(p.version===1&&p.retained==='timed'&&p.rows.length===168&&p.sites.length===7);
    check(new Date(p.start*1000).toISOString().slice(0,10)==='2026-11-24');
    check(p.before.audit.phaseHash===p.after.audit.phaseHash);
    for(const run of [p.before,p.after]){
      const a=run.audit;
      check(a.maxMass<1e-6&&a.maxTags<1e-6&&a.maxAge<1e-5&&a.seconds===3600);
      check(Math.abs(a.initial+a.entered-a.exited-a.final)<1e-6);
    }
    const byId=new Map(p.rows.map(r=>[id(r),r])),rows=[],sizes={};
    for(const k of metrics)sizes[k]=p.scores.full[k].n;
    for(let i=0;i<7;i++)for(const direction of ['eastbound','westbound']){
      let startA=0,startB=0;
      for(let bin=1;bin<=12;bin++){
        const key=id({i,direction,bin}),r=byId.get(key);
        check(r&&r.i===i&&r.bin===bin&&r.direction===direction&&r.start===p.start+(bin-1)*300);
        const a=balance(r.phase,startA),b=balance(r.timed,startB);
        startA=a.end;startB=b.end;
        const delay=values(r,'delay','full'),count=values(r,'count','full'),ref=r.ref;
        check((delay.old===null)===(delay.next===null)&&(count.old===null)===(count.next===null));
        check(!r.boundary||count.change===null);
        let parts=null,completion=null,excess=null,observedSeconds=null;
        if(delay.change!==null){
          check(Number.isInteger(ref.n)&&ref.n>0&&ref.n<=ref.stop&&valid(ref.delay));
          observedSeconds=ref.n*ref.delay;
          parts=split(r.phase,r.timed,ref.delay);
          close(parts.timeTerm+parts.massTerm,delay.change);
          completion=absolute(a.n,b.n,ref.n);
          excess=absolute(a.seconds,b.seconds,observedSeconds);
        }
        rows.push({i,direction,bin,start:r.start,key,ref,boundary:r.boundary,a,b,delay,count,
          parts,completion,excess,observedSeconds,
          delayContribution:parts?delay.change/sizes.delay:null,
          countContribution:count.change===null?null:count.change/sizes[side(r)]});
      }
    }
    const whole=pool(rows);
    for(const k of metrics){
      const score=p.scores.full[k],q=whole[k],field=k==='delay'?'delay':'count';
      const scored=rows.filter(r=>(k==='delay'||side(r)===k)&&r[field].change!==null);
      check(new Set(score.mask).size===score.n&&scored.every(r=>score.mask.includes(r.key)));
      check(q.n===score.n&&q.n>0&&!score.lost&&!score.gained);
      for(const f of ['before','after','change'])close(q[f],score[f]);
      close(total(scored,r=>k==='delay'?r.delayContribution:r.countContribution),q.change);
    }
    return {rows,whole,sites:p.sites,start:p.start,trial:p.study==='right'?'right':p.blocks?'graph':'shared'};
  }
  function metric(rows,field){
    return {n:rows.length,before:mean(rows,r=>Math.abs(r[field].old)),
      after:mean(rows,r=>Math.abs(r[field].next)),change:mean(rows,r=>r[field].change)};
  }
  function pool(rows){
    const d=rows.filter(r=>r.parts),c=rows.filter(r=>r.count.change!==null);
    const delay=metric(d,'delay');
    const timeTerm=mean(d,r=>r.parts.timeTerm),massTerm=mean(d,r=>r.parts.massTerm);
    if(d.length)close(timeTerm+massTerm,delay.change);
    const wins=d.filter(r=>r.delay.change< -tolerance);
    return {delay,timeTerm,massTerm,improved:wins.length,
      moreExcessError:wins.filter(r=>r.excess.change>tolerance).length,
      moreCompletionError:wins.filter(r=>r.completion.change>tolerance).length,
      completion:metric(d,'completion'),excess:metric(d,'excess'),
      east:metric(c.filter(r=>side(r)==='east'),'count'),west:metric(c.filter(r=>side(r)==='west'),'count')};
  }
  function select(data,i,dir,bin){
    const rows=data.rows.filter(r=>r.i===i&&r.direction===dir&&(!bin||r.bin===bin));
    check(rows.length===(bin?1:12));
    const eligible=rows.filter(r=>r.parts),entries=rows.filter(r=>r.count.change!==null);
    const q=pool(rows);
    const three=(list,read)=>[mean(list,r=>read(r)[0]),mean(list,r=>read(r)[1]),mean(list,r=>read(r)[2])];
    const measures=[
      ['Entries · veh',entries.length,...three(entries,r=>[r.ref.count,r.a.entered,r.b.entered]),q[side(rows[0])]],
      ['Completed · veh',eligible.length,...three(eligible,r=>[r.ref.n,r.a.n,r.b.n]),q.completion],
      ['Excess time · veh·s',eligible.length,...three(eligible,r=>[r.observedSeconds,r.a.seconds,r.b.seconds]),q.excess],
      ['Delay · s/veh',eligible.length,...three(eligible,r=>[r.ref.delay,r.delay.x,r.delay.y]),q.delay]
    ];
    return {rows,q,measures,first:rows[0],last:rows.at(-1),
      delayContribution:eligible.length?total(eligible,r=>r.delayContribution):null,
      countContribution:entries.length?total(entries,r=>r.countContribution):null};
  }
  function omissions(data){
    function remove(type,label,exclude){
      const inside=data.rows.filter(exclude),outside=data.rows.filter(r=>!exclude(r));
      const omitted=pool(inside),remaining=pool(outside),contributions={};
      for(const k of metrics){
        const a=omitted[k],b=remaining[k],goal=data.whole[k];
        check(a.n+b.n===goal.n);
        contributions[k]=a.n?a.change*a.n/goal.n:null;
        close((a.change*a.n+b.change*b.n)/goal.n,goal.change);
      }
      return {type,label,omitted,remaining,contributions};
    }
    return [...data.sites.map((s,i)=>remove('site',s,r=>r.i===i)),
      ...Array.from({length:10},(_,i)=>remove('15 min',clock(data.start+i*300)+'–'+clock(data.start+i*300+900),
        r=>r.bin>i&&r.bin<=i+3))];
  }
  const csv=rows=>rows.map(r=>r.map(v=>v==null?'':typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v).join(',')).join('\r\n')+'\r\n';
  function exportPairs(data){
    const ledgerFields=['initial','entered','n','end','service','untagged','seconds'];
    const ledgerNames=['tagged_start_veh','entries_veh','completions_veh','tagged_end_veh','service_veh',
      'untagged_service_veh','excess_veh_s'];
    const header=['trial','date','zone','site','direction','bin','local_start','boundary_input',
      'entry_exclusions','delay_exclusions','observed_entries','entry_gate_linked','entry_gate_downstream',
      'observed_delay_gate_linked','observed_delay_gate_downstream','observed_delay_s_per_veh','paired_observed_excess_veh_s',
      ...['timed','trial'].flatMap(m=>ledgerNames.map(k=>m+'_'+k)),
      ...['count','completion','excess','delay'].flatMap(m=>[m+'_signed_error_timed',m+'_signed_error_trial',m+'_absolute_error_change']),
      'delay_signed_time_term','delay_signed_completion_term','absolute_error_factor','delay_mae_time_term','delay_mae_completion_term',
      'contribution_pooled_delay_mae','contribution_direction_count_mae'];
    const result=data.rows.map(r=>[data.trial,'2026-11-24',zone,data.sites[r.i],r.direction,r.bin,clock(r.start),r.boundary,
      r.count.why.join(' | '),r.delay.why.join(' | '),r.ref.count,r.ref.countGate.n,r.ref.countGate.stop,
      r.ref.n,r.ref.stop,r.ref.delay,r.observedSeconds,...[r.a,r.b].flatMap(x=>ledgerFields.map(k=>x[k])),
      ...[r.count,r.completion,r.excess,r.delay].flatMap(q=>[q?.old,q?.next,q?.change]),
      ...['seconds','trips','slope','timeTerm','massTerm'].map(k=>r.parts?.[k]),r.delayContribution,r.countContribution]);
    return csv([header,...result]);
  }
  function exportSensitivity(data){
    const header=['trial','date','zone','omission','omitted_group',...metrics.flatMap(k=>['omitted_pairs','group_contribution',
      'remaining_pairs','remaining_timed_mae','remaining_trial_mae','remaining_mae_change'].map(f=>k+'_'+f))];
    return csv([header,...omissions(data).map(r=>[data.trial,'2026-11-24',zone,r.type,r.label,
      ...metrics.flatMap(k=>[r.omitted[k].n,r.contributions[k],r.remaining[k].n,r.remaining[k].before,
        r.remaining[k].after,r.remaining[k].change])])]);
  }
  return {split,balance,inspect,pool,select,omissions,exportPairs,exportSensitivity,clock};
})();
if(typeof module!=='undefined')module.exports=ErrorLedger;
