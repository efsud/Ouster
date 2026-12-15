/* Read-only November graph CTM diagnostic. Never changes the retained timed replay. */
'use strict';
const GraphPilot=(()=>{
  const {values,summary,tolerance}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const parts={train:[1,4,'Training'],validate:[5,6,'Validation'],diagnostic:[7,12,'Final 30 min'],full:[1,12,'Full hour']};
  const labels={east:'Eastbound entries',west:'Westbound entries',delay:'Corridor delay'};
  const direction={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const arm=r=>r.i+(r.direction==='westbound'?'E':'W');
  const id=r=>arm(r)+'/'+r.bin;
  const check=ok=>{if(!ok)throw Error('Inconsistent November graph CTM comparison');};
  const sum=a=>a.reduce((s,v)=>s+v,0);
  const avg=a=>a.length?sum(a)/a.length:null;
  const equal=(x,y)=>x===y||(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-8);
  const fmt=(x,d=3)=>Number.isFinite(x)?x.toFixed(d):'—';
  const pair=(a,b,d=3)=>fmt(a,d)+' → '+fmt(b,d);
  const sign=x=>Math.abs(x)<=tolerance?'0':(x<0?'−':'+')+(Math.abs(x)<.0001?Math.abs(x).toExponential(2):fmt(Math.abs(x),4));
  const table=(head,rows)=>'<div class="scroll graphTable"><table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((c,i)=>'<td data-graph-label="'+head[i]+'">'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const ny=t=>clock.format(t*1000);
  const code=j=>j<=4?'train':j<=6?'validate':'diagnostic';

  function auditBlock(rows,q,block){
    const [lo,hi]=parts[block];
    check(q.lo===lo&&q.hi===hi);
    const subset=rows.filter(r=>r.bin>=lo&&r.bin<=hi);
    const scores=q.metrics;
    for(const key of Object.keys(labels)){
      const metric=key==='delay'?'delay':'count';
      const list=subset.filter(r=>key==='delay'||r.direction===key+'bound');
      const score=summary(list,metric,'full'),expected=scores[key];
      const good=list.filter(r=>values(r,metric,'full').change!==null);
      check(good.length===score.n&&score.n>0&&!score.gained&&!score.lost);
      for(const k of ['n','before','after','change','lost','gained'])check(equal(score[k],expected[k]));
      check(JSON.stringify(good.map(id))===JSON.stringify(expected.mask));
      const paired=good.filter(r=>r.previous[metric]!==null),common=q.common[key];
      check(common.n===paired.length&&common.eligible===good.length);
      check(JSON.stringify(paired.map(id))===JSON.stringify(common.mask));
      for(const [model,name] of [['phase','before'],['timed','after'],['previous','persistence']]){
        const error=avg(paired.map(r=>Math.abs(r[model][metric]-r.ref[metric])));
        check(equal(common[name],error));
      }
    }
    check(scores.pass===(scores.delay.change< -tolerance&&Math.max(scores.west.change,scores.east.change)<=tolerance));
  }
  function adapt(packet,archive){
    const {before,after,sites,blocks,start}=packet;
    const base=archive.periods.nov;
    check(packet.version===1&&packet.retained==='timed'&&packet.qualified===false&&start===base.start);
    check(sites.length===7&&sites.every((v,i)=>archive.geometry[i].name===v));
    check(new Date(start*1000).toISOString().startsWith('2026-11-24'));
    check(before.audit.phaseHash===after.audit.phaseHash&&before.audit.entered===after.audit.entered);
    check(before.audit.ordering.mass===0&&after.audit.ordering.mass>0);
    for(const run of [before,after]){
      const a=run.audit;
      check(a.seconds===3600&&a.maxStock<=1+1e-7&&a.maxMass<1e-6&&a.maxTags<1e-6&&a.maxAge<1e-5);
      check(a.maxClass<1e-6&&a.maxLink<1e-8&&a.ordering.links===16&&a.ordering.maxFraction<=.25);
      check(Math.abs(a.initial+a.entered-a.exited-a.final)<1e-6);
      check(run.density.length===12&&run.density.every(b=>b.length===217&&b.every(x=>Number.isFinite(x)&&x>=-1e-7&&x<=145.000001)));
      check(Object.keys(run.bins).length===27&&!run.bins['2S']);
      for(const [key,series] of Object.entries(run.bins)){
        check(series.length===12&&/^[0-6][EWNS]$/.test(key));
        for(const [j,b] of series.entries()){
          const old=before.bins[key][j];
          check(b.known===old.known&&b.green===old.green&&b.green<=b.known&&b.known<=300);
          check(b.trips>=0&&b.count>=0&&b.backlog>=-1e-7&&b.queueMean>=0&&b.queueMean<=b.queueMax&&b.queueMax<=60.000001);
          check(equal(b.delay,b.trips>=1?b.delaySeconds/b.trips:null));
          check(b.moves.length===3&&b.moves.every((m,k)=>m.arrivals===old.moves[k].arrivals&&m.served<=m.greenStockS+1e-7));
          for(const [x,y] of [['count','entered'],['service','served'],['trips','trips'],['delaySeconds','delaySeconds'],['backlog','backlog']])
            check(equal(b[x],sum(b.moves.map(m=>m[y]))));
        }
      }
    }
    check(before.density.every((row,j)=>row.every((v,i)=>equal(v,base.density.timed[j][i]))));
    const links=packet.transfers;
    check(links.length===16&&new Set(links.map(x=>x.from)).size===16);
    for(const g of links){
      check(g.to===g.from+1&&g.from>=0&&g.to<217&&after.bins[g.owner]&&g.windows.length===12);
      for(const x of g.windows)check(x.mass>=0&&x.seconds>=0&&x.seconds<=300&&Math.abs(sum(x.net))<1e-7);
    }
    check(equal(sum(links.flatMap(g=>g.windows.map(x=>x.mass))),after.audit.ordering.mass));
    const rows=base.rows.map(b=>{
      const a=before.bins[arm(b)][b.bin-1],g=after.bins[arm(b)][b.bin-1];
      check(equal(a.count,b.timed.count)&&equal(a.delay,b.timed.delay)&&a.known>=b.known);
      check(b.start===start+300*(b.bin-1));
      const slices=links.filter(x=>x.owner===arm(b)).map(x=>x.windows[b.bin-1]);
      return {...b,phase:a,timed:g,replayKnown:a.known,previous:{},links:slices.length,
        mass:sum(slices.map(x=>x.mass)),seconds:sum(slices.map(x=>x.seconds))};
    });
    const index=new Map(rows.map(r=>[id(r),r]));
    check(index.size===168&&rows.length===168);
    for(const r of rows){
      const prev=index.get(arm(r)+'/'+(r.bin-1));
      for(const m of ['count','delay'])r.previous[m]=prev&&values(prev,m,'full').change!==null?prev.ref[m]:null;
    }
    for(const name of Object.keys(parts))auditBlock(rows,blocks[name],name);
    check(!Object.values(blocks).some(b=>b.metrics.pass));
    check(blocks.full.metrics.delay.change<0&&blocks.full.metrics.east.change>tolerance&&blocks.full.metrics.west.change>tolerance);
    return {...packet,rows,scores:{full:blocks.full.metrics},density:{phase:before.density,timed:after.density}};
  }
  function headline(p){
    const m=p.scores.full;
    return '<b>Nov 24 · '+ny(p.start)+'–'+ny(p.start+3600)+' America/New_York · Timed CTM retained.</b> '+
      'The graph pilot reduced pooled delay error by '+fmt(-m.delay.change)+' s/vehicle. Eastbound count error rose by '+
      fmt(m.east.change)+' vehicles per five minutes. Westbound count error rose by '+fmt(m.west.change,6)+'. The pilot was rejected.';
  }
  function stages(p){
    const rows=Object.entries(parts).map(([k,[lo,hi,name]])=>{
      const m=p.blocks[k].metrics;
      const display=v=>pair(v.before,v.after,4)+' ('+v.n+')';
      return [name+' · '+lo+'–'+hi,display(m.delay),display(m.east),display(m.west),sign(m.west.change),m.pass?'Pass':'Reject'];
    });
    return table(['Stage · bins','Delay · s/veh','EB count · veh','WB count · veh','Δ WB','Decision'],rows);
  }
  function example(p,bin,site,dir,metric){
    const rr=p.rows.filter(r=>r.direction==='eastbound'&&r.i===4);
    const increase=sum(rr.map(r=>r.timed.count-r.phase.count));
    const buttons=[10,11].map(j=>{
      const r=rr.find(v=>v.bin===j);
      const v=values(r,'count','full');
      const active=site===4&&dir==='eastbound'&&bin===j&&metric==='count';
      return '<button data-graph-bin="'+j+'" aria-pressed="'+active+'"><span>Plaza eastbound · '+ny(r.start)+' · '+v.obs+
        ' recorded</span><strong>'+pair(v.x,v.y,2)+'</strong><small>Modeled entries · Absolute error '+
        pair(Math.abs(v.old),Math.abs(v.next),2)+'</small></button>';
    });
    return '<h3 class="sharedSubhead">Why did the count check fail?</h3><p>Plaza eastbound gained just '+fmt(increase)+
      ' modeled entries over the full hour. Yet the pilot increased an overcount and then an undercount in consecutive five-minute intervals. Select either interval on the map.</p>'+
      '<div class="dischargeChoices clockPair">'+buttons.join('')+'</div>';
  }
  function focus(p,bin,site,dir,metric){
    const arterial=p.rows.filter(r=>r.i===site&&r.direction===dir&&(!bin||r.bin===bin));
    const span=bin?ny(arterial[0].start)+'–'+ny(arterial[0].start+300)+' · '+parts[code(bin)][2]:'Full hour';
    const shift=sum(arterial.map(r=>r.mass)),links=arterial[0].links;
    const where=links?'The model reassigned '+fmt(shift)+' vehicles’ worth of flow among movements across '+links+' internal cell boundaries. A vehicle can cross both.':
      'There are no adjustable internal links on this approach. Effects may still propagate from upstream.';
    const burdens=Object.entries(direction).map(([suffix,name])=>{
      const group=[p.before,p.after].map(r=>r.bins[site+suffix]?.filter((_,k)=>!bin||k+1===bin));
      if(!group[0])return [name,'Omitted','—','—','—'];
      const total=(x,k)=>sum(x.map(b=>b[k]));
      const delay=x=>total(x,'trips')>=1?total(x,'delaySeconds')/total(x,'trips'):null;
      const show=fn=>pair(fn(group[0]),fn(group[1]),2);
      return [name,show(delay),show(x=>avg(x.map(b=>b.queueMean))),show(x=>x.at(-1).backlog),show(x=>total(x,'trips'))];
    });
    const bench=[];
    for(const k of ['diagnostic','full'])for(const [m,label] of Object.entries(labels)){
      const q=p.blocks[k].common[m],units=m==='delay'?'s/veh':'veh';
      bench.push([parts[k][2],label+' · '+units,q.n+' / '+q.eligible,fmt(q.before),fmt(q.after),fmt(q.persistence)]);
    }
    const delay=p.blocks.full.common.delay,q=p.blocks.full.side;
    return '<h3>What changed inside the approach?</h3><p><b>'+p.sites[site]+' · '+dir+' · '+span+'</b> &nbsp; '+where+
      ' No extra stop-line capacity or green time was granted.</p>'+
      table(['Approach','Delay · s/veh','Mean queue · m','Outside · veh','Completed · veh'],burdens)+
      '<p>Timed CTM → graph pilot. The through queue covers the last 60 m. Delay covers completed trips only. Across all 13 side approaches, '+
      pair(q[0].finalBacklog,q[1].finalBacklog,1)+' vehicles were waiting outside the model at hour end. These are simulated results.</p>'+example(p,bin,site,dir,metric)+
      '<h3 class="sharedSubhead">How well did the last observation predict the next interval?</h3>'+
      '<p>On '+delay.n+' comparable five-minute records, carrying forward the previous recorded delay gave '+fmt(delay.persistence)+
      ' s/vehicle of error. The graph model gave '+fmt(delay.after)+'. The previous measurement cannot predict the effect of changing a signal.</p>'+
      table(['Stage','Mean absolute error','Common / eligible','Timed CTM','Graph CTM','Previous value'],bench)+
      '<p>Only intervals with an eligible observation immediately before them enter this table. The map uses every eligible pair. '+
      'No forecast crosses a gap. Counts are per five minutes. The last 30 minutes are a development check within November.</p>'+
      '<button id="graphMovements">Export modeled turns · CSV</button>';
  }
  function support(rows,bin){
    return '<p>Scoring uses the original signal coverage. Replay includes directly recovered colors. Ratios give linked / downstream detections. '+
      'Queue lengths are modeled over the last 60 m. Each transfer is counted at its internal link.</p>'+
      table(['Start · NY','Stage','Frame s','Signal s','Replay s','Entry gate','Delay gate','Mean queue m','P95 m','Sorted mass'],rows.map(r=>{
        const a=r.ref.countGate;
        return [(bin===r.bin?'• ':'')+ny(r.start),parts[code(r.bin)][2],r.ref.covered,r.known,r.replayKnown,
          a.n+'/'+a.stop,r.ref.n+'/'+r.ref.stop,pair(r.phase.queueMean,r.timed.queueMean,1),pair(r.phase.queue95,r.timed.queue95,1),r.links?fmt(r.mass):'—'];
      }));
  }
  function exportPairs(p){
    const fields=['recorded','timed','graph','signed_timed','signed_graph','absolute_timed','absolute_graph','delta_absolute',
      'paired','excluded_reason','prior_eligible_value','prior_absolute','common'];
    const rows=[['site','direction','start_epoch','start_America_New_York','bin','block','pilot_status','boundary','frame_s','original_signal_s','replay_signal_s',
      'green_s','entry_linked','entry_downstream','delay_linked','delay_downstream','links','adjusted_link_seconds','shifted_mass',
      ...['count_veh','delay_s_per_veh'].flatMap(k=>fields.map(f=>k+'_'+f))]];
    for(const r of p.rows){
      const obs=r.ref;
      rows.push([p.sites[r.i],r.direction,r.start,'2026-11-24 '+ny(r.start),r.bin,code(r.bin),'rejected',+r.boundary,
        obs.covered,r.known,r.replayKnown,r.timed.green,obs.countGate.n,obs.countGate.stop,obs.n,obs.stop,r.links,r.seconds,r.mass,
        ...['count','delay'].flatMap(k=>{
          const v=values(r,k,'full'),ok=v.change!==null,prev=r.previous[k],common=ok&&prev!==null;
          return [v.obs,v.x,v.y,ok?v.old:null,ok?v.next:null,ok?Math.abs(v.old):null,ok?Math.abs(v.next):null,v.change,
            +ok,v.why.join(' | '),prev,common?Math.abs(prev-v.obs):null,+common];
        })]);
    }
    return rows.map(row=>row.map(v=>typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v??'').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,headline,focus,stages,support,exportPairs};
})();
if(typeof module!=='undefined')module.exports=GraphPilot;
