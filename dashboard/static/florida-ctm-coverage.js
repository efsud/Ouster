/* Retrospective coverage check on the two saved physical replays.
 * Standardize the mix of approaches. Never pair vehicles or time slots
 * across dates. Never feed these weights back into calibration or scoring. */
'use strict';
const CtmCoverage=(()=>{
  const dates=['nov','dec'],directions=['westbound','eastbound'];
  const names={east:'Eastbound entries',west:'Westbound entries',delay:'Corridor delay',
    eastDelay:'Eastbound delay',westDelay:'Westbound delay'};
  const keys=Object.keys(names),fmt=x=>Number.isFinite(x)?x.toFixed(3):'—';
  const diffText=x=>Number.isFinite(x)&&x>0?'+'+fmt(x):fmt(x);
  const sum=(a,f)=>a.reduce((s,r)=>s+f(r),0);
  const mean=(v,n)=>n?v/n:null;
  const check=x=>{if(!x)throw Error('Incompatible coverage comparison');};
  const close=(a,b)=>check(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8);
  const direction=d=>d==='eastbound'?'EB':'WB';
  const unit=k=>k==='east'||k==='west'?'veh/5 min':'s/veh';
  function measure(rows,k){
    const bins=[],errors=[];
    for(const r of rows){
      const gate=k==='count'?r.ref.countGate:r.ref;
      const observed=r.ref[k],model=r.timed[k];
      const supported=r.known>=240&&r.ref.covered>=240&&gate.stop>0&&2*gate.n>=gate.stop&&
        (k==='count'?!r.boundary&&observed>0:r.ref.n>=15)&&Number.isFinite(observed)&&Number.isFinite(model);
      check(supported===(r.reasons[k].length===0));
      if(!supported)continue;
      bins.push(r.bin);
      errors.push(Math.abs(model-observed));
    }
    const total=sum(errors,x=>x);
    return {bins,n:bins.length,total,mae:mean(total,bins.length)};
  }
  function summarize(records){
    const rows=records.map(r=>({...r,weight:Math.min(r.nov.n,r.dec.n)}));
    const common=rows.filter(r=>r.weight),weight=sum(common,r=>r.weight);
    const result={rows,weight,shared:common.length};
    for(const day of dates){
      const n=sum(rows,r=>r[day].n);
      const total=sum(rows,r=>r[day].total);
      const held=sum(common,r=>r.weight*r[day].mae);
      const extra=rows.filter(r=>!r.weight&&r[day].n);
      const extraN=sum(extra,r=>r[day].n);
      result[day]={n,mae:mean(total,n),fixed:mean(held,weight),extraN,
        extraMae:mean(sum(extra,r=>r[day].total),extraN),extra:extra.map(r=>r.name+' '+direction(r.dir))};
    }
    for(const r of rows)r.contribution=r.weight?(r.dec.mae-r.nov.mae)*r.weight/weight:null;
    if(weight)close(sum(common,r=>r.contribution),result.dec.fixed-result.nov.fixed);
    // Omit one contributing direction at one intersection at a time.
    // This is a sensitivity range, never a confidence interval.
    for(const r of rows){
      const others=common.filter(a=>a!==r);
      r.without=r.weight&&others.length?
        sum(others,a=>a.weight*(a.dec.mae-a.nov.mae))/(weight-r.weight):null;
    }
    const dropped=common.map(r=>r.without).filter(Number.isFinite);
    if(dropped.length)result.range=[Math.min(...dropped),Math.max(...dropped)];
    return result;
  }
  function adapt(choices){
    const {nov,dec}=choices;
    check(nov.date==='nov'&&dec.date==='dec'&&nov.start<dec.start);
    check(nov.sites.length===7&&new Set(nov.sites).size===7&&nov.sites.every((v,i)=>v===dec.sites[i]));
    const groups=Object.fromEntries(keys.map(k=>[k,[]]));
    for(const [i,name] of nov.sites.entries())for(const dir of directions){
      const count={i,dir,name,k:'count'},delay={i,dir,name,k:'delay'};
      for(const day of dates){
        const base=choices[day].items[0];
        check(base.id==='timed'&&base.mass>=0&&base.mass<1e-6&&base.rows.length===168);
        const rows=base.rows.filter(r=>r.i===i&&r.direction===dir).sort((a,b)=>a.bin-b.bin);
        check(rows.length===12&&rows.every((r,j)=>r.bin===j+1&&r.start===choices[day].start+300*j));
        const boundary=(i===0&&dir==='eastbound')||(i===6&&dir==='westbound');
        check(rows.every(r=>r.boundary===boundary));
        count.input=boundary;
        count[day]=measure(rows,'count');
        delay[day]=measure(rows,'delay');
      }
      const key=dir==='westbound'?'west':'east';
      groups[key].push(count);groups[key+'Delay'].push(delay);groups.delay.push(delay);
    }
    const result=Object.fromEntries(keys.map(k=>[k,summarize(groups[k])]));
    for(const day of dates){
      const saved=choices[day].items[0].results.full.s;
      for(const k of ['west','east','delay']){
        check(saved[k].n===result[k][day].n);
        close(saved[k].mae,result[k][day].mae);
      }
      check(result.delay[day].n===result.eastDelay[day].n+result.westDelay[day].n);
    }
    return result;
  }
  function summary(data){
    return '<div class="mixSummary"><div><b>Full-hour mean absolute error</b><b>All eligible</b><b>Same mix</b></div>'+
      keys.map(k=>{
        const p=data[k],pair=field=>fmt(p.nov[field])+' → '+fmt(p.dec[field]);
        return '<button data-mix="'+k+'" aria-pressed="false"><span>'+names[k]+' <small>'+unit(k)+'</small></span>'+
          '<span>'+pair('mae')+'</span><span>'+pair('fixed')+'</span></button>';
      }).join('')+'</div>';
  }
  function detail(data,key){
    const g=data[key],units=unit(key);
    const cell=(r,day)=>{
      const x=r[day],stamp=day==='nov'?'Nov 24':'Dec 10';
      const text=r.input?'Input':x.n?fmt(x.mae)+' · '+x.n+'/12':'No score';
      const params=new URLSearchParams({mode:'local',date:day,dir:r.dir,metric:r.k,site:r.i,gate:70,bin:0});
      const title=stamp+' · '+r.name+' '+direction(r.dir)+' · '+text+' · Open five-minute observations'+(x.n?' · Scored intervals '+x.bins.join(', '):'');
      const marks=Array.from({length:12},(_,i)=>'<i'+(x.bins.includes(i+1)?' class="used"':'')+'></i>').join('');
      return '<td><a href="?'+params+'#detail" aria-label="'+title+'" title="'+title+'">'+text+
        '<span class="mixMarks" aria-hidden="true">'+marks+'</span></a></td>';
    };
    const rows=g.rows.map(r=>'<tr><th scope="row">'+r.name+' '+direction(r.dir)+'</th>'+dates.map(d=>cell(r,d)).join('')+
      '<td>'+(r.weight||'—')+'</td><td>'+diffText(r.contribution)+'</td></tr>').join('');
    const extra=dates.map(day=>{
      const {extraN,extraMae,extra:sites}=g[day];
      return extraN?' '+(day==='dec'?'Dec 10':'Nov 24')+' has '+extraN+' scored intervals at approaches absent from the other date’s scores ('+
        sites.join(', ')+'). Their average error is '+fmt(extraMae)+' '+units+'.':'';
    }).join('');
    const stress=g.range?'<p>With the same weights, the change in error was <b>'+diffText(g.dec.fixed-g.nov.fixed)+' '+units+
      '</b> (December minus November). Leaving out one shared approach at a time gives '+diffText(g.range[0])+' to '+
      diffText(g.range[1])+' '+units+'. '+(g.range[0]<0&&g.range[1]>0?'The sign depends on which approaches are included.':'')+'</p>':'';
    const ranked=g.rows.filter(r=>r.weight).sort((a,b)=>Math.abs(b.contribution)-Math.abs(a.contribution));
    const major=ranked.slice(0,2).map(r=>r.name+' '+direction(r.dir)+' ('+diffText(r.contribution)+')').join(' and ');
    const note=ranked.length?' The largest contributions to the change with common weights come from '+major+'.':' No approach qualifies on both dates.';
    return '<p><b>'+names[key]+' · '+units+'</b> &nbsp; '+g.nov.n+' eligible intervals in November, '+g.dec.n+
      ' in December. The common weights cover '+g.shared+' approaches.'+extra+note+'</p>'+
      '<div class="mixHint muted">Scroll across for both dates, weights and contributions →</div><div class="scroll" tabindex="0" aria-label="Coverage by approach and recording"><table><thead><tr><th scope="col">Approach</th>'+
      '<th scope="col">Nov 24 · MAE · intervals</th><th scope="col">Dec 10 · MAE · intervals</th><th scope="col">Weight</th>'+
      '<th scope="col">Contribution</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+stress+
      '<p class="muted">Select a date value to open the five-minute charts. Input marks a boundary count supplied to the CTM. Each strip shows twelve five-minute intervals in order. Teal marks scored intervals. Gray marks exclusions. Contributions add to the change in mean error at the same mix, using unrounded values.</p>';
  }
  function csv(data){
    const header=['approach','direction','metric','units','count_demand_input','nov24_scored_bins','nov24_n','nov24_mae',
      'dec10_scored_bins','dec10_n','dec10_mae','common_weight','direction_weight_sum','direction_contribution',
      'corridor_delay_weight_sum','corridor_delay_contribution','direction_change_without_approach','corridor_delay_change_without_approach'];
    const rows=[header];
    for(const key of ['west','east','westDelay','eastDelay'])for(const r of data[key].rows){
      const pooled=r.k==='delay'?data.delay.rows.find(s=>s.i===r.i&&s.dir===r.dir):null;
      rows.push([r.name,r.dir,r.k,unit(key),!!r.input,...dates.flatMap(day=>[r[day].bins.join(' '),r[day].n,r[day].mae]),
        r.weight,data[key].weight,r.contribution,pooled?data.delay.weight:null,pooled?.contribution,r.without,pooled?.without]);
    }
    return rows.map(r=>r.map(x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,summarize,summary,detail,csv,keys};
})();
if(typeof module!=='undefined')module.exports=CtmCoverage;
