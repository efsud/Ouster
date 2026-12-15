/* November 24, Plaza WB. Observed time is a lower bound on physical
 * occupancy only for a common population and comparable spatial gates.
 * No new measured paths or CTM scores are made here. */
'use strict';
const PlazaCells=(()=>{
  const {time,num,table,row}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const names={timed:'Timed CTM',yellow:'Yellow only',continuous:'Assumed green',
    ramp1:'3.42 s release',ramp2:'6.84 s release'};
  const positions=['Upstream','Middle','Nearest the signal'];
  const sum=a=>a.reduce((s,x)=>s+x,0);
  const tolerance=1e-7;
  const pretty=x=>x.toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:1});
  const key=(a,b)=>a+'-'+b;
  const own=(m,k)=>Object.prototype.hasOwnProperty.call(m,k);
  function test(ok){if(!ok)throw Error('Inconsistent November Plaza cells');}
  function near(a,b){test(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<tolerance);}
  function adapt(raw,west,mesh,clock,discharge){
    const p=west.periods.nov,bySpan=new Map(),{flags,tags,cells}=raw;
    test(raw.version===1&&raw.start===p.start&&raw.windows.length===78&&cells.length===3);
    const rows=p.rows.filter(r=>r.i===4&&r.direction==='westbound');
    test(rows.length===12&&tags.rows.length===12&&flags.length===12);
    cells.forEach((c,i)=>{
      const m=mesh.cells[c.id];
      test(c.id===132+i&&m.inside&&m.approach==='4E'&&m.group==='shared');
      test(c.lanes===5&&c.dx===20&&c.start===-70+20*i&&c.end===c.start+c.dx);
      for(const k of ['id','lanes','dx','start','end'])test(m[k]===c[k]);
    });
    rows.forEach((r,j)=>{
      const t=tags.rows[j],f=flags[j];
      test(r.bin===j+1&&r.bin===t.bin&&r.start===t.start&&r.start===p.start+300*j);
      near(r.ref.delay,t.observed);near(r.timed.trips,t.trips);near(r.timed.delay,t.timed);
      test(r.ref.n===t.n&&t.n>0&&t.low<=t.high&&t.timed>=t.low-tolerance&&t.timed<=t.high+tolerance);
      test(t.fifo>=t.low-tolerance&&t.fifo<=t.high+tolerance);
      near(t.distance,Math.max(0,t.low-t.observed,t.observed-t.high));
      test(JSON.stringify(r.reasons.delay)===JSON.stringify(f.reasons)&&JSON.stringify(f.reasons)===JSON.stringify(t.reasons));
      test([f.step,f.gap,f.adjusted].every(k=>typeof k==='boolean'));
    });
    for(const [name,start,end] of [['early',0,6],['later',6,12],['full',0,12]]){
      const part=tags.rows.slice(start,end).filter(r=>!r.reasons.length),s=tags[name];
      test(part.length===s.n&&s.n>0);
      for(const field of ['timed','fifo']){
        near(s[field],sum(part.map(r=>Math.abs(r[field]-r.observed)))/s.n);
        test(s[field]>=s.jointMin-tolerance&&s[field]<=s.jointMax+tolerance);
      }
      near(s.marginal,sum(part.map(r=>r.distance))/s.n);
      test(s.jointMin>=s.marginal-tolerance);
    }
    const density={timed:p.density.timed};
    for(const t of clock?.trials||[])density[t.mode]=t.density.timed;
    for(const t of discharge?.trials||[])density['ramp'+t.periods]=t.density.timed;
    for(const w of raw.windows){
      const {first,last}=w,k=key(first,last);
      test(Number.isInteger(first)&&Number.isInteger(last)&&1<=first&&first<=last&&last<=12&&!bySpan.has(k));
      const counts=flags.slice(first-1,last);
      test(w.scored===counts.filter(f=>!f.reasons.length).length&&w.flagged===counts.filter(f=>f.step||f.gap||f.adjusted).length);
      test(w.n===sum(rows.slice(first-1,last).map(r=>r.ref.n))&&w.throughN>=0&&w.throughN<=w.n);
      test(Number.isInteger(w.crossBin)&&w.crossBin>=0&&w.crossBin<=w.n);
      for(const [i,c] of cells.entries()){
        test(w.minimum[i]+tolerance>=Math.max(w.contained[i],w.through[i])&&Math.min(w.contained[i],w.through[i])>=-tolerance);
        test(Number.isFinite(w.minimum[i]));
        if(!w.crossBin||first===1)near(w.minimum[i],w.contained[i]);
        for(const name of Object.keys(names)){
          const v=w.simulated[name][i];
          test(Number.isFinite(v)&&v>=0);
          if(own(density,name)){
            const bands=density[name].slice(first-1,last);
            near(v,sum(bands.map(b=>b[c.id]*c.dx*c.lanes*300/1000)));
          }
        }
      }
      bySpan.set(k,w);
    }
    for(const w of raw.windows)for(let i=0;i<3;i++){
      const singles=rows.slice(w.first-1,w.last).map(r=>bySpan.get(key(r.bin,r.bin)));
      for(const k of ['minimum','contained','through'])test(w[k][i]+tolerance>=sum(singles.map(b=>b[k][i])));
      for(const k of Object.keys(names))near(w.simulated[k][i],sum(singles.map(b=>b.simulated[k][i])));
    }
    return {start:p.start,flags,tags,cells,bySpan};
  }

  const span=(study,bin)=>study.bySpan.get(bin?key(bin,bin):'1-12');
  const stamp=(study,w)=>time(study.start+300*(w.first-1))+'–'+time(study.start+300*w.last);
  const length=c=>-c.start+' → '+(-c.end)+' m';
  function condition(w,i,model){
    const d=w.minimum[i]-w.simulated[model][i];
    return d>tolerance?'<b class="bad">'+pretty(d)+' below observed minimum</b>':'<span>Inconclusive</span>';
  }
  function diagram(study,w,model,focus){
    const limit=Math.max(1,...w.minimum,...w.simulated[model]);
    const bar=(v,cls)=>'<i class="'+cls+'" style="width:'+num(100*v/limit,3)+'%"></i>';
    return '<div class="cellBands">'+[2,1,0].map(i=>{
      const c=study.cells[i],low=w.minimum[i],v=w.simulated[model][i];
      return '<button type="button" data-plaza-locate="'+c.id+'" aria-pressed="'+(c.id===focus)+'">'+
        '<strong>'+positions[i]+'</strong> <span>'+length(c)+'</span>'+
        '<span class="cellMeasure">'+bar(low,'measuredFloor')+'<b>'+pretty(low)+'</b></span>'+
        '<span class="cellMeasure">'+bar(v,'simulatedTime')+'<b>'+pretty(v)+'</b></span>'+
        '<span class="cellResult">'+condition(w,i,model)+'</span><span class="cellGo">Locate on map ↗</span></button>';
    }).join('')+'</div>';
  }
  function explain(study,model,bin,open){
    const targets=['1-6','7-12','8-9','11-11','1-12'];
    const comparisons=targets.map(k=>{
      const w=study.bySpan.get(k),v=w.simulated[model][1],short=w.minimum[1]-v;
      return row([stamp(study,w),w.scored+' / '+(w.last-w.first+1),w.flagged,w.n,pretty(w.contained[1]),
        pretty(w.minimum[1]),pretty(v),short>tolerance?num(short/w.n,3):'—']);
    });
    const tags=study.tags,timing=tags.rows.map(t=>row([
      '<button data-plaza-interval="'+t.bin+'">'+time(t.start)+'</button>',t.n,num(t.observed,3),num(t.timed,3),
      num(t.low,3)+' – '+num(t.high,3),num(t.fifo,3),t.reasons.join(' · ')||'Scored'
    ],bin===t.bin?'current':''));
    const a=tags.full;
    return '<details'+(open?' open':'')+'><summary>Check clock flags, partial crossings and travel-time order</summary>'+
      '<h3>Middle cell · 50 to 30 m upstream</h3>'+
      '<p>Both halves and the two uninterrupted periods with eligible delay and no flagged interval are shown. The contained groups omit any group that may have entered before the window. The minimum also counts time that must fall inside the window. A larger window can capture more of a crossing.</p>'+
      '<div class="scroll">'+table(['New York','Scored','Flagged','Paths','Contained','Minimum',names[model],'Gap / path (s)'],comparisons)+'</div>'+
      '<p class="muted">Gap per path divides a positive shortfall by all measured paths completing in that window. With paths and windows held fixed, at least this much average overstatement would be needed to remove it. A dash means this check is inconclusive.</p>'+
      '<h3>Could the order of completions explain the delay?</h3>'+
      '<p>The timed CTM has '+num(a.timed,3)+' s/vehicle of mean absolute error on '+a.n+' intervals. Even the best assignment of its existing one-second entries to its existing completions leaves at least <b>'+num(a.jointMin,3)+' s/vehicle</b>. '+
      'First in, first out (FIFO) gives '+num(a.fifo,3)+'. Neither diagnostic changes the model.</p>'+
      '<p class="muted">These 60 m delays always refer to the timed CTM, independently of the selected scenario. Each row allows any order after three model steps, even across movements. Individual row limits need not be attainable together. The joint minimum enforces one assignment for the hour.</p>'+
      '<div class="scroll">'+table(['Start · NY','Paths','Measured','Timed CTM','Possible delay (s/veh)','FIFO','Original status'],timing)+'</div></details>';
  }
  function render(study,model,bin,focus,open){
    const w=span(study,bin);
    const flags=study.flags.slice(w.first-1,w.last);
    const why=bin?flags[0].reasons.join(' · '):'';
    const audit=why?'Unscored · '+why:bin?'Scored for delay':w.scored+' of '+flags.length+' intervals scored for delay';
    const inHour=study.bySpan.get('1-12'),middle=inHour.minimum[1]-inHour.simulated[model][1];
    return '<div class="row"><h2>Where does westbound traffic spend time at Plaza?</h2>'+
      '<button data-plaza-csv>Export cell checks · CSV</button></div>'+
      '<p><b>Nov 24 · '+stamp(study,w)+' America/New_York</b> · '+w.n+' complete paths · '+audit+' · '+w.flagged+' '+(w.flagged===1?'interval':'intervals')+' with clock or delivery flags.</p>'+
      '<p>Each bar shows total time inside a 20 m section. The recorded paths cover only part of the traffic. If their time alone exceeds the entire simulation, the two accounts cannot both describe exactly the same crossings.</p>'+
      '<div class="cellKey"><b>Westbound toward signal</b><span><i class="measuredFloor"></i>Observed minimum</span>'+
      '<span><i class="simulatedTime"></i>'+names[model]+'</span><span>Vehicle-seconds</span></div>'+
      diagram(study,w,model,focus)+
      '<p class="muted">The three locations are approximate. A tracking change, a time error, a different vehicle mix or an inaccurate gate could affect the comparison. A higher model bar cannot establish agreement or excess.</p>'+
      (middle>tolerance?'<p>Full-hour shortfall for '+names[model]+' is <b>'+pretty(middle)+' vehicle-seconds</b> in the middle cell. Even the '+inHour.throughN+' paths classified as through traffic account for '+pretty(inHour.through[1])+' vehicle-seconds there.</p>':'')+
      '<div class="cellChoices"><button data-plaza-interval="0">Full hour</button><button data-plaza-interval="4">13:31 · Early wait</button>'+
      '<button data-plaza-interval="6">13:41 · Signal gap</button><button data-plaza-interval="8">13:51 · No clock flags</button></div>'+
      explain(study,model,bin,open);
  }
  function csv(study){
    const rows=[['date_ny','first_bin','last_bin','window_ny','zone','start_utc','end_utc_exclusive','site','direction','scenario',
      'cell_id','gate_from_m','gate_to_m','paths_completed','through_paths','cross_bin_paths','delay_scored_intervals',
      'flagged_intervals','delivery_gap_bins','step_bins','adjusted_bins','original_exclusions','contained_vehicle_s',
      'minimum_vehicle_s','through_minimum_vehicle_s','simulated_vehicle_s','minimum_minus_simulated_vehicle_s',
      'shortfall_s_per_completed_path','measured_60m_s_veh','timed_60m_s_veh','timed_order_low','timed_order_high','timed_fifo']];
    const utc=j=>new Date(1000*(study.start+300*j)).toISOString();
    for(const w of study.bySpan.values()){
      const flags=study.flags.slice(w.first-1,w.last);
      const marked=k=>flags.flatMap((f,i)=>f[k]?[w.first+i]:[]).join(' | ');
      const why=flags.flatMap((f,i)=>f.reasons.map(r=>(w.first+i)+' '+r)).join(' | ');
      for(const model of Object.keys(names))for(const [i,c] of study.cells.entries()){
        const v=w.simulated[model][i],d=w.minimum[i]-v;
        const t=model==='timed'&&w.first===w.last?study.tags.rows[w.first-1]:null;
        rows.push(['2026-11-24',w.first,w.last,stamp(study,w),'America/New_York',utc(w.first-1),utc(w.last),
          'Plaza Entrance','westbound',names[model],c.id,-c.start,-c.end,w.n,w.throughN,w.crossBin,w.scored,w.flagged,
          marked('gap'),marked('step'),marked('adjusted'),why,w.contained[i],w.minimum[i],w.through[i],v,d,
          d>tolerance?d/w.n:null,t?.observed,t?.timed,t?.low,t?.high,t?.fifo]);
      }
    }
    return rows.map(r=>r.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv,span,names,length};
})();
if(typeof module!=='undefined')module.exports=PlazaCells;
