/* November timed CTM vs the frozen shared-lane sensitivity. Read-only. */
'use strict';
const SharedTurn=(()=>{
  const {summary,values,tolerance}=typeof module!=='undefined'?
    require('./florida-westbound-metrics.js'):WestboundMetrics;
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const fmt=(v,d=2)=>Number.isFinite(v)?v.toFixed(d):'—';
  const sign=v=>!Number.isFinite(v)?'—':Math.abs(v)<=tolerance?'0':
    (v<0?'−':'+')+(Math.abs(v)<.0001?Math.abs(v).toExponential(2):fmt(Math.abs(v),4));
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const ny=v=>clock.format(v*1000);
  const key=r=>r.i+(r.direction==='westbound'?'E':'W');
  const arms={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const moves=['Through','Left','Right'];
  const pair=(a,b,d=2)=>fmt(a,d)+' → '+fmt(b,d);
  const row=(items,css='')=>'<tr class="'+css+'">'+items.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  const table=(head,rows)=>'<table><thead><tr>'+head.map(v=>'<th>'+v+'</th>').join('')+
    '</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  const csv=rows=>rows.map(r=>r.map(v=>typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v??'').join(',')).join('\r\n')+'\r\n';
  function check(ok){if(!ok)throw Error('Inconsistent November shared-lane comparison');}
  const near=(a,b)=>a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7;

  function paired(packet,archive){
    const {start,before,after,scores,sites}=packet,period=archive.periods.nov;
    check(packet.version===1&&new Date(start*1000).toISOString().startsWith('2026-11-24')&&start===period.start&&packet.retained==='timed'&&!packet.qualifies);
    check(sites.length===7&&sites.every((s,i)=>s===archive.geometry[i].name));
    check(Object.keys(scores).sort().join(',')==='early,full,later');
    check(before.audit.phaseHash===after.audit.phaseHash&&near(before.audit.entered,after.audit.entered));
    for(const run of [before,after]){
      const a=run.audit;
      check(a.seconds===3600&&a.maxMass<1e-6&&a.maxTags<1e-6&&a.maxAge<1e-5&&a.maxStock<=1+1e-7);
      check(Math.abs(a.initial+a.entered-a.exited-a.final)<1e-6);
      check(run.density.length===12&&run.density.every(b=>b.length===217&&b.every(v=>v>=-1e-7&&v<=145.000001&&Number.isFinite(v))));
      check(Object.keys(run.bins).length===27&&!run.bins['2S']);
      for(const [k,rows] of Object.entries(run.bins)){
        check(/^[0-6][EWNS]$/.test(k)&&rows.length===12);
        for(const [j,b] of rows.entries()){
          const ref=before.bins[k][j];
          check(b.moves.every(x=>Object.values(x).every(Number.isFinite)));
          check(b.known===ref.known&&b.green===ref.green&&b.known<=300&&b.green<=b.known&&b.activeSeconds<=b.green);
          check(b.count>=0&&b.trips>=0&&b.queueMean>=0&&b.queueMax<=60.000001&&b.queueMax>=b.queueMean);
          check(b.moves.length===3&&near(b.delay,b.trips>=1?b.delaySeconds/b.trips:null));
          for(const [field,m] of [['count','entered'],['service','served'],['delaySeconds','delaySeconds'],['trips','trips'],['backlog','backlog']])
            check(near(b[field],sum(b.moves.map(x=>x[m]))));
          b.moves.forEach((x,m)=>check(x.arrivals===ref.moves[m].arrivals&&near(x.served+x.heldBySupply,x.offered)));
        }
      }
    }
    check(before.density.every((band,j)=>band.every((x,i)=>near(x,period.density.timed[j][i]))));
    const rows=period.rows.map(r=>{
      const phase=before.bins[key(r)][r.bin-1],timed=after.bins[key(r)][r.bin-1];
      check(near(phase.count,r.timed.count)&&near(phase.delay,r.timed.delay)&&phase.known>=r.known);
      check(near(r.start,start+300*(r.bin-1)));
      return {...r,phase,timed,replayKnown:phase.known};
    });
    check(rows.length===168&&new Set(rows.map(r=>key(r)+'/'+r.bin)).size===168);
    for(const [block,s] of Object.entries(scores)){
      const list=rows.filter(r=>block==='full'||(block==='early'?r.bin<=6:r.bin>6));
      const parts={delay:list,east:list.filter(r=>r.direction==='eastbound'),west:list.filter(r=>r.direction==='westbound')};
      for(const [name,subset] of Object.entries(parts)){
        const field=name==='delay'?'delay':'count',q=summary(subset,field,'full');
        check(q.n&&!q.gained&&!q.lost);
        const ids=subset.filter(r=>values(r,field,'full').change!==null).map(r=>key(r)+'/'+r.bin);
        check(JSON.stringify(ids)===JSON.stringify(s[name].mask));
        for(const k of ['before','after','change','n','lost','gained'])check(Math.abs(q[k]-s[name][k])<1e-10);
      }
      check(s.pass===(s.delay.change< -tolerance&&Math.max(s.west.change,s.east.change)<=tolerance));
    }
    return {...packet,rows,density:{phase:before.density,timed:after.density}};
  }
  function adapt(packet,archive){
    const p=paired(packet,archive),{scores}=p;
    check(!p.study&&scores.early.pass&&!scores.later.pass&&!scores.full.pass&&scores.full.east.change>tolerance&&scores.full.delay.change<0);
    return p;
  }
  function headline(p){
    const q=p.scores.full;
    return '<b>Nov 24 · '+ny(p.start)+'–'+ny(p.start+3600)+' America/New_York · Timed CTM retained.</b> '+
      'Allowing green traffic past a waiting left turn lowered delay error by '+fmt(-q.delay.change,3)+
      ' s/vehicle. Eastbound count error rose by '+fmt(q.east.change,3)+' vehicles per five minutes. The trial was rejected.';
  }
  function stages(p){
    return table(['November 24','Delay · s/veh','EB entries · veh','WB entries · veh','Δ WB','Decision'],
      [['early','First 30 min'],['later','Last 30 min'],['full','Full hour']].map(([k,caption])=>{
        const s=p.scores[k];
        const show=v=>pair(v.before,v.after,3)+' ('+v.n+')';
        return row([caption,show(s.delay),show(s.east),show(s.west),sign(s.west.change),s.pass?'Pass':'Reject']);
      }));
  }
  function example(p,bin,site,dir,metric){
    const series=p.rows.filter(r=>r.i===4&&r.direction==='eastbound');
    const delta=sum(series.map(r=>r.timed.count-r.phase.count));
    const links=[7,8].map(n=>{
      const r=series.find(row=>row.bin===n);
      const v=values(r,'count','full');
      return '<button data-share-site="4" data-share-metric="count" data-share-bin="'+n+'" aria-pressed="'+
        (site===4&&dir==='eastbound'&&metric==='count'&&bin===n)+'">'+ny(r.start)+' · Recorded '+fmt(v.obs,0)+
        ' · Model '+pair(v.x,v.y,1)+'</button>';
    });
    return '<p>At Plaza eastbound, the modeled hourly total changed by only '+sign(delta)+
      ' vehicles. The trial overpredicted one five-minute interval and underpredicted the next. Select either time to check the recorded counts.</p>'+
      '<div class="dischargeChoices clockPair">'+links.join('')+'</div>';
  }
  function focus(p,bin,site,dir,metric){
    const slice=k=>[p.before,p.after].map(run=>run.bins[k]?.filter((_,j)=>!bin||j===bin-1));
    const cards=[[5,'delay','Palm Springs Dr'],[4,'count','Plaza Entrance'],[1,'delay','Hattaway Dr']].map(([i,m,name])=>{
      const list=p.rows.filter(r=>r.i===i&&r.direction==='eastbound'&&(!bin||r.bin===bin));
      const v=summary(list,m,'full');
      return '<button data-share-site="'+i+'" data-share-metric="'+m+'" aria-pressed="'+
        (dir==='eastbound'&&i===site&&metric===m)+'"><span>'+name+' · EB</span><strong>'+
        (v.n?pair(v.before,v.after):'No eligible pair')+'</strong><small>'+
        (m==='delay'?'Delay error · s/vehicle':'Count error · vehicles / 5 min')+'</small></button>';
    });
    const line=metric==='entries'?'count':metric;
    const movements=[];
    const burden=Object.keys(arms).map(letter=>{
      const [x,y]=slice(site+letter),title=arms[letter];
      if(!x)return row([title,'Omitted','—','—','—']);
      const total=(rows,k)=>sum(rows.map(v=>v[k]));
      const delay=rr=>total(rr,'trips')>=1?total(rr,'delaySeconds')/total(rr,'trips'):null;
      const css=title.toLowerCase()===dir?'current':'';
      const byMove=(rr,field)=>moves.map((_,m)=>fmt(sum(rr.map(b=>b.moves[m][field])),1)).join(' / ');
      movements.push(row([title,byMove(x,'served'),byMove(y,'served'),byMove(x,'unknownStockS'),byMove(y,'unknownStockS')],css));
      return row([title,total(y,'activeSeconds'),pair(delay(x),delay(y)),pair(total(x,'queueMean')/x.length,total(y,'queueMean')/y.length,1),
        pair(x.at(-1).backlog,y.at(-1).backlog,1)],css);
    });
    const side=Object.keys(p.after.bins).filter(k=>'NS'.includes(k[1]));
    const ends=[0,1].map(i=>sum(side.map(k=>slice(k)[i].at(-1).backlog)));
    const selected=p.rows.filter(r=>r.i===site&&r.direction===dir&&(!bin||bin===r.bin));
    const score=summary(selected,line,'full');
    return '<h3>Where the shared-lane trial helped and hurt</h3><p>Timed CTM → rejected trial · '+
      (bin?ny(selected[0].start)+'–'+ny(selected[0].start+300)+' New York':'Full November hour')+
      '. Select an eastbound comparison to locate it on the map.</p><div class="dischargeChoices">'+cards.join('')+
      '</div>'+example(p,bin,site,dir,metric)+'<h3 class="sharedSubhead">'+p.sites[site]+' · All approaches</h3><p>'+arms[key(selected[0])[1]]+' · '+
      (score.n?sign(score.change)+' '+(line==='count'?'vehicles / 5 min':'s/vehicle')+' change in '+(line==='count'?'count':'delay')+' error across '+score.n+' paired interval'+(score.n===1?'':'s')+'.':'No paired score for this measure.')+
      ' Table values below come from simulation. Delay uses completed trips only.</p><div class="scroll">'+
      table(['Approach','Raised offer · s','Delay · s/veh','Queue · m','Waiting outside · veh'],burden)+
      '</div><p>Raised offer counts seconds in which the rule allowed more traffic to move. Downstream congestion may still limit flow. '+
      'Queue length is the average congested portion of the final 60 m on the through path. Waiting outside is unadmitted demand at interval end. '+
      'Across 13 side approaches, '+pair(...ends,1)+' modeled vehicles are waiting outside the network. An omitted approach has no usable split.</p>'+
      '<h3 class="sharedSubhead">Through / left / right</h3><div class="scroll">'+
      table(['Approach','Served · timed','Served · trial','Unknown · timed','Unknown · trial'],movements)+
      '</div><p>Served gives simulated vehicles crossing the stop line. Unknown gives vehicle-seconds held at the stop cell while a movement’s indication was missing.</p>'+
      '<button id="sharedMovements">Export all modeled turns · CSV</button>';
  }
  function support(rows,bin,right=false){
    return '<p>Signal coverage uses the original reports for scoring. The timed replay includes recovered reports. Gate ratios give linked tracks / downstream detections. Queues cover up to 60 m.</p><div class="scroll">'+
      table(['Start · NY','Frame s','Signal s','Replay s','Green s',right?'Right limit active s':'Raised offer s','Entry gate','Delay gate','Mean queue m','P95 m'],rows.map(r=>{
        const v=r.ref,c=v.countGate;
        return row([ny(r.start),v.covered,r.known,r.replayKnown,r.timed.green,r.timed.activeSeconds,c.n+'/'+c.stop,v.n+'/'+v.stop,
          pair(r.phase.queueMean,r.timed.queueMean,1),pair(r.phase.queue95,r.timed.queue95,1)],r.bin===bin?'current':'');
      }))+'</div>';
  }
  function intervals(rows,bin,metric){
    const k=metric==='delay'?'delay':'count';
    return table(['Start · NY',k==='delay'?'Recorded s/veh':'Recorded veh','Timed CTM','Trial','Signed error','Absolute error','Δ absolute','Score'],
      rows.map(r=>{
        const v=values(r,k,'full'),ok=v.change!==null;
        return row(['<button data-bin="'+r.bin+'">'+ny(r.start)+'</button>',fmt(v.obs,k==='delay'?3:0),fmt(v.x,3),fmt(v.y,3),
          ok?sign(v.old)+' → '+sign(v.next):'—',ok?pair(Math.abs(v.old),Math.abs(v.next),3):'—',sign(v.change),
          ok?'Included':v.why.join(' · ')],r.bin===bin?'current':'');
      }));
  }
  function exportPairs(p){
    const fields=['recorded','timed','trial','signed_timed','signed_trial','abs_timed','abs_trial','delta_abs','paired','excluded_reason'];
    const result=[['site','direction','start_epoch','start_America_New_York','bin','block','trial_status','boundary','frames_s','original_signal_s',
      'replay_signal_s','green_s',p.study==='right'?'right_speed_limit_active_s':'raised_offer_s','entry_linked','entry_downstream','delay_linked','delay_downstream',
      ...['count_veh','delay_s_per_veh'].flatMap(k=>fields.map(f=>k+'_'+f))]];
    for(const r of p.rows){
      const v=r.ref;
      result.push([p.sites[r.i],r.direction,r.start,'2026-11-24 '+ny(r.start),r.bin,r.bin<=6?'early':'later','rejected',+r.boundary,
        v.covered,r.known,r.replayKnown,r.timed.green,r.timed.activeSeconds,v.countGate.n,v.countGate.stop,v.n,v.stop,
        ...['count','delay'].flatMap(k=>{
          const s=values(r,k,'full'),ok=s.change!==null;
          return [s.obs,s.x,s.y,ok?s.old:null,ok?s.next:null,ok?Math.abs(s.old):null,ok?Math.abs(s.next):null,s.change,+ok,s.why.join(' | ')];
        })]);
    }
    return csv(result);
  }
  function exportTurns(p){
    const fields=['entered','served','trips','delaySeconds','offered','heldBySupply','greenStockS','redStockS','yellowStockS',
      'unknownStockS','arrivals','outsideS','backlog'];
    const result=[['intersection','approach','movement','bin','start_epoch','start_America_New_York','trial_status',
      ...['timed','trial'].flatMap(prefix=>fields.map(k=>prefix+'_'+k))]];
    for(const [id,bins] of Object.entries(p.before.bins))bins.forEach((b,j)=>moves.forEach((name,m)=>{
      const time=p.start+j*300;
      result.push([p.sites[+id[0]],arms[id[1]],name,j+1,time,'2026-11-24 '+ny(time),'rejected',
        ...[b,p.after.bins[id][j]].flatMap(x=>fields.map(k=>x.moves[m][k]))]);
    }));
    return csv(result);
  }
  return {adapt,paired,headline,focus,stages,support,intervals,exportPairs,exportTurns};
})();
if(typeof module!=='undefined')module.exports=SharedTurn;
