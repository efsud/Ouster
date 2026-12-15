/* Local timing study. All map totals and downloads share the same
 * per-approach five-minute observations from the simulated runs. */
'use strict';
const TimingStudy=(()=>{
  const cases={learned:'Q-learning · selected plan',exampleOffset:'Selected offsets only',
    fixedSplit:'Selected splits only · also preset',fixedOffset:'Preset offsets only',fixedBoth:'Both preset changes'};
  const actions={hold:'Unchanged',earlier:'Start 5 s earlier',later:'Start 5 s later',
    'to-side':'5 s to side street','to-main':'5 s to SR-436'};
  const arms={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const blocks={full:[1,12],train:[1,4],validation:[5,6],later:[7,12]};
  const metrics={delay:['Delay','s/vehicle'],queue:['Queue','m'],entries:['Entries','vehicles'],
    served:['Served','vehicles'],backlog:['Waiting outside','vehicles']};
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=epoch=>clock.format(epoch*1000);
  const check=ok=>{if(!ok)throw Error('Timing study data could not be verified.');};
  const close=(a,b)=>check(a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6);
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const total=(xs,k)=>sum(xs.map(v=>v[k]));
  function range(period){
    if(Object.hasOwn(blocks,period))return blocks[period].slice();
    check(/^(?:[1-9]|1[0-2])$/.test(String(period)));
    return [+period,+period];
  }
  function span(d,period){
    const [lo,hi]=range(period);
    return [time(d.start+(lo-1)*300),time(d.start+hi*300)];
  }
  function aggregate(run,scope,period){
    const [lo,hi]=range(period);
    const groups={east:'W',west:'E',main:'EW',side:'NS'};
    const keys=Object.keys(run.bins).filter(k=>Object.hasOwn(groups,scope)?groups[scope].includes(k[1]):k===scope);
    if(!keys.length)return null;
    const rows=keys.flatMap(k=>run.bins[k].slice(lo-1,hi));
    const trips=total(rows,'trips'),delaySeconds=total(rows,'delaySeconds');
    return {trips,delay:trips>1e-6?delaySeconds/trips:null,entries:total(rows,'entries'),
      served:total(rows,'served'),queue:total(rows,'queue')/rows.length,wait:total(rows,'wait'),
      backlog:sum(keys.map(k=>run.bins[k][hi-1].backlog)),
      through:total(rows,'through'),left:total(rows,'left'),right:total(rows,'right'),
      green:total(rows,'green'),unknown:total(rows,'unknown')};
  }
  function density(run,id,period){
    const [lo,hi]=range(period);
    return sum(run.density.slice(lo-1,hi).map(b=>b[id]))/(hi-lo+1);
  }
  function verifyRun(d,v){
    check(v.plan.length===7&&v.plan.every((k,i)=>Object.hasOwn(actions,k)&&Object.hasOwn(d.sites[i].options,k)));
    check(v.density.length===12&&v.density.every(b=>b.length===217&&b.every(x=>Number.isFinite(x)&&x>=-1e-6&&x<=145.000001)));
    check(Object.keys(v.bins).length===27&&!Object.hasOwn(v.bins,'2S'));
    for(const [key,bins] of Object.entries(v.bins)){
      check(/^[0-6][WENS]$/.test(key)&&bins.length===12);
      for(const b of bins){
        for(const k of ['trips','entries','served','queue','backlog','through','left','right','green','unknown','wait'])
          check(Number.isFinite(b[k])&&b[k]>=-1e-6);
        check(Number.isFinite(b.delaySeconds)&&b.green+b.unknown<=300&&b.queue<=60+1e-6);
        close(b.through+b.left+b.right,b.served);
      }
    }
    for(const period of Object.keys(blocks)){
      const score=v.scores[period];
      check(Number.isFinite(score.value)&&typeof score.qualifies==='boolean'&&Array.isArray(score.failures));
      for(const k of ['main','east','west','side']){
        const x=aggregate(v,k,period);
        for(const field of ['delay','queue','entries','served','trips','backlog','wait'])close(x[field],score[k][field]);
      }
      close(aggregate(v,'6W',period).through,score.east.throughExit);
      close(aggregate(v,'0E',period).through,score.west.throughExit);
    }
  }
  function verify(d){
    check(d.version===1&&d.simulation===true&&d.sites.length===7&&d.cells.length===217&&d.grid===1458);
    check(new Date(d.start*1000).toISOString().slice(0,10)==='2026-11-24');
    check(d.sites.every((s,i)=>/^[A-Za-z ]+$/.test(s.name)&&s.origin.every(Number.isFinite)&&
      (!i||s.origin[1]>d.sites[i-1].origin[1])&&s.original.length===8&&s.options.hold.length===8));
    for(const [i,c] of d.cells.entries()){
      check(c.id===i&&c.dx>0&&c.lanes>=1&&/^[0-6][WENS]$/.test(c.key));
      check(c.coords.length>=2&&c.coords.every(p=>p.length===2&&p.every(Number.isFinite)));
    }
    for(const mode of ['timed','flat']){
      const runs=d[mode],expected=mode==='timed'?Object.keys(cases):['learned','fixedBoth'];
      check(Object.keys(runs).sort().join()===['reference',...expected].sort().join());
      const ref=runs.reference;
      check(ref.plan.every(k=>k==='hold'));
      for(const [id,v] of Object.entries(runs)){
        verifyRun(d,v);
        check(v.plan.join()===d.timed[id].plan.join());
        for(const [k,r] of Object.entries(v.bins)){
          close(total(r,'unknown'),total(ref.bins[k],'unknown'));
          const p=d.sites[+k[0]],slot=p.phases[k[1]][0]-1;
          close(total(r,'green'),p.options[v.plan[+k[0]]][slot].green);
          close(total(r,'unknown'),p.options[v.plan[+k[0]]][slot].unknown);
        }
        for(const period of Object.keys(blocks)){
          const score=v.scores[period],base=ref.scores[period];
          const failures=[];
          for(const [g,ks] of [['east',['served','throughExit','backlog']],['west',['served','throughExit','backlog']],
            ['side',['served','trips','delay','queue','backlog','wait']]]){
            for(const f of ks)if((score[g][f]-base[g][f])*(['served','throughExit','trips'].includes(f)?-1:1)>1e-6)
              failures.push(g+'.'+f);
          }
          if(score.final>base.final+1e-6)failures.push('final');
          check(score.failures.join()===failures.join());
          check(score.qualifies===(!failures.length&&score.value>1e-10&&score.main.delay<base.main.delay-1e-6));
        }
      }
    }
    return d;
  }
  function csv(d,mode,id){
    const reference=d[mode].reference,trial=d[mode][id];
    const fields=['entries','delay','queue','served','through','left','right','trips','backlog','wait','green','unknown'];
    const lines=[['source','date','time_zone','start','end_exclusive','boston_demand','comparison','site','approach',
      'change','status',...fields.flatMap(k=>['before_','after_','delta_'].map(p=>p+k))]];
    for(let j=1;j<=12;j++)for(const [i,site] of d.sites.entries())for(const [a,direction] of Object.entries(arms)){
      const before=aggregate(reference,i+a,j),after=aggregate(trial,i+a,j);
      const status=!after?'No modeled demand split':before.delay===null||after.delay===null?'Insufficient completed mass for paired delay':'Modeled';
      const values=[];
      for(const field of fields){
        const x=before?.[field]??null,y=after?.[field]??null;
        values.push(x,y,x===null||y===null?null:y-x);
      }
      lines.push(['Offline simulation','2026-11-24','America/New_York',...span(d,j),mode,id,site.name,direction,
        actions[trial.plan[i]],status,...values]);
    }
    return lines.map(row=>row.map(v=>v==null?'':String(v)).join(',')).join('\r\n')+'\r\n';
  }
  return {cases,actions,arms,blocks,metrics,range,time,span,aggregate,density,verify,csv};
})();
if(typeof module!=='undefined')module.exports=TimingStudy;
