'use strict';
// Beginning-of-step waiting time in the external sources of the archived November pair.
const FloridaWait=(()=>{
  const side=typeof module!=='undefined'?require('./florida-phase-side.js'):FloridaSide;
  const origins=typeof module!=='undefined'?require('./florida-phase-origins.js'):FloridaOrigins;
  const eps=1e-6;
  const check=x=>{if(!x)throw Error('Inconsistent source waiting evidence');};
  const valid=x=>Number.isFinite(x)&&x>=-eps;
  const near=(x,y)=>check(Math.abs(x-y)<eps);
  const sum=(rows,f=x=>x)=>rows.reduce((s,x)=>s+f(x),0);
  const plus=(x,y)=>[x[0]+y[0],x[1]+y[1]];
  const hours=r=>r.map(x=>x/3600);
  const interval=(x,y)=>{check(valid(x)&&valid(y)&&x<=y+eps);return [Math.max(0,x),Math.max(0,x,y)];};

  function bound(spec,masks,finish,trips,travel,presence){
    const {initial,rate,cap,storage}=spec,n=masks.length,length=n/presence.length;
    check(n>0&&Number.isInteger(length)&&length>0&&[trips,travel,...presence].every(valid));
    check(presence.every(x=>x<=length*storage+eps)&&travel<=sum(presence)+eps);
    const prior=origins.envelope(n,initial,rate,cap,finish);
    const capacity=side.screen(spec,masks,Array.from({length:n},(_,i)=>i+1));
    const last=initial+n*rate-trips;
    check(last+eps>=capacity[n].remaining&&finish[0]<=last+eps&&finish[1]+eps>=last-storage);
    let later=0;
    const cuts=[];
    for(let t=n;t>=0;t--){
      if(t<n&&masks[t])later+=cap;
      const arrived=initial+rate*t;
      const least=Math.max(arrived-trips,t?capacity[t].remaining:initial);
      const most=arrived-Math.max(0,trips-later);
      check(least<=most+eps);
      const [lo,hi]=interval(Math.max(0,least-storage,finish[0]-(n-t)*rate,initial+t*(rate-cap)),
        Math.min(most,finish[1]+(n-t)*(cap-rate)));
      cuts[t]={least,most,lo,hi};
    }
    // Apply admission and nonnegativity constraints in both time directions.
    function refine(x,q,low,high){
      [x.lo,x.hi]=interval(Math.max(x.lo,q.lo+low),Math.min(x.hi,q.hi+high));
    }
    for(let t=1;t<=n;t++)refine(cuts[t],cuts[t-1],rate-cap,rate);
    for(let t=n-1;t>=0;t--)refine(cuts[t],cuts[t+1],-rate,cap-rate);
    near(cuts[0].lo,initial);near(cuts[0].hi,initial);
    const bins=presence.map((area,j)=>{
      const rows=cuts.slice(j*length,(j+1)*length);
      // Tagged stock cannot exceed the area of all four measured road cells.
      const lower=Math.max(sum(rows,x=>x.lo),sum(rows,x=>x.least)-area);
      const upper=sum(rows,x=>x.hi);
      return interval(lower,upper);
    });
    // Some tagged vehicles never finish. Counting only the time of those that
    // do finish gives a lower bound on tagged time across the entire hour.
    const whole=sum(cuts.slice(0,n),x=>x.most)-travel;
    const waiting=interval(sum(bins,x=>x[0]),Math.min(whole,sum(bins,x=>x[1])));
    check(waiting[0]+eps>=prior[0]&&waiting[1]<=prior[1]+eps);
    return {prior,waiting,bins};
  }

  function analyze(study,b,mesh,source,service){
    check(source.start===b.start&&service.start===b.start&&b.end-b.start===3600);
    const result={start:b.start};
    for(const [mode,clock] of [['before','prior'],['after','trial']]){
      const arterial=Object.values(source.arterial).flatMap(a=>a[mode]).map(r=>r.wait).reduce(plus,[0,0]);
      const sides={},area=Array(12).fill(0);
      let prior=arterial,sideTime=[0,0];
      for(const a of mesh.approaches.filter(a=>!a.main)){
        const k=a.key,p=source.sides[k],spec=service.sides[k].spec;
        const masks=side.masksFor(study.periods.nov.evidence[a.i][clock],a.phases,a.mix).replay;
        const presence=b.density[mode].map((values,j)=>{
          const t=300*sum(a.inside,id=>values[id]*mesh.cells[id].dx*mesh.cells[id].lanes/1000);
          area[j]+=t;
          return t;
        });
        const {trips,delaySeconds,delay}=b.side[mode][k];
        if(delay!==null)near(trips*delay,delaySeconds);
        const travel=delaySeconds+trips*60/a.speed;
        const v=bound(spec,masks,mode==='after'?[p.end,p.end]:p.before,trips,travel,presence);
        prior=plus(prior,v.prior);
        sideTime=plus(sideTime,v.waiting);
        sides[k]={prior:hours(v.prior),waiting:hours(v.waiting),bins:v.bins.map(hours)};
      }
      check(Object.keys(sides).length===13&&Object.keys(source.arterial).length===2);
      area.forEach((x,j)=>near(x,source[mode].bins[j].side));
      hours(prior).forEach((x,j)=>near(x,source[mode].waiting[j]));
      const road=source[mode].hour.total,waiting=hours(plus(arterial,sideTime));
      result[mode]={sides,arterial:hours(arterial),sideTime:hours(sideTime),road,waiting,system:waiting.map(x=>x+road)};
    }
    return result;
  }
  function range([lo,hi]){
    const f=x=>(x/100).toFixed(2);
    return f(Math.floor(lo*100))+'–'+f(Math.ceil(hi*100));
  }
  function summary(result){
    const a=result.before,b=result.after;
    const overlap=a.system[0]<=b.system[1]&&b.system[0]<=a.system[1];
    return 'Time on the 217 road cells fell from '+a.road.toFixed(2)+' to '+b.road.toFixed(2)+
      ' vehicle-hours. Including waiting outside all 15 entrances, total time lies within '+
      range(a.system)+' before and '+range(b.system)+' vehicle-hours with recovered reports.'+
      (overlap?' The ranges overlap. We cannot tell which run took less time overall.':'');
  }
  function place(result,i,bin,stamp){
    const selected=bin?stamp(result.start+300*(bin-1))+'–'+stamp(result.start+300*bin)+' Eastern':'whole hour';
    const sides=['N','S'].map(dir=>{
      const k=i+dir;
      if(!result.before.sides[k])return '';
      const val=m=>range(bin?result[m].sides[k].bins[bin-1]:result[m].sides[k].waiting);
      return (dir==='N'?'From north ':'From south ')+val('before')+' → '+val('after')+'.';
    }).filter(Boolean);
    return 'Time waiting outside · '+selected+' · vehicle-hours, before → with recovered reports. '+sides.join(' ');
  }
  return {bound,analyze,range,summary,place};
})();
if(typeof module!=='undefined')module.exports=FloridaWait;
