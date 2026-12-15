/* Physical time in the road cells is separate from the paired error scores.
 * Reintegrate the two map density fields before showing the local breakdown. */
'use strict';
const RoadTime=(()=>{
  const {values}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const {time,table,row}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const directions={E:'westbound',W:'eastbound',N:'side',S:'side'};
  const labels={westbound:'Westbound',eastbound:'Eastbound',side:'Cross streets'};
  const zone='America/New_York';
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:zone,day:'2-digit',month:'2-digit',year:'numeric'});
  const sum=(xs,field)=>xs.reduce((s,x)=>s+x[field],0);
  const fixed=x=>x.toFixed(2);
  const amount=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const change=x=>Math.abs(x)<.005?'0.00':(x<0?'−':'+')+fixed(Math.abs(x));
  const key=p=>p.mode||'ramp'+p.periods;
  const scenario=p=>p.mode==='continuous'?'Green until yellow':p.mode==='yellow'?'Yellow only':fixed(p.duration)+' s discharge ramp';
  function check(ok){if(!ok)throw Error('Inconsistent November vehicle-time comparison');}
  const near=(a,b)=>check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7);

  function adapt(raw,archive,mesh,clock,discharge){
    check(raw.version===1&&raw.retained==='timed'&&raw.start===archive.periods.nov.start);
    check(raw.cases.map(c=>c.id).join() === 'yellow,continuous,ramp1,ramp2');
    const w=raw.window;
    check(w.steps===11&&w.closes===1643&&w.certainEnd===1770&&w.resumes===1773);
    check(Math.abs(w.minToPhase2-5.1203)<.0001&&Math.abs(w.discharged-6.40791)<.0001);
    const tracks=new Map();
    // A wrong lane count can cancel in a difference when the cell did not
    // change. Verify absolute lengths and lane assignments independently.
    for(const [index,c] of mesh.cells.entries()){
      const a=archive.geometry[Number(c.approach[0])]?.approaches[c.approach[1]];
      check(a&&index===c.id&&c.inside===(c.group!=='link')&&c.dx>0);
      check(c.lanes===a.groups[c.inside?c.group:'shared']);
      near(c.end-c.start,c.dx);
      if(!tracks.has(c.approach))tracks.set(c.approach,[]);
      tracks.get(c.approach).push(c);
    }
    check(tracks.size===27&&mesh.cells.length===217&&!tracks.has('2S'));
    for(const [k,cells] of tracks){
      const a=archive.geometry[Number(k[0])].approaches[k[1]];
      near(sum(cells.filter(c=>!c.inside),'dx'),a.length-60);
      for(const name of Object.keys(a.groups))near(sum(cells.filter(c=>c.group===name),'dx'),60);
    }
    const out=new Map();
    for(const p of [...(clock?.trials??[]),...(discharge?.trials??[])]){
      const trial=raw.cases.find(c=>c.id===key(p));
      check(trial&&p.start===raw.start&&trial.rows.length===27);
      const byKey=new Map(trial.rows.map(r=>[r.key,r.bins]));
      check(byKey.size===tracks.size);
      const rows=[];
      for(const [k,cells] of tracks){
        const i=Number(k[0]),dir=directions[k[1]],name=archive.geometry[i].name;
        const series=byKey.get(k);
        check(dir&&series?.length===12);
        const link=cells.some(c=>!c.inside);
        for(const [j,b] of series.entries()){
          check(b.bin===j+1&&[0,1].includes(b.pairs));
          check([b.queueBefore,b.queueAfter].every(v=>Number.isFinite(v)&&v>=0&&v<=60.000001));
          const at=p.start+300*j;
          let before=0,after=0,gate=0,upstream=0;
          for(const c of cells){
            const scale=.3*c.dx*c.lanes;
            const x=scale*p.density.phase[j][c.id],y=scale*p.density.timed[j][c.id];
            before+=x;after+=y;
            if(c.inside)gate+=y-x;else upstream+=y-x;
          }
          near(gate,b.gate);near(upstream,b.upstream);
          let why='Outside corridor delay score',linked=null,stop=null,error=null;
          if(dir!=='side'){
            const r=p.rows.find(x=>x.i===i&&x.direction===dir&&x.bin===b.bin);
            check(r&&r.start===at);
            const pair=values(r,'delay','full');
            check(Number(pair.change!==null)===b.pairs);
            near(r.phase.queueMean,b.queueBefore);near(r.timed.queueMean,b.queueAfter);
            check(Number.isFinite(r.phase.delay)&&Number.isFinite(r.timed.delay));
            near(r.timed.trips*r.timed.delay-r.phase.trips*r.phase.delay,b.delay);
            why=pair.why.join(' | ');linked=r.ref.n;stop=r.ref.stop;error=pair.change;
          }else{
            check(b.pairs===0);
            near(b.delay,0);near(before,after);near(b.queueBefore,b.queueAfter);
          }
          rows.push({...b,at,i,dir,name,arm:k[1],link,before,after,total:b.gate+b.upstream,
            scored:b.pairs?b.delay:0,excluded:b.pairs?0:b.delay,why,linked,stop,error});
        }
      }
      check(sum(rows,'pairs')===109);
      out.set(p,{rows,start:p.start,window:w,id:key(p),label:scenario(p)});
    }
    return out;
  }

  function totals(rows){
    check(rows.length>0);
    const s={n:rows.length};
    for(const k of ['before','after','total','gate','upstream','delay','scored','excluded','pairs'])
      s[k]=sum(rows,k);
    for(const k of ['queueBefore','queueAfter'])s[k]=sum(rows,k)/s.n;
    return s;
  }
  function select(view,dir,bin){
    check(['westbound','eastbound'].includes(dir)&&Number.isInteger(bin)&&bin>=0&&bin<=12);
    const current=view.rows.filter(r=>!bin||r.bin===bin);
    const directions=Object.keys(labels).map(k=>({dir:k,...totals(current.filter(x=>x.dir===k))}));
    const sites=Array.from({length:7},(_,i)=>{
      const group=current.filter(x=>x.dir===dir&&x.i===i);
      return {site:i,name:group[0].name,link:group[0].link,...totals(group)};
    });
    if(dir==='westbound')sites.reverse();
    return {directions,sites,all:directions.find(r=>r.dir===dir)};
  }
  function insight(view,dir,bin){
    if(view.id==='yellow')return 'The yellow control permits no extra discharge. The simulated road time stays the same.';
    if(view.id!=='continuous')return 'The discharge ramp changes the release of queued traffic at Plaza westbound. The timed model remains the reference for both directions.';
    if(dir==='eastbound')return 'This trial also assumes 58 more green seconds for Plaza phase 6 across the hour. A saving here cannot offset a failed westbound accuracy check.';
    if(bin&&bin!==6)return 'The extra Plaza westbound green was assumed in interval 6. Later intervals can still reflect queues carried forward from that period.';
    const hour=select(view,dir,0),p=hour.sites.find(r=>r.site===4);
    const rate=100*hour.all.total/p.gate;
    const x=view.rows.find(r=>r.i===3&&r.dir===dir&&r.bin===6),w=view.window;
    const message=bin===6?
      '<b>At Essex, road time rose by '+fixed(x.total)+' vehicle-seconds but completed delay rose by '+fixed(x.delay)+'.</b> '+
      'The bar includes time spent by traffic still in the cells when this interval ended. Delay is assigned when traffic exits the final 60 m. ':
      '<b>Only '+rate.toFixed(1)+'% of the time saved on Plaza’s last 60 m remained across westbound road cells for the hour.</b> '+
      'At '+time(x.at)+', Essex added '+fixed(x.delay)+' vehicle-seconds of completed delay in five minutes. ';
    return message+
      'Only '+x.linked+' of '+x.stop+' downstream detections could be linked to the entry gate, so this interval has no delay score.'+
      '<p>In the simulation, traffic needs at least '+w.steps+' seconds from Plaza to clear Essex. Yellow began at '+time(view.start+w.closes)+
      '. Even allowing for turns, at least '+fixed(w.minToPhase2)+' of '+fixed(w.discharged)+
      ' vehicle equivalents released by the assumed green could no longer clear the same green at Essex. '+
      'Essex phase 2 reports were missing for three seconds from '+time(view.start+w.certainEnd)+'. Green resumed at '+time(view.start+w.resumes)+'.</p>';
  }
  function render(view,dir,bin,site,expanded=false){
    const {directions,sites,all}=select(view,dir,bin);
    const start=view.start+(bin?bin-1:0)*300;
    const interval=(bin?'Five minutes':'Full hour')+' · '+time(start)+'–'+time(start+(bin?300:3600))+' America/New_York';
    const tab=d=>'<button data-road-direction="'+d+'" aria-pressed="'+(d===dir)+'">'+labels[d]+'</button>';
    const jump=(i,s)=>'<button data-road-gap="'+i+'">'+s+'</button>';
    const peak=Math.max(.005,...sites.map(s=>Math.abs(s.total)));
    const bars=sites.map(r=>{
      const width=Math.abs(r.total)<.005?0:50*Math.abs(r.total)/peak;
      const side=r.total<0?'less':'more';
      return '<button class="timeLine" data-road-site="'+r.site+'" aria-pressed="'+(site===r.site)+'">'+
        '<span>'+r.name+'</span><small>'+amount.format(r.before)+' → '+amount.format(r.after)+'</small>'+
        '<span class="timeTrack" aria-hidden="true"><i class="'+side+'" style="width:'+width.toFixed(4)+'%"></i></span>'+
        '<b>'+change(r.total)+'</b></button>';
    }).join('');
    const current=sites.find(r=>r.site===site);
    const eligibility=bin?(current.pairs?'This interval qualified for a delay score.':'This interval was excluded from delay scoring.'):
      current.pairs+' of '+current.n+' intervals qualified for a delay score.';
    const part=r=>row([r.name,change(r.gate),r.link?change(r.upstream):'No link',
      change(r.delay),r.pairs?change(r.scored):'—',r.pairs<r.n?change(r.excluded):'—',r.pairs+' / '+r.n],r.site===site?'current':'');
    const totalsRow=part({...all,name:labels[dir],link:true});
    return '<div class="row"><h2>Where did the simulated time go?</h2><button data-road-csv>Export road time · CSV</button></div>'+
      '<p class="timeMeta">Nov 24 · '+view.label+' · '+interval+'</p>'+
      '<p>Each bar shows the change in time spent on the approach and its upstream link, in <b>vehicle-seconds</b>. '+
      'A negative value means less simulated time. Select a site to inspect its delay error on the map.</p>'+
      '<div class="row timeButtons"><div>'+tab('westbound')+tab('eastbound')+'</div>'+
      '<button data-road-hour aria-pressed="'+(!bin)+'">Full hour</button></div>'+
      '<div class="timeLine timeHeader"><span>Travel order</span><small>Timed CTM → trial</small>'+
      '<span>Less time &nbsp; ← &nbsp; 0 &nbsp; → &nbsp; More time</span><b>Change</b></div>'+bars+
      '<div class="timeLine timeTotal"><span>'+labels[dir]+'</span><small>'+amount.format(all.before)+' → '+amount.format(all.after)+
      '</small><span>All road cells in this direction</span><b>'+change(all.total)+'</b></div>'+
      '<p><b>'+current.name+'</b> · Mean through queue on the last 60 m was '+fixed(current.queueBefore)+' → '+fixed(current.queueAfter)+
      ' m. '+eligibility+'</p>'+
      '<div class="timeStory">'+insight(view,dir,bin)+
      (view.id==='continuous'?'<div class="timeButtons">Inspect 13:41:39 westbound '+jump(4,'Plaza')+jump(3,'Essex')+jump(0,'Cranes Roost')+'</div>':'')+'</div>'+
      '<details'+(expanded?' open':'')+'><summary>Which delays were excluded from the accuracy check?</summary>'+
      '<p>All changes are trial minus timed CTM, in vehicle-seconds. Time comes from every occupied cell. Completed delay subtracts free-flow time only for traffic that crossed both gates. '+
      'A trip may finish in a later interval. The last columns split simulated delay by whether a recorded comparison was possible. A dash means there were no such intervals.</p>'+
      '<div class="scroll">'+table(['Intersection','Time · final 60 m','Time · link','Completed delay','In scored intervals','In excluded intervals','Scored / total'],sites.map(part).concat(totalsRow))+'</div></details>'+
      '<p class="muted">Cross streets · '+change(directions[2].total)+' vehicle-seconds across 13 modeled approaches. Mean queues were unchanged. '+
      'The Renaissance south arm and time waiting outside the mesh are excluded. Values are rounded to two decimals. The download includes both directions and cross streets for all 12 intervals of this trial.</p>';
  }

  function csv(view){
    const out=[['start_utc','start_ny','zone','interval','scenario','retained','intersection','approach_arm','direction',
      'road_before_veh_s','road_trial_veh_s','road_change_veh_s','final_60m_change_veh_s','has_link','link_change_veh_s',
      'completed_delay_change_veh_s','delay_scored','delay_exclusions','delay_abs_error_change_s_per_vehicle',
      'linked_tracks','downstream_detections','mean_queue_before_m','mean_queue_trial_m']];
    for(const r of view.rows){
      const d=new Date(r.at*1000);
      const f=Object.fromEntries(day.formatToParts(d).map(x=>[x.type,x.value]));
      out.push([d.toISOString(),[f.year,f.month,f.day].join('-')+' '+time(r.at),zone,r.bin,view.id,'timed',r.name,r.arm,r.dir,
        r.before,r.after,r.total,r.gate,r.link,r.link?r.upstream:null,r.delay,!!r.pairs,r.why,r.error,r.linked,r.stop,r.queueBefore,r.queueAfter]);
    }
    const escape=x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"';
    return out.map(v=>v.map(escape).join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,select,render,csv};
})();
if(typeof module!=='undefined')module.exports=RoadTime;
