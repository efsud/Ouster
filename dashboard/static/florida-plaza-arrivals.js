/* November Plaza WB boundary diagnostic. Keep the Palm supply bound
 * specific to the timed replay and separate from any delay correction. */
'use strict';
const PlazaArrivals=(()=>{
  const {names}=typeof module!=='undefined'?require('./florida-plaza-cells.js'):PlazaCells;
  const {num,time,table,row}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const sum=a=>a.reduce((s,v)=>s+v,0);
  const eps=1e-7,key=(i,j)=>i+'-'+j;
  const stamp=(p,k)=>time(p.start+300*k);
  function check(ok){if(!ok)throw Error('Inconsistent November Plaza arrival limits');}
  function near(x,y){check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<eps);}
  function adapt(raw,study,west,mesh){
    const {cases,upstream,flags,windows}=raw,spans=new Map();
    check(raw.version===1&&raw.start===study.start&&raw.start===west.periods.nov.start);
    check(JSON.stringify(flags)===JSON.stringify(study.flags)&&windows.length===78);
    check(Object.keys(names).length===cases.length&&upstream.bins.length===12);
    const link=mesh.cells.filter(c=>c.approach==='4E'&&!c.inside);
    check(link.length===upstream.steps&&link.length===7);
    near(upstream.length,sum(link.map(c=>c.dx)));
    near(upstream.storage,sum(link.map(c=>c.storage)));
    near(raw.space,sum(study.cells.map(c=>mesh.cells[c.id].storage)));
    near(raw.rate,link[0].capacity);
    const rows=west.periods.nov.rows.filter(r=>r.i===4&&r.direction==='westbound');
    check(rows.length===12);
    for(const [i,c] of cases.entries()){
      check(c.name===Object.keys(names)[i]&&c.bins.length===12);
      for(const [j,b] of c.bins.entries()){
        check(b.measured===rows[j].ref.count&&b.measured>0&&b.entered>0&&b.left>0);
        if(!i)near(b.entered,rows[j].timed.count);
        if(j)near(b.begin,c.bins[j-1].end);
        near(b.begin+b.entered-b.left,b.end);
        check(b.begin>=-eps&&b.end>=-eps&&b.begin<=raw.space+eps&&b.end<=raw.space+eps);
        near(b.time,sum(study.bySpan.get(key(j+1,j+1)).simulated[c.name]));
        check(b.anyArea[0]<=b.time+eps&&b.time<=b.anyArea[1]+eps);
        near(b.continuousLead[1],b.modelMean-b.measuredFirst);
        near(b.continuousLead[0],b.continuousLead[1]-5);
        near(b.slotLead[0],b.continuousLead[0]+1);near(b.slotLead[1],b.continuousLead[1]);
        check(b.minimumMoved>=-eps&&b.minimumMoved<=b.difference+eps&&b.difference<=b.entered+eps);
        check((b.exactArea===null)===(b.minimumMoved>eps));
        check(b.pipeline.mass+eps>=b.shortage.mass&&b.pipeline.mass<=b.minimumMoved+eps);
        if(i)continue;
        const u=upstream.bins[j];
        if(j)near(u.begin,upstream.bins[j-1].end);
        near(u.begin+u.fromPalm+u.fromSide-b.entered,u.end);
        check(u.anyArea[0]<=b.time+eps&&b.time<=u.anyArea[1]+eps&&u.anyArea[1]<=u.looseCeiling+eps);
        check(u.instant.mass<=u.fast.mass+eps&&u.fast.mass<=u.minimumMoved+eps);
        check(u.minimumMoved+eps>=b.minimumMoved&&u.minimumMoved<=b.difference+eps);
      }
    }
    for(const w of windows){
      const k=key(w.first,w.last),base=study.bySpan.get(k);
      check(base&&!spans.has(k)&&['n','flagged','scored'].every(v=>w[v]===base[v]));
      near(w.separate,sum(base.minimum));
      check(w.floor>=Math.max(w.joint,w.separate)-eps);
      for(const c of cases){
        const blocks=c.bins.slice(w.first-1,w.last),r=w.cases[c.name];
        near(r.area,sum(base.simulated[c.name]));
        near(r.deficit,Math.max(0,w.floor-r.area));
        for(const f of ['entered','left','minimumMoved','difference'])near(r[f],sum(blocks.map(b=>b[f])));
        near(r.earlierBy,r.deficit/r.entered);near(r.laterBy,r.deficit/r.left);
        near(r.addStock,r.deficit/(300*blocks.length));
        check(r.incompatible===blocks.filter(b=>b.exactArea===null).length);
        for(const i of [0,1])near(r.continuousLead[i],sum(blocks.map(b=>b.entered*b.continuousLead[i]))/r.entered);
      }
      const u=w.upstream,slice=upstream.bins.slice(w.first-1,w.last);
      near(u.maxArea,sum(slice.map(b=>b.anyArea[1])));
      near(u.minimumMoved,sum(slice.map(b=>b.minimumMoved)));
      near(u.looseCeiling,sum(slice.map(b=>b.looseCeiling)));
      near(u.deficit,Math.max(0,w.floor-u.maxArea));
      near(u.maxAdvance,(u.maxArea-w.cases.timed.area)/w.cases.timed.entered);
      spans.set(k,w);
    }
    for(const w of windows){
      const parts=rows.slice(w.first-1,w.last).map(r=>spans.get(key(r.bin,r.bin)));
      check(w.floor+eps>=sum(parts.map(b=>b.floor)));
      if(w.first===1)near(w.floor,w.separate);
    }
    return {start:raw.start,cases,flags,spans,upstream};
  }

  function lead([lo,hi]){
    if(lo>0)return num(lo,1)+'–'+num(hi,1)+' s earlier';
    if(hi<0)return num(-hi,1)+'–'+num(-lo,1)+' s later';
    return 'up to '+num(-lo,1)+' s later or '+num(hi,1)+' s earlier';
  }
  function bars(w,model){
    const values=[['Observed minimum',w.floor,'measuredFloor'],[names[model],w.cases[model].area,'simulatedTime']];
    if(model==='timed')values.push(['Optimistic ceiling',w.upstream.maxArea,'supplyCeiling']);
    const limit=Math.max(...values.map(r=>r[1]),1);
    return '<div class="supplyBars">'+values.map(([label,value,color])=>
      '<div><span>'+label+'</span><span><i class="'+color+'" style="width:'+num(100*value/limit,3)+'%"></i></span>'+
      '<b>'+num(value)+'</b></div>').join('')+'</div>';
  }
  function finding(w,model){
    const r=w.cases[model],u=w.upstream;
    if(r.deficit<=eps)return 'The simulated total covers the observed minimum. The timing of individual arrivals or the time spent in each cell could still differ.';
    const text='The observed paths alone need <b>'+num(r.deficit)+' more vehicle-seconds</b> than the entire simulation. Redistributing time among the three cells cannot supply that difference.';
    if(model!=='timed')return text;
    return text+' With departures fixed, admissions would have to average at least <b>'+num(r.earlierBy)+
      ' s earlier</b>. The simulated flow from Palm Springs allows at most <b>'+num(u.maxAdvance)+' s</b>. '+
      (u.deficit>eps?'Even that leaves <b class="bad">'+num(u.deficit)+' vehicle-seconds missing</b>.':
       'This limit alone cannot rule out a change in arrival timing.');
  }
  function render(study,model,bin){
    const w=study.spans.get(bin?key(bin,bin):'1-12'),r=w.cases[model],timed=model==='timed';
    const blocks=study.cases.find(c=>c.name===model).bins;
    const link=study.upstream,period=w.last-w.first+1;
    const cursor=(i,label)=>'<button data-arrival-interval="'+i+'">'+label+'</button>';
    const issues=f=>[f.gap?'delivery gap':'',f.adjusted?'adjusted time':'',f.step?'clock step':''].filter(Boolean);
    const lines=blocks.map((b,i)=>{
      const h=study.spans.get(key(i+1,i+1)),f=study.flags[i];
      const status=f.reasons.length?'Excluded · '+f.reasons.join(' · '):'Scored';
      const why=issues(f);
      const cells=[cursor(i+1,stamp(study,i)),b.measured,num(b.entered),lead(b.continuousLead),
        num(h.floor),num(b.time)];
      if(timed)cells.push(h.upstream.deficit>eps?'<b class="bad">'+num(h.upstream.maxArea)+'</b>':num(h.upstream.maxArea));
      return row([...cells,num(timed?h.upstream.minimumMoved:b.minimumMoved),[status,...why].join(' · ')],i+1===bin?'current':'');
    });
    const limit=timed?'The ceiling gives traffic every advantage over the seven cells leading to Plaza. It holds the simulated five-second releases from Palm Springs, including turns, and one-second exits from Plaza fixed.':
      'Only the timed CTM has an archived breakdown of inflows from Palm Springs. The ceiling and the upstream timing test are unavailable for this scenario.';
    const moved=timed?w.upstream.minimumMoved:r.minimumMoved;
    const c=study.flags.slice(w.first-1,w.last);
    const flags=bin?(c[0].reasons.length?'Excluded from delay · '+c[0].reasons.join(' · '):'Scored for delay'):
      w.scored+' of '+period+' intervals scored for delay';
    const warnings=bin?issues(c[0]).join(' · '):w.flagged+' intervals with timing flags';
    return '<div class="row"><h3>Time between the 70 m and 10 m gates</h3><button data-arrival-csv>Export timing limits · CSV</button></div>'+
      '<p><b>Nov 24 · '+stamp(study,w.first-1)+'–'+stamp(study,w.last)+' America/New_York</b> · '+flags+
      ' · '+(warnings||'No timing flags')+'</p>'+
      '<div class="supplyFigure"><div><b>Vehicle-seconds · '+w.n+' complete paths observed</b>'+bars(w,model)+'</div><p>'+finding(w,model)+'</p></div>'+
      '<p class="muted">'+limit+' Both the model and the recorded minimum depend on the gate locations, timing and traffic sample.</p>'+
      '<div class="cellChoices">'+cursor(0,'Full hour')+cursor(4,'13:31 · Early arrivals')+cursor(5,'13:36 · Later arrivals')+cursor(8,'13:51 · No clock flags')+'<a href="#overview">Back to map ↑</a></div>'+
      '<h3>Could the model use the recorded arrival pattern?</h3>'+
      '<p>Group all recorded upstream entries into five-second blocks. Keep their shares but scale each five-minute total to the model. The recorded mean arrival is <b>'+lead(r.continuousLead)+
      '</b> than the simulated mean'+(period>1?' after weighting by simulated entries':'')+'. The range allows any time inside each block.</p>'+
      '<p>With Plaza departures fixed'+(timed?' and the Palm Springs supply limit applied':'')+', at least <b>'+num(moved)+' of '+num(r.entered)+
      ' vehicle equivalents ('+num(100*moved/r.entered,1)+'%)</b> would have to change five-second blocks. This measures timing conflict. It does not count mismatched vehicles or change CTM inputs.</p>'+
      '<div class="scroll" tabindex="0" role="region" aria-label="Arrival timing and delay status by interval">'+table(['Start · NY','Entries seen','CTM entries','Arrival vs CTM','Observed min','CTM time',...(timed?['Ceiling']:[]),'Min moved','Delay status and timing'],lines)+'</div>'+
      '<p class="muted">Time totals are vehicle-seconds. The arrival comparison uses all upstream entries. The minimum time uses only complete paths, grouped by completion. Different windows can capture different portions of those paths. A timing flag calls for caution. An unflagged clock can still be misaligned.</p>';
  }

  function csv(study){
    const records=[['date_ny','site','direction','scenario','first_bin','last_bin','start_ny','end_ny','time_zone','start_utc','end_utc_exclusive',
      'completed_paths','delay_scored_intervals','flagged_intervals','delivery_gap_bins','clock_step_bins','adjusted_bins','exclusions',
      'upstream_entries_observed','entries_ctm','service_ctm','observed_min_vehicle_s','ctm_vehicle_s','shortfall_vehicle_s',
      'earlier_admission_needed_s','later_exit_needed_s','additional_opening_stock_needed','observed_earlier_min_s','observed_earlier_max_s',
      'incompatible_bins_at_fixed_exits','min_moved_fixed_exits','ctm_to_normalized_observed_half_l1',
      'min_moved_with_palm','max_area_with_palm_vehicle_s','max_mean_advance_with_palm_s','remaining_shortfall_vehicle_s',
      'loose_ceiling_vehicle_s','palm_through','palm_side','instant_supply_gap','instant_gap_second','exit_supply_gap','exit_gap_second']];
    const utc=k=>new Date((study.start+300*k)*1000).toISOString();
    for(const w of study.spans.values()){
      const a=w.first-1,b=w.last,flags=study.flags.slice(a,b);
      const marked=k=>flags.flatMap((f,i)=>f[k]?[a+i+1]:[]).join('|');
      const why=flags.flatMap((f,i)=>f.reasons.map(r=>(a+i+1)+' '+r)).join('|');
      for(const trial of study.cases){
        const r=w.cases[trial.name],u=trial.name==='timed'?w.upstream:null;
        const s=u&&b===a+1?study.upstream.bins[a]:null;
        const y=b===a+1?trial.bins[a].shortage:null;
        records.push(['2026-11-24','Plaza Entrance','westbound',names[trial.name],a+1,b,stamp(study,a),stamp(study,b),
          'America/New_York',utc(a),utc(b),w.n,w.scored,w.flagged,marked('gap'),marked('step'),marked('adjusted'),why,
          sum(trial.bins.slice(a,b).map(t=>t.measured)),r.entered,r.left,w.floor,r.area,r.deficit,
          r.earlierBy,r.laterBy,r.addStock,...r.continuousLead,r.incompatible,r.minimumMoved,r.difference,
          u?.minimumMoved,u?.maxArea,u?.maxAdvance,u?.deficit,u?.looseCeiling,s?.fromPalm,s?.fromSide,
          s?.instant.mass,s?.instant.second,y?.mass,y?.second]);
      }
    }
    return records.map(r=>r.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv};
})();
if(typeof module!=='undefined')module.exports=PlazaArrivals;
