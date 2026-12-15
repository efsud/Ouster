'use strict';
const FloridaErrors=(()=>{
  const units={count:'vehicles / 5 min',delay:'s / vehicle'};
  const date=t=>new Date(t*1000).toLocaleString('en-US',{timeZone:'America/New_York',year:'numeric',month:'short',
    day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  function summary(rows,metric,reference='observed',original=false){
    const eligible=rows.filter(r=>!r[metric+'Reasons'].length && !(metric==='count'&&r.boundary));
    const values=[];
    for(const r of eligible){
      const v=(original?r.uncalibrated:r.model)[metric],y=r[reference][metric];
      if(Number.isFinite(v)&&Number.isFinite(y))values.push(v-y);
    }
    const mean=fx=>values.length?values.reduce((a,v)=>a+fx(v),0)/values.length:null;
    return {n:values.length,eligible:eligible.length,mae:mean(Math.abs),bias:mean(x=>x)};
  }
  function status(row,metric){
    const why=row[metric+'Reasons'].slice();
    if(metric==='count'&&row.boundary)why.unshift('supplied boundary demand');
    if(metric==='delay'&&row.model.trips<1)why.push('under one modeled traversal');
    return why.join(' / ')||'scored';
  }
  function csv(report){
    const header=['recording','start_ny','end_ny','start_unix','intersection','direction','bin','metric','unit','before_fit','fitted',
      'observed','fitted_minus_observed','with_matches','fitted_minus_with_matches','primary_status','observed_trips','with_matches_trips',
      'model_trips','covered_seconds','known_through_phase_seconds','stop_crossings_observed','complete_two_gate_trips'];
    const lines=[header];
    for(const period of ['train','check']){
      for(const r of report[period].rows)for(const metric of ['count','delay']){
        lines.push([period,date(r.start),date(r.end),r.start,r.site,r.direction,r.bin,metric,units[metric],r.uncalibrated[metric],
          r.model[metric],r.observed[metric],r.differences.observed[metric],r.inclusive[metric],r.differences.inclusive[metric],
          status(r,metric),r.observed.n,r.inclusive.n,r.model.trips,r.observed.coveredSeconds,r.knownSeconds,r.stopCrossings,r.completed]);
      }
    }
    return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {summary,status,csv,date};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FloridaErrors;
