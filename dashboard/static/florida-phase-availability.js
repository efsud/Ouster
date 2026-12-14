'use strict';
// Optimistic discharge bounds for Essex. Archived inflows and stocks only.
// The model's realized flows, timings and observations are never modified.
const FloridaAvailability=(()=>{
  const supplies=typeof module!=='undefined'?require('./florida-phase-supply.js'):FloridaSupply;
  const sum=a=>a.reduce((s,v)=>s+v,0);
  const check=x=>{if(!x)throw Error('Incompatible Essex stock or clock evidence');};
  const valid=x=>Number.isFinite(x)&&x>=0;
  const near=(x,y)=>check(Math.abs(x-y)<1e-6);
  const clock=e=>{
    check(JSON.stringify(e.prior)===JSON.stringify(e.trial));
    const ticks=e.prior.flatMap(([n,s])=>Array(n).fill(s));
    check(ticks.length===3600&&ticks.every(s=>/^[GRY?]{8}$/.test(s)));
    return ticks;
  };

  // Within each archived block, move feed as early as its source greens and
  // the first cell's capacity permit. Every prefix then dominates any actual feed.
  function earliest(total,limits){
    check(valid(total)&&limits.length&&limits.every(valid));
    let remaining=total;
    const feed=limits.map(limit=>{
      const placed=Math.min(limit,remaining);
      remaining-=placed;
      return placed;
    });
    near(remaining,0);
    return feed;
  }

  // Infinite waiting space, no lost time or receiving constraints downstream.
  // The starting stock is available immediately. A vehicle entering during
  // step t can first leave N sequential CTM cells during step t+N.
  function ceiling(initial,feed,service,share,steps){
    check(valid(initial)&&valid(share)&&share<=1&&Number.isInteger(steps)&&steps>=0);
    check(service.length===feed.length&&feed.length&&feed.every(valid)&&service.every(valid));
    let waiting=initial,served=0,available=initial,future=sum(service),upper=future,cut=0;
    for(let t=0;t<feed.length;t++){
      const inflow=t>=steps?share*feed[t-steps]:0;
      waiting+=inflow;
      const take=Math.min(waiting,service[t]);
      waiting-=take;served+=take;
      // Any prefix discharge is bounded by mass available by then.
      // Add the remaining service slots as a second independent bound.
      available+=inflow;future-=service[t];
      if(available+future<upper-1e-9){
        upper=available+future;cut=t+1;
      }
    }
    near(upper,served);
    return {value:served,cut};
  }

  function geometry(mesh,physics){
    const {stop}=supplies.layout(mesh,physics);
    const a=mesh.approaches.find(x=>x.key==='3E');
    const head=mesh.cells[a.head[0]],incoming=mesh.edges.filter(e=>e.to===head.id&&e.newMove===0);
    check(incoming.length===3&&new Set(incoming.map(e=>e.from)).size===3);
    const sources=incoming.map(e=>{
      check(e.site===4&&mesh.cells[e.from].approach===({2:'4E',8:'4N',7:'4S'})[e.phase]);
      return {phase:e.phase,capacity:mesh.cells[e.from].capacity};
    });
    const path=new Set();
    let cell=head;
    for(;;){
      check(cell.approach===a.key&&!path.has(cell.id));path.add(cell.id);
      if(cell.id===stop.id)break;
      const edges=mesh.edges.filter(e=>e.from===cell.id&&e.m===0);
      check(edges.length===1&&edges[0].weight===1&&edges[0].newMove===undefined&&!edges[0].phase);
      cell=mesh.cells[edges[0].to];
    }
    check(path.size===mesh.cells.filter(c=>c.approach===a.key).length);
    near(a.mix[0],1767/1842);
    return {sources,steps:path.size,through:a.mix[0],entry:head.capacity,exit:stop.capacity};
  }

  function checkWindow(record,feed,service,config){
    const initial=record[0].initial,total=sum(feed),final=record.at(-1).final;
    near(total,sum(record.map(x=>x.feed)));
    near(initial+total,final+sum(record.map(x=>x.service)));
    const bound=(share,steps)=>ceiling(initial,feed,service,share,steps);
    const strict=bound(config.through,config.steps),noLag=bound(config.through,0);
    const noTurns=bound(1,config.steps),neither=bound(1,0);
    const mass=initial+total,throughMass=initial+config.through*total;
    check(strict.value<=Math.min(noLag.value,noTurns.value)+1e-6);
    check(neither.value<=mass+1e-6&&noLag.value<=throughMass+1e-6);
    check(Math.max(noLag.value,noTurns.value)<=neither.value+1e-6);
    return {initial,total,final,mass,throughMass,service:sum(service),noLag:noLag.value,
      noTurns:noTurns.value,neither:neither.value,stable:strict.value,cut:strict.cut};
  }

  function schedule(study,mesh){
    const base=study.periods.nov;
    const config=geometry(mesh,study.physics);
    const plaza=clock(base.evidence[4]),essex=clock(base.evidence[3]);
    const limits=plaza.slice(0,1200).map(s=>Math.min(config.entry,
      sum(config.sources.map(v=>s[v.phase-1]==='G'?v.capacity:0))));
    const service=essex.slice(0,1200).map((s,t)=>{
      const stable=t>=2&&(t<618||t>=622)&&essex.slice(t-2,t+3).every(x=>x[1]==='G');
      return stable?config.exit:0;
    });
    return {config,limits,service};
  }
  function admissions(timeline,limits){
    check(timeline.length===120);
    return timeline.flatMap((x,j)=>{
      check(x.lo===10*j&&x.hi===10*j+10&&[x.feed,x.initial,x.final,x.service].every(valid));
      if(j)near(x.initial,timeline[j-1].final);
      near(x.initial+x.feed,x.final+x.service);
      return earliest(x.feed,limits.slice(x.lo,x.hi));
    });
  }

  function calculate(study,boston,report,mesh){
    const base=study.periods.nov;
    check(base.start===boston.start&&base.start===report.start&&report.bins.length===4);
    check(study.geometry[4].name==='Plaza Entrance'&&study.geometry[3].name==='Essex Ave');
    const {config,limits,service}=schedule(study,mesh);
    const result={start:base.start,steps:config.steps,share:config.through};
    for(const mode of ['before','after']){
      const timeline=boston.trace[mode]['3E'].timeline;
      const feed=admissions(timeline,limits);
      const window=(first,end)=>{
        const start=300*first,last=300*end,rows=report.bins.slice(first,end);
        const stats=checkWindow(timeline.slice(first*30,end*30),feed.slice(start,last),
          service.slice(start,last),config);
        near(stats.service/config.exit,sum(rows.map(r=>r.obs.stable)));
        const stableMin=sum(rows.map(r=>r[mode].stable[0]));
        check(stableMin<=stats.stable+1e-6);
        return {...stats,first:first+1,last:end,both:sum(rows.map(r=>r.obs.both)),
          continued:sum(rows.map(r=>r.obs.continued)),stableMin,
          stableMax:Math.min(stats.stable,sum(rows.map(r=>r[mode].stable[1])))};
      };
      result[mode]={bins:report.bins.map((r,j)=>window(j,j+1)),
        prefixes:report.bins.map((r,j)=>window(0,j+1))};
    }
    return result;
  }

  const roundUp=x=>(Math.ceil(x*100)/100).toFixed(2);
  function summary(r){
    const now='The CTM started with '+r.initial.toFixed(2)+' vehicle equivalents on the approach and admitted '+
      r.total.toFixed(2)+' more from Plaza Entrance. Even if all went straight, at most '+
      roundUp(r.mass)+' could pass. ';
    if(r.mass<r.continued)return now+'That falls short of the '+r.continued+
      ' tracks observed continuing to the sensor center, even with unlimited downstream space.';
    if(r.stable<r.continued)return now+'The turn share, green times and travel steps together leave too little for the '+
      r.continued+' tracks that reached the center.';
    return now+'The upper bound allows the '+r.continued+
      ' tracks that reached the center. It does not establish that the CTM could reproduce their timing.';
  }
  function display(data,selected,stamp,grid,tr,go,carry){
    const $=id=>document.getElementById(id);
    $('essexMass').hidden=!data;
    if(!data)return;
    const draw=()=>{
      const mode=$('massClock').value,scope=$('massScope').value,rows=data[mode][scope];
      const focus=rows[selected-1]||rows.at(-1);
      const end=r=>stamp(data.start+300*r.last);
      $('massFinding').textContent=stamp(data.start+300*(focus.first-1))+'–'+end(focus)+' · '+summary(focus);
      $('massScopeNote').textContent=scope==='bins'?
        'Each row uses its own starting stock. Adding these rows would count some waiting traffic twice.':
        'Each row begins at '+stamp(data.start)+'. The starting stock enters once. Selecting an end time shows the last five minutes of that row on the map.';
      const labels=['End · Eastern','Start stock','Arrived','All available','Through limit','Reached center','Observed on green'];
      $('massRows').innerHTML=grid(labels,rows.map(r=>tr([
        '<button data-available="'+r.last+'">'+end(r)+'</button>',r.initial.toFixed(2),
        r.total.toFixed(2),roundUp(r.mass),roundUp(r.stable),r.continued,r.both],r===focus)));
      for(const line of $('massRows').querySelectorAll('tbody tr')){
        [...line.cells].forEach((v,j)=>{v.dataset.label=labels[j];});
        const btn=line.querySelector('button');
        btn.onclick=()=>go(+btn.dataset.available);
      }
      const note=$('massCarry');
      if(note){
        note.hidden=!carry;
        if(carry)note.textContent=FloridaCarry.explain(carry,mode,stamp);
      }
      $('massLimits').textContent='At most '+roundUp(focus.stable)+' vehicle equivalents could pass on stable green using the modeled '+
        (100*data.share).toFixed(2)+'% through share and a minimum of '+data.steps+
        ' one-second steps. Ignoring turns alone gives '+roundUp(focus.noTurns)+
        '. Ignoring travel time alone gives '+roundUp(focus.noLag)+'. Ignoring both gives '+roundUp(focus.neither)+'.';
    };
    $('massScope').onchange=draw;$('massClock').onchange=draw;
    draw();
  }

  return {earliest,ceiling,geometry,checkWindow,schedule,admissions,calculate,roundUp,summary,display};
})();
if(typeof module!=='undefined')module.exports=FloridaAvailability;
