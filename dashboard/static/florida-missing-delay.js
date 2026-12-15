/* November sensitivity only. An unknown observation is the same for both
 * predictions. Its contribution to the change in absolute error is bounded
 * by the distance between the predictions, regardless of that observation. */
'use strict';
const MissingDelay=(()=>{
  const {time,table,row,num}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const {values,tolerance}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const scenarios=['all','sampled','pairs'],windows=['Hour','First 30 min','Last 30 min'];
  const directions=['westbound','eastbound'];
  const zone='America/New_York';
  const weak='weak two-gate visibility';
  function check(value){if(!value)throw Error('Inconsistent November missing-data check');}
  function near(a,b){check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7);}
  const hasClockIssue=g=>g.gap||g.adjusted||g.step;
  const count=v=>Number.isInteger(v)&&v>=0;
  function verify(g,r,mesh,mode){
    for(const k of ['i','direction','bin','start'])check(g[k]===r[k]);
    const east=g.direction==='eastbound',key=g.i+(east?'W':'E');
    const inside=mesh.cells.filter(c=>c.inside&&c.approach===key);
    check(inside.length>0&&g.strip===(east?'legacy':'road'));
    near(g.storage,inside.reduce((s,c)=>s+c.storage,0));
    check(g.mean===r.ref.delay&&g.complete===r.ref.n&&g.exits===r.ref.stop&&g.complete>0);
    check(g.complete<=g.exits&&JSON.stringify(g.reasons)===JSON.stringify(r.reasons.delay));
    check([g.entries,g.pairEntries,g.receiptComplete,g.receiptExits,g.receiptSeconds].every(count));
    check(g.receiptSeconds<=300&&g.receiptExits>=g.receiptComplete&&Number.isFinite(g.receiptMean));
    check([g.step,g.gap,g.adjusted].every(v=>typeof v==='boolean'));
    const models=g[mode],{before,after,cases}=models;
    check(before===r.phase.delay&&after===r.timed.delay);
    check(g.reasons.includes(weak)===(2*g.complete<g.exits));
    if(!g.reasons.includes(weak)){check(Object.keys(cases).length===0);return;}
    check(Object.keys(cases).length===3);
    const caps=[g.exits,g.entries+g.storage,g.pairEntries+g.storage];
    for(const [j,k] of scenarios.entries()){
      const v=cases[k],n=g.complete,extra=Math.min(g.exits,caps[j])-n;
      check(v&&extra>0);
      near(v.k,extra);near(v.outside,g.exits-n-extra);
      if(Math.abs(before-after)<=tolerance){check(v.status==='no change'&&['baseline','tie','trial','closer'].every(k=>v[k]===undefined));continue;}
      check(v.status==='conditional'&&v.closer===(before<after?'above':'below'));
      const average=m=>(n*g.mean+extra*m)/(n+extra);
      near(average(v.baseline),before);near(average(v.trial),after);near(average(v.tie),(before+after)/2);
    }
  }
  function adapt(raw,clock,mesh){
    check(raw.version===1&&raw.start===clock.start&&raw.rows.length===168);
    const studies=new Map();
    for(const t of clock.trials){
      const rows=t.rows.map((r,j)=>{
        const g=raw.rows[j];
        verify(g,r,mesh,t.mode);
        return {g,r,m:g[t.mode]};
      });
      check(rows.length===168&&new Set(rows.map(({r})=>[r.i,r.direction,r.bin].join())).size===168);
      studies.set(t,{mode:t.mode,names:clock.sites,rows});
    }
    return studies;
  }

  // No boundary inputs, interpolated values or reassignment of the score mask.
  function effect(r,metric){
    if(metric==='count'&&r.boundary)return null;
    const v=values(r,metric,'full');
    check(Number.isFinite(v.x)&&Number.isFinite(v.y));
    return {change:v.change,radius:v.change===null?Math.abs(v.y-v.x):0};
  }
  function bounds(rows,metric){
    let n=0,known=0,uncertain=0,total=0;
    for(const {r} of rows){
      const part=effect(r,metric);
      if(!part)continue;
      total++;
      if(part.change===null)uncertain+=part.radius;
      else{known+=part.change;n++;}
    }
    if(!total)return null;
    return {total,n,known,uncertain,paired:n?known/n:null,
      low:(known-uncertain)/total,high:(known+uncertain)/total};
  }
  function scopes(t){
    const out=[];
    const add=(label,metric,d,i)=>{
      const rows=t.rows.filter(({g})=>(!d||d===g.direction)&&(i==null||i===g.i));
      const parts=[rows,rows.filter(x=>x.g.bin<=6),rows.filter(x=>x.g.bin>6)].map(xs=>bounds(xs,metric));
      if(parts[0])out.push({label,metric,d,i,parts});
    };
    add('Corridor delay','delay');
    for(const d of directions)add((d==='westbound'?'WB':'EB')+' delay','delay',d);
    for(const d of directions)add((d==='westbound'?'WB':'EB')+' entries','count',d);
    t.names.forEach((name,i)=>{
      for(const d of directions)for(const metric of ['delay','count'])
        add(name+(d==='westbound'?' WB':' EB')+(metric==='count'?' entries':' delay'),metric,d,i);
    });
    return out;
  }

  const signed=v=>Math.abs(v)<tolerance?'0':(v<0?'−':'+')+
    (Math.abs(v)<.0001?Math.abs(v).toExponential(1):Math.abs(v).toFixed(4));
  function band(b){
    const cls=b.high< -tolerance?'ok':b.low>tolerance?'bad':'';
    return '<td class="'+cls+'">'+signed(b.low)+' to '+signed(b.high)+'</td>';
  }
  function overview(summary,site,dir,open){
    const selected=s=>s.i===site&&s.d===dir;
    const all=summary.filter(s=>s.i==null||selected(s)||(s.i===4&&s.d==='westbound'&&s.metric==='delay'));
    const body=all.map(s=>{
      const b=s.parts[0];
      return '<tr'+(selected(s)?' class="current"':'')+'><td>'+s.label+'</td><td>'+b.n+' / '+b.total+
        '</td><td>'+(b.n?signed(b.paired):'—')+'</td>'+s.parts.map(band).join('')+'</tr>';
    });
    return '<details'+(open?' open':'')+'><summary>Could the excluded intervals reverse the result?</summary>'+
      '<p>For two fixed predictions, the difference between their absolute errors can never exceed their distance apart. We keep every scored observation fixed and allow any common reference value for each excluded interval.</p>'+
      '<div class="scroll">'+table(['Scope','Scored / total','Scored change · hour','Possible change · hour','First 30 min','Last 30 min'],body)+'</div>'+
      '<p class="muted">Assumption minus timed CTM. Negative means smaller absolute error. Ranges crossing zero leave the sign open. Delay uses seconds per vehicle and entries use vehicles per five minutes. Input counts are omitted. The ranges give every eligible or excluded comparison one vote. They are mathematical limits, without changing any score.</p>'+
      '<button data-missing-bands>Export ranges · CSV</button></details>';
  }
  function detail(x,t){
    const {g,m}=x;
    const who=t.names[g.i]+' '+g.direction+' · '+time(g.start);
    const start='<h3>'+who+'</h3>';
    if(!g.reasons.includes(weak))return start+'<p>'+(g.reasons.length?'Excluded for '+g.reasons.join(', ')+'.':'The original delay comparison is scored.')+
      ' The missing-track test applies only when fewer than half the downstream detections have complete tracks.</p>';
    const caseSet=m.cases,all=caseSet.all;
    const flags=[g.gap?'delivery pause':'',g.adjusted?'delivery correction window':'',g.step?'sensor time step outside the accepted range':''].filter(Boolean);
    const sample='<p><b>Unscored.</b> '+g.complete+' of '+g.exits+' downstream detections have a measured 60 m path. Those paths averaged '+
      num(g.mean,3)+' s/vehicle of delay. The timed CTM gives '+num(m.before,3)+' and the assumption gives '+num(m.after,3)+'.</p>';
    const clock='<p class="muted">Clock checks · '+(flags.length?flags.join(', '):'No recorded clock flag for this interval')+
      '. Before the receipt-time adjustment, '+g.receiptComplete+' of '+g.receiptExits+' paths were complete ('+num(g.receiptMean,3)+
      ' s/vehicle, '+g.receiptSeconds+' covered seconds). The comparison uses the existing corrected time bins.</p>';
    if(all.status!=='conditional')return start+sample+'<p>Both models give the same mean delay within numerical tolerance. There is no threshold to estimate.</p>'+clock;
    const labels=['Every downstream detection','Sampled entries + storage','Frame-pair entries + storage'];
    const body=scenarios.map((k,j)=>{
      const z=caseSet[k];
      return row([labels[j],'<b>'+num(z.tie)+'</b>',num(z.k,1),num(z.outside,1),num(z.baseline),num(z.trial)]);
    });
    const limit=Math.min(caseSet.sampled.outside,caseSet.pairs.outside);
    const warning=limit>0?' Even the higher count plus a full starting stock leaves '+num(limit,1)+
      ' downstream detections unexplained in vehicle equivalents.':'';
    const margin=Math.abs(m.before-m.after);
    const tiny=margin<.005?' The predictions differ by less than 0.005 s/vehicle.':'';
    const prefix='<div class="missingStory"><p>If all '+all.k+' incomplete detections traveled the full 60 m, their mean delay would need to be <b>'+
      all.closer+' '+num(all.tie)+' s/vehicle</b> for the assumed green to be closer. The largest possible difference in absolute error is '+
      (margin<.005?margin.toExponential(2):num(margin,3))+' s/vehicle.'+tiny+'</p></div>';
    return start+sample+prefix+
      '<h3>Mean delay required among additional crossings · s/vehicle</h3><div class="scroll">'+
      table(['Hypothesis','Equal error','Additional','Outside sample','Match timed CTM','Match assumed green'],body)+'</div>'+
      '<p>Starting with a full segment allows up to '+num(g.storage,1)+' vehicle equivalents. The two entry measurements are '+g.entries+
      ' sampled and '+g.pairEntries+' from adjacent frames. Each gives a separate ceiling on how many full crossings could end here if that entry count were complete.'+warning+'</p>'+
      '<p class="muted">These are conditional thresholds. Fractional counts reflect model storage. Side entries, missed crossings and changes in tracking ID can invalidate the samples. A negative delay means faster than reference travel. No missing travel time has been assigned.</p>'+clock;
  }
  function render(t,site,dir,bin,open=false){
    const lowVisibility=t.rows.filter(x=>x.g.reasons.includes(weak)).length;
    const active=t.rows.filter(x=>x.m.cases.all?.status==='conditional');
    const sample=t.rows.find(x=>x.g.i===site&&x.g.direction===dir&&x.g.bin===bin);
    const buttons=active.map(({g})=>'<button data-missing-site="'+g.i+'" data-missing-dir="'+g.direction+'" data-missing-bin="'+g.bin+
      '" aria-pressed="'+(g===sample?.g)+'">'+time(g.start)+'</button>');
    const groups=[...new Set(active.map(x=>x.g.i+x.g.direction))].map(key=>{
      const match=g=>g.i+g.direction===key;
      const g=active.find(x=>match(x.g)).g;
      return '<div><b>'+t.names[g.i]+(g.direction==='westbound'?' WB':' EB')+'</b> '+
        '<span>'+buttons.filter((_,i)=>match(active[i].g)).join('')+'</span></div>';
    });
    const guide=active.length?'Of '+lowVisibility+' five-minute comparisons with weak visibility, '+active.length+' have different delay predictions. '+
      active.filter(x=>hasClockIssue(x.g)).length+' have clock or delivery flags. In '+active.filter(x=>Math.abs(x.m.after-x.m.before)<.005).length+
      ' the change is under 0.005 s/vehicle. Choose a time to check how much the missing observations matter.':
      'The yellow-only control leaves the delay predictions unchanged. No missing-track thresholds apply.';
    const summary=scopes(t),key=summary.slice(0,5);
    const robust=active.length&&key[0].parts[0].high<0&&key[1].parts[2].low>0&&
      key.slice(3).every(s=>s.parts[0].low<0&&s.parts[0].high>0);
    return '<div class="row"><h2>How much could the missing tracks matter?</h2><button data-missing-csv>Export interval checks · CSV</button></div>'+
      '<p><b>November 24 · America/New_York</b> · '+guide+'</p>'+
      (robust?'<p class="missingTakeaway">The corridor delay error falls over the hour, even under the least favorable missing values. Westbound delay error still rises in the last half hour. The full-hour count changes could go either way.</p>':'')+
      '<div class="missingJumps">'+groups.join('')+'</div>'+
      (sample?detail(sample,t):'')+overview(summary,site,dir,open);
  }

  const encode=rows=>rows.map(r=>r.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  function ranges(studies){
    const rows=[['assumption','scope','metric','direction','window','scored','total','sum_known_change',
      'max_abs_change_excluded_sum','paired_mae_change','possible_low','possible_high']];
    for(const t of studies.values())for(const s of scopes(t))s.parts.forEach((b,i)=>{
      rows.push([t.mode,s.label,s.metric,s.d,windows[i],b.n,b.total,b.known,b.uncertain,b.paired,b.low,b.high]);
    });
    return encode(rows);
  }
  function csv(studies){
    const fields=['status','k','outside','baseline','tie','trial','closer'];
    const rows=[['assumption','site','direction','bin','start_ny','zone','start_utc','ctm_input_count','count_reasons',
      'recorded_entries','timed_entries','assumption_entries','paired_count_abs_error_change','count_excluded_radius',
      'delay_reasons','complete','downstream','complete_delay_s','timed_delay_s','assumption_delay_s',
      'paired_delay_abs_error_change','delay_excluded_radius_s','matched_strip','sampled_entries','frame_pair_entries',
      'storage','delivery_gap','sensor_step','delivery_adjustment','receipt_complete','receipt_exits','receipt_delay_s','receipt_covered_s',
      ...scenarios.flatMap(k=>fields.map(f=>k+'_'+f))]];
    for(const t of studies.values())for(const {r,g,m} of t.rows){
      const a=effect(r,'count'),b=effect(r,'delay');
      rows.push([t.mode,t.names[g.i],g.direction,g.bin,'2026-11-24 '+time(g.start),zone,new Date(g.start*1000).toISOString(),
        r.boundary,r.reasons.count.join(' | '),r.ref.count,r.phase.count,r.timed.count,a?.change,a?.radius,
        g.reasons.join(' | '),g.complete,g.exits,g.mean,m.before,m.after,b.change,b.radius,g.strip,g.entries,g.pairEntries,
        g.storage,g.gap,g.step,g.adjusted,g.receiptComplete,g.receiptExits,g.receiptMean,g.receiptSeconds,
        ...scenarios.flatMap(k=>fields.map(f=>m.cases[k]?.[f]))]);
    }
    return encode(rows);
  }
  return {adapt,render,csv,ranges,bounds,scopes,effect};
})();
if(typeof module!=='undefined')module.exports=MissingDelay;
