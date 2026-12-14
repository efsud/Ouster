'use strict';
// Conditional feasibility of consecutive passage totals. No control or CTM changes.
const FloridaCarry=(()=>{
  const availability=typeof module!=='undefined'?require('./florida-phase-availability.js'):FloridaAvailability;
  const eps=1e-7,nonneg=x=>Number.isFinite(x)&&x>=0;
  const check=v=>{if(!v)throw Error('Inconsistent Essex carryover evidence');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const sum=a=>a.reduce((s,v)=>s+v,0);

  // Cumulative discharge D(t) has to stay in [L(t),U(t)].
  // L enforces storage, U counts only traffic that could have reached the
  // stop. Both are nondecreasing. Transit stock occupies space throughout.
  function solve(initial,feed,service,steps,capacity,targets){
    check(nonneg(initial)&&feed.length&&feed.length===service.length&&feed.every(nonneg)&&service.every(nonneg));
    check(Number.isInteger(steps)&&steps>=0&&(capacity===Infinity||nonneg(capacity)));
    check(targets.length>=2&&targets.every(nonneg)&&feed.length%targets.length===0);
    const width=feed.length/targets.length,boundary=feed.length-width;
    const mass=[initial];
    for(const v of feed)mass.push(mass.at(-1)+v);
    const low=t=>Math.max(0,mass[t]-capacity);
    const high=t=>mass[Math.max(0,t-steps)];
    let lo=0,hi=0;
    const bins=[];
    for(const [j,target] of targets.entries()){
      const start=j*width,end=start+width,fail={feasible:false,failed:j+1};
      // For starting discharge d, the largest possible cumulative value at
      // a step is min(d + service so far, ceiling). This must reach L.
      let slots=0,ceiling=high(start);
      lo=Math.max(lo,low(start));hi=Math.min(hi,ceiling);
      for(let t=start;t<end;t++){
        slots+=service[t];
        ceiling=Math.min(ceiling+service[t],high(t+1));
        if(ceiling+eps<low(t+1))return fail;
        lo=Math.max(lo,low(t+1)-slots);
      }
      // A target is a lower bound on the increment, not an exact release.
      hi=Math.min(hi,ceiling-target);
      if(hi+eps<lo||slots+eps<target)return fail;
      bins.push({lo,hi,slots,start,end,target});
      lo=Math.max(lo+target,low(end));hi=Math.min(hi+slots,ceiling);
      if(hi+eps<lo)return fail;
    }
    const last=bins.at(-1);
    function witness(discharge){
      // Backtrack a feasible sequence to the beginning of the last bin.
      const endpoints=[discharge,Math.max(discharge+last.target,low(last.end))];
      for(let j=bins.length-2;j>=0;j--){
        const a=bins[j],at=Math.max(a.lo,endpoints[0]-a.slots);
        check(at<=a.hi+eps&&at+a.target<=endpoints[0]+eps);
        endpoints.unshift(at);
      }
      near(endpoints[0],0);
      const passed=[],stocks=[initial];
      let d=0,peak=initial;
      for(const [j,a] of bins.entries()){
        for(let t=a.start;t<a.end;t++){
          const next=Math.min(d+service[t],high(t+1),endpoints[j+1]);
          check(next>=d-eps&&next>=low(t+1)-eps&&next<=high(t+1)+eps);
          d=next;peak=Math.max(peak,mass[t+1]-d);
        }
        near(d,endpoints[j+1]);
        passed.push(d-endpoints[j]);check(passed.at(-1)+eps>=a.target);
        stocks.push(mass[a.end]-d);
      }
      check(peak<=capacity+eps);
      near(sum(passed)+stocks.at(-1),mass.at(-1));
      return {passed,stocks,peak};
    }
    const min=mass[boundary]-last.hi,max=Math.max(min,mass[boundary]-last.lo);
    return {feasible:true,transit:mass[boundary]-high(boundary),min,max,
      minimum:witness(last.hi),maximum:witness(last.lo)};
  }

  function assess(initial,feed,service,steps,capacity,targets){
    const test=(stock,limit,counts)=>solve(stock,feed,service,steps,limit,counts);
    const finite=test(initial,capacity,targets),unlimited=test(initial,Infinity,targets);
    const lastOnly=targets.map((x,i)=>i===targets.length-1?x:0);
    const isolated=test(initial,capacity,lastOnly);
    check(!finite.feasible||unlimited.feasible);
    if(finite.feasible){
      check(isolated.feasible&&finite.min>=isolated.min-eps&&finite.max<=isolated.max+eps);
      check(finite.min>=unlimited.min-eps&&finite.max<=unlimited.max+eps);
    }
    // Free starting mass stress check. The prefix gap with zero warm-up
    // stock is a necessary lower bound on initial stock. Claim sufficiency
    // only if an explicit finite-storage witness also satisfies every bin.
    const width=feed.length/targets.length;
    const deficits=targets.map((v,j)=>{
      const t=(j+1)*width;
      const m=availability.ceiling(0,feed.slice(0,t),service.slice(0,t),1,steps);
      return sum(targets.slice(0,j+1))-m.value;
    });
    const required=Math.max(0,...deficits);
    const free=test(required,capacity,targets);
    return {targets,finite,unlimited,isolated,required,free};
  }

  function analyze(study,boston,report,mesh){
    const {config,limits,service}=availability.schedule(study,mesh);
    const traces=['before','after'].map(k=>boston.trace[k]['3E'].timeline);
    const initial=traces[0][0].initial;
    near(initial,traces[1][0].initial);
    const feeds=traces.map(t=>availability.admissions(t,limits));
    const capacity=sum(mesh.cells.filter(c=>c.approach==='3E').map(c=>c.storage));
    check(report.start===study.periods.nov.start&&report.start===boston.start&&report.bins.length===4);
    const result={start:report.start,capacity,initial,archived:traces.map(t=>t[90].initial)};
    // A matching five-minute total does not fix the arrival pattern within it.
    const changes=[];
    let delta=0,at=0,peak=0;
    for(let j=0;j<traces[0].length;j++){
      const change=traces[1][j].feed-traces[0][j].feed;
      if(Math.abs(change)>eps)changes.push(j);
      delta+=change;
      if(Math.abs(delta)>Math.abs(peak)){peak=delta;at=10*(j+1);}
      if((j+1)%30===0)near(delta,0);
    }
    result.shift={blocks:changes.length,first:changes.length?10*changes[0]:null,
      end:changes.length?10*(changes.at(-1)+1):null,peak,at};
    for(const [i,mode] of ['before','after'].entries()){
      result[mode]={};
      const feed=feeds[i].map(v=>v*config.through);
      for(const key of ['continued','both']){
        const targets=report.bins.map((v,j)=>{
          near(v.obs.stable*config.exit,sum(service.slice(j*300,j*300+300)));
          return v.obs[key];
        });
        result[mode][key]=assess(initial,feed,service,config.steps,capacity,targets);
      }
    }
    return result;
  }
  function explain(data,mode,stamp){
    const {continued,both}=data[mode],r=continued.finite,s=data.shift;
    const at=t=>stamp(data.start+t);
    const stock=data.archived[mode==='before'?0:1];
    const history=s.blocks?' Both runs admitted the same five-minute totals from Plaza, but timing differed in '+
      s.blocks+' ten-second blocks from '+at(s.first)+' to '+at(s.end)+'.':'';
    const full=both.unlimited;
    const larger=full.feasible?'':' The larger passage counts exceed the available through flow by interval '+full.failed+
      ' even with unlimited storage.';
    if(!r.feasible)return 'The four smaller counts did not fit the assumed storage and service limits.'+larger+history;
    const modeled=mode==='before'?'Before recovery':'With recovered reports';
    return 'To cover all four “Reached center” counts, the model would need about '+r.min.toFixed(2)+'–'+r.max.toFixed(2)+
      ' through vehicle equivalents on the approach at '+at(900)+', including traffic still traveling. '+
      modeled+', it had '+stock.toFixed(2)+' across all movements.'+larger+history;
  }
  return {solve,assess,analyze,explain};
})();
if(typeof module!=='undefined')module.exports=FloridaCarry;
