/* Timing compatibility of unscaled observations with the archived timed
 * model. Entry and completion events are separate, never paired here. */
'use strict';
const PlazaCoverage=(()=>{
  const {num,time}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const tolerances=[0,1,2,5,10,15,30,60],eps=1e-7;
  const modes=['fixed','plaza','palm','both','freeBins','service','greenCapacity'];
  const sum=a=>a.reduce((x,y)=>x+y,0);
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const span=(p,a,b)=>time(p.start+a)+'–'+time(p.start+b);
  const get=(p,i)=>p.stats[i||'hour'];
  function check(ok){if(!ok)throw Error('Inconsistent unscaled Plaza counts');}
  function near(x,y){check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<eps);}
  function adapt(p,arrivals,cells){
    check(p.version===1&&p.start===cells.start&&p.start===arrivals.start);
    check(same(p.flags,cells.flags)&&same(tolerances,p.tolerances));
    const bins=cells.tags.rows.map(r=>r.bin);
    const scopes={hour:bins,early:bins.slice(0,6),later:bins.slice(6),interior:bins.slice(1,11),
      scored:bins.filter(n=>!p.flags[n-1].reasons.length),
      unflagged:bins.filter(n=>{const f=p.flags[n-1];return !(f.step||f.adjusted||f.gap||f.reasons.length);})};
    for(const n of bins)scopes[n]=[n];
    check(Object.keys(p.stats).length===Object.keys(scopes).length);
    for(const [key,idx] of Object.entries(scopes)){
      const r=p.stats[key],m=r.missing;
      check(same(r.bins,idx)&&r.entries===sum(idx.map(n=>arrivals.cases[0].bins[n-1].measured)));
      check(r.completions===sum(idx.map(n=>cells.tags.rows[n-1].n)));
      for(const k of modes){
        const max=['service','greenCapacity'].includes(k)?r.completions:r.entries;
        check(m[k].length===tolerances.length&&m[k].every((x,i)=>Number.isFinite(x)&&x>=0&&x<=max+eps&&(!i||x<=m[k][i-1]+eps)));
        if(k!=='freeBins')near(m[k][0],sum(idx.map(n=>p.stats[n].missing[k][0])));
      }
      tolerances.forEach((_,i)=>{
        check(Math.max(m.palm[i],m.plaza[i],m.freeBins[i])<=m.both[i]+eps&&m.both[i]<=m.fixed[i]+eps);
        check(m.greenCapacity[i]<=m.service[i]+eps);
      });
      const w=r.example;
      if(w){
        check(w.start>=0&&w.end<=3600&&w.start<w.end&&w.start%5===0&&w.end%5===0);
        check(w.allowedStart===Math.max(0,w.start-5)&&w.allowedEnd===Math.min(3600,w.end+5));
        for(let t=w.start;t<w.end;t+=5)check(idx.includes(1+Math.floor(t/300)));
        check(Number.isInteger(w.observed)&&w.observed>0&&w.observed<=r.completions);
        near(w.upper+w.missing,w.observed);
        near(w.segment+w.upstream+w.through+w.side,w.ceiling);
        check(w.missing>0&&w.missing<=m.service[3]+eps&&w.upper>=0&&w.upper<=w.ceiling+eps&&w.ceiling<=w.immediate+eps);
        for(const which of ['plaza','palm']){
          const values=['G','Y','R','?'].map(k=>w[which][k]);
          check(values.every(v=>Number.isInteger(v)&&v>=0));
          near(sum(values),w.allowedEnd-w.allowedStart-(which==='palm'?10:0));
        }
      }
    }
    for(const key of ['hour','scored','unflagged']){
      const g=p.green[key],s=p.stats[key];
      check(Number.isInteger(g.completions)&&g.completions>=0&&g.completions<=s.completions);
      check(g.missing>=0&&g.missing<=Math.min(s.missing.service[3],g.completions)+eps);
    }
    return p;
  }
  function example(p,w){
    if(!w)return '';
    const len=w.allowedEnd-w.allowedStart;
    const flag=p.flags.slice(Math.floor(w.allowedStart/300),Math.ceil(w.allowedEnd/300))
      .some(f=>f.step||f.adjusted||f.gap);
    const context=w.plaza.G===len?'The assumed Plaza through phase reports green for all '+len+' seconds.':
      'The assumed Plaza through phase reports '+w.plaza.G+' green and '+w.plaza['?']+' unknown seconds out of '+len+'.';
    return '<p class="coverageCase"><b>'+span(p,w.start,w.end)+' · '+w.observed+' recorded completions.</b> '+
      'With five extra seconds on each side, the CTM served '+num(w.upper)+' vehicle equivalents. '+context+
      ' The model had '+num(w.segment+w.upstream)+' vehicles between Palm Springs and Plaza. Only '+
      num(w.through+w.side)+' more could reach the gate in time under the simulated releases. That gives an upper limit of <b>'+
      num(w.ceiling)+'</b> with those opening stocks. '+(flag?'A clock or delivery flag overlaps this example.':'No local timing flag was logged here.')+'</p>';
  }
  function render(p,bin,slack){
    const r=get(p,bin),i=tolerances.indexOf(slack);
    check(i>=0&&r);
    const band=(title,count,labels)=>{
      const bars=labels.map(([name,k],j)=>{
        const x=r.missing[k][i];
        return '<div><span>'+name+'</span><span><i class="'+(j?'supplyCeiling':'simulatedTime')+
          '" style="'+(x<=eps?'display:none;':'')+'width:'+num(100*x/count,3)+'%"></i></span><b>'+num(x)+'</b></div>';
      });
      return '<div><b>'+count+' '+title+'</b><div class="coverageBands">'+bars.join('')+'</div></div>';
    };
    const interval=bin?span(p,300*(bin-1),300*bin):span(p,0,3600);
    const g=p.green.unflagged;
    return '<p><b>'+interval+' · America/New_York</b> · Keep the original recorded counts. Any simulated traffic may have gone undetected. '+
      'Each bar shows the minimum volume still unexplained, in vehicle equivalents. The full bar width represents all observations at that gate.</p>'+
      '<div class="supplyFigure">'+band('entries at 70 m',r.entries,[['Timed CTM','fixed'],['Flexible arrivals','both']])+
      band('completions at 10 m',r.completions,[['Timed CTM','service'],['Green capacity only','greenCapacity']])+'</div>'+
      '<p class="muted">Each observation can fall anywhere in its five-second block'+(slack?', plus '+slack+' seconds on either side':'')+
      ', within the recorded hour. Flexible arrivals keep the five-minute totals, Palm Springs supply limits and Plaza exits. Green capacity assumes enough vehicles to use the full discharge rate whenever phase 2 or 5 reports green. We check the gates independently. These figures cannot verify vehicle identities.</p>'+
      (slack===5?example(p,r.example):'')+
      (!bin&&slack===5?'<p>Across the three delay intervals without timing flags, '+num(g.missing)+' of '+g.completions+
        ' completions still exceed simulated service even when their entire allowed window falls on the assumed through green.</p>':'');
  }
  function csv(p){
    const data=[['date_ny','site','direction','zone','recording_start_utc','selection','observation_bins','extra_seconds_each_side',
      'delay_excluded_bins','timing_flag_bins','entries_observed','completions_observed',
      'entry_shortfall_timed','entry_shortfall_plaza_only','entry_shortfall_palm_only','entry_shortfall_both','entry_shortfall_both_hour_total_only',
      'completion_shortfall_timed','completion_shortfall_green_capacity_only','full_green_completions','full_green_shortfall',
      'example_start_ny','example_end_ny','allowed_from_ny','allowed_until_ny','example_completions','ctm_service','opening_60m','opening_link',
      'eligible_palm_through','eligible_palm_turns','max_possible_service','plaza_phase2_green_s','plaza_phase2_unknown_s']];
    const format=t=>t==null?'':time(p.start+t);
    for(const [key,r] of Object.entries(p.stats)){
      const mark=fn=>r.bins.filter(n=>fn(p.flags[n-1])).join('|');
      tolerances.forEach((s,i)=>{
        const w=s===5?r.example:null,g=s===5?p.green[key]:null;
        data.push(['2026-11-24','Plaza Entrance','westbound','America/New_York',new Date(p.start*1000).toISOString(),
          key,r.bins.join('|'),s,mark(f=>f.reasons.length),mark(f=>f.step||f.gap||f.adjusted),r.entries,r.completions,
          ...modes.map(k=>r.missing[k][i]),g?.completions,g?.missing,
          format(w?.start),format(w?.end),format(w?.allowedStart),format(w?.allowedEnd),w?.observed,w?.upper,w?.segment,w?.upstream,
          w?.through,w?.side,w?.ceiling,w?.plaza.G,w?.plaza['?']]);
      });
    }
    return data.map(r=>r.map(x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv,tolerances};
})();
if(typeof module!=='undefined')module.exports=PlazaCoverage;
