'use strict';
// How much could the Essex link receive from Plaza? Archived aggregates only.
const FloridaPlaza=(()=>{
  const availability=typeof module!=='undefined'?require('./florida-phase-availability.js'):FloridaAvailability;
  const eps=1e-7;
  const check=x=>{if(!x)throw Error('Inconsistent Plaza to Essex evidence');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const sum=(a,f=x=>x)=>a.reduce((s,v)=>s+f(v),0);
  const ok=v=>Number.isFinite(v)&&v>=0;

  // R(t) <= min(C, w/L times the vacancies across the entire link).
  // Sum before rounding. A jam second also has at most 1% of link storage free.
  function receiving(n,cap,rate,storage,pct,jam){
    check(Number.isInteger(n)&&n>0&&Number.isInteger(jam)&&jam>=0&&jam<=n);
    check([cap,rate,storage,pct].every(ok)&&cap>0&&rate>0&&storage>0&&pct<=100+eps);
    const used=n*pct/100;
    check(used+eps>=.99*jam&&used<=jam+.99*(n-jam)+eps);
    const allFree=Math.max(0,n-used)*storage;
    const jamCap=Math.min(cap,rate*.01*storage);
    return Math.min(rate*allFree,jam*jamCap+(n-jam)*cap);
  }

  function compare(a,b,head,storage){
    check(a.lo===b.lo&&a.hi===b.hi&&a.hi-a.lo===10);
    const cap=head.capacity,rate=head.wave/head.dx;
    const upper=v=>{
      const limit=receiving(10,cap,rate,storage,v.linkPct,v.jamSeconds);
      check(ok(v.feed)&&v.feed<=limit+eps);
      return limit;
    };
    const ceiling=upper(a);
    upper(b);
    // Each second can contribute at most cap to the positive difference.
    const excess=Math.max(0,b.feed-ceiling);
    const seconds=Math.max(0,Math.ceil((excess-eps)/cap));
    return {lo:a.lo,hi:a.hi,jam:a.jamSeconds,before:a.feed,ceiling,after:b.feed,excess,seconds};
  }

  function stock(cells,density){
    return sum(cells,c=>{
      const mean=density[c.id]*c.dx*c.lanes/1000;
      check(ok(mean)&&mean<=c.storage+eps);
      return 300*mean;
    });
  }

  function analyze(study,boston,mesh){
    const {config,limits}=availability.schedule(study,mesh);
    const base=study.periods.nov;
    check(boston.start===base.start&&study.geometry[4].name==='Plaza Entrance'&&study.geometry[3].name==='Essex Ave');
    const link=mesh.cells.filter(c=>c.approach==='3E'&&!c.inside),head=link[0];
    const stop=mesh.cells.filter(c=>c.approach==='4E'&&c.inside);
    const plaza=mesh.approaches.find(a=>a.key==='4E');
    check(link.length===8&&stop.length===3&&head.id===mesh.approaches.find(a=>a.key==='3E').head[0]);
    near(sum(stop,c=>c.dx),60);near(head.capacity,config.entry);
    const storage=sum(link,c=>c.storage);
    const signals=base.evidence[4].prior.flatMap(([n,v])=>Array(n).fill(v));
    const traces=['before','after'].map(k=>boston.trace[k]['3E'].timeline);
    for(const trace of traces)availability.admissions(trace,limits);
    const blocks=traces[0].map((a,i)=>compare(a,traces[1][i],head,storage));
    const shifted=blocks.filter(r=>Math.abs(r.after-r.before)>eps);
    const jam=shifted.filter(r=>r.jam===10);
    check(jam.length>0);
    const span=rows=>{
      const start=rows[0].lo,end=rows.at(-1).hi;
      check(end-start===rows.length*10);
      const clock=signals.slice(start,end);
      check(clock.every(s=>s[1]==='G'&&s[6]!=='G'&&s[7]!=='G'));
      const missing=p=>clock.filter(s=>s[p-1]==='?').length;
      return {start,end,unknown7:missing(7),unknown8:missing(8),before:sum(rows,x=>x.before),
        after:sum(rows,x=>x.after),upper:sum(rows,x=>x.ceiling),seconds:sum(rows,x=>x.seconds)};
    };
    const shift=span(shifted),tight=span(jam);
    near(shift.before,shift.after);
    const bin=Math.floor(shift.start/300)+1;
    check(shift.end<=300*bin&&tight.upper<tight.after&&tight.seconds>0);
    const local=boston.rows.filter(r=>r.i===4&&r.direction==='westbound'&&r.bin===bin);
    check(local.length===1);
    const r=local[0],observed=r.observed;
    check(r.phase===2&&r.assumed&&r.start===base.start+300*(bin-1)&&r.known===300);
    check(observed.coveredSeconds===300&&observed.n>0&&ok(observed.delay)&&ok(observed.count));
    check(tight.unknown7===tight.end-tight.start&&signals.slice(tight.start,tight.end).every(s=>s[7]==='R'));
    const data={start:base.start,bin,shift,tight,blocks:shifted,observed};
    const part=blocks.slice(30*(bin-1),30*bin);
    for(const [i,k] of ['before','after'].entries()){
      const density=boston.density[k][bin-1],v=r[k];
      const pct=sum(traces[i].slice(30*(bin-1),30*bin),x=>x.linkPct)/30;
      near(stock(link,density),300*storage*pct/100);
      check([v.delay,v.queue,v.count,v.trips,v.delaySeconds].every(ok)&&v.trips>0);
      near(v.delay*v.trips,v.delaySeconds);
      for(const key of ['count','delay'])near(v[key]-observed[key],r.errors[key][k]);
      const presence=stock(stop,density),travel=v.delaySeconds+v.trips*60/plaza.speed;
      data[k]={count:v.count,delay:v.delay,trips:v.trips,queue:v.queue,presence,travel,
        feed:sum(part,x=>x[k]),residual:presence-travel};
    }
    near(data.before.feed,data.after.feed);
    near(data.before.count,data.after.count);
    near(data.before.trips,data.after.trips);
    data.timeChange=data.before.presence-data.after.presence;
    data.delayChange=r.before.delaySeconds-r.after.delaySeconds;
    // The two boundary residuals happen to cancel in this archived bin.
    // Do not describe an unrelated comparison with the same conclusion.
    near(data.timeChange,data.delayChange);
    check(data.after.delay<data.before.delay&&data.after.queue<data.before.queue);
    return data;
  }

  function describe(v,stamp){
    const q=v.tight,n=x=>x.toFixed(2);
    const at=t=>stamp(v.start+t);
    return 'From '+at(q.start)+' to '+at(q.end)+', the modeled link toward Essex was at least 99% full before recovery. '+
      'It could receive at most '+(Math.ceil(q.upper*1000)/1000).toFixed(3)+' vehicle equivalents. It admitted '+n(q.after)+
      ' with recovered reports. Receiving capacity had to increase in at least '+q.seconds+' of these '+
      (q.end-q.start)+' seconds. Phase 2, the assumed Plaza westbound phase, stayed green. Neither side turn contributed in the model. '+
      'Phase 8 was red and phase 7 was unknown.';
  }

  function comparison(v,stamp){
    const a=v.before,b=v.after,o=v.observed,fmt=x=>x.toFixed(2);
    const time=v.start+300*(v.bin-1);
    return stamp(time)+'–'+stamp(time+300)+' · Plaza westbound entries stayed at '+fmt(a.count)+
      ' in both runs ('+o.count+' recorded). Mean delay fell from '+fmt(a.delay)+' to '+fmt(b.delay)+
      ' s/vehicle ('+fmt(o.delay)+' recorded). The modeled 95th percentile queue fell from '+a.queue+
      ' to '+b.queue+' m. The ten-second totals cannot tell us how much traffic tried to enter each second.';
  }
  return {receiving,compare,analyze,describe,comparison};
})();
if(typeof module!=='undefined')module.exports=FloridaPlaza;
