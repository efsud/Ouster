/* SR-436 development experiment. The model consumes only the fixed network,
 * signal replay and boundary profile. It cannot read a target or a gate file.
 * Advance in whole five-minute intervals without restarting at the split. */
'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {network,clock,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const {p95}=require('./sr436_phase_replay.cjs');

const sum=a=>a.reduce((s,n)=>s+n,0);
const zeros=n=>new Float64Array(n);
const critical=c=>c.capacity*c.dx/c.speed;
const residual=(a,b)=>Math.abs(a-b);
const eps=1e-7;

// State belongs to a single run. A complete observed green, non-green,
// green sequence is required. The template before the hour is not evidence.
function dischargeRule(cell,periods){
  assert.ok([0,1,2].includes(periods),'Undeclared discharge setting');
  assert.ok([cell.dx,cell.wave,cell.speed,cell.capacity].every(v=>Number.isFinite(v)&&v>0));
  const duration=periods*cell.dx/cell.wave,threshold=critical(cell);
  let seenGreen=false,closed=false,k=null;
  function step(color,stock){
    assert.ok(Number.isFinite(stock)&&stock>=-eps);
    if(color!=='G'){
      assert.ok(['R','Y','?'].includes(color));
      if(color==='?')seenGreen=false;
      closed=seenGreen;
      k=null;
      return {onset:false,activated:false,age:null,limit:null};
    }
    const onset=closed;
    const activated=onset&&periods>0&&stock>threshold+1e-10;
    if(activated)k=0;
    seenGreen=true;
    closed=false;
    if(k!==null&&k+.5>=duration)k=null;
    const age=k,limit=k===null?null:cell.capacity*(k+.5)/duration;
    if(k!==null)k++;
    return {onset,activated,age,limit};
  }
  return {step,duration,threshold};
}

// Scale every route leaving the shared cell under phase 2 by the same
// fraction. This happens before the downstream receiving competition.
function capOffers(offers,indices,limit){
  let request=0;
  for(const i of indices)request+=offers[i];
  assert.ok(Number.isFinite(request)&&request>=-eps);
  if(limit!==null)assert.ok(Number.isFinite(limit)&&limit>=0);
  const factor=limit!==null&&request>limit?limit/request:1;
  if(factor<1)for(const i of indices)offers[i]*=factor;
  return {request,factor,allowed:request*factor};
}

function throughQueue(chain,stock){
  let metres=0;
  for(let j=chain.length-1;j>=0;j--){
    const c=chain[j];
    if(stock[c.id]<=critical(c)+1e-10)break;
    metres+=c.dx;
  }
  return metres;
}
function record(){
  return {count:0,trips:0,delaySeconds:0,service:0,green:0,known:0,queues:[],backlog:0};
}
function finish(b){
  const {queues,...stats}=b;
  assert.equal(queues.length,300);
  return {...stats,delay:b.trips>=1?b.delaySeconds/b.trips:null,
    queueMean:sum(queues)/300,queue95:p95(queues),queueMax:Math.max(...queues)};
}

function experiment(input,bostonProfile,periods=0){
  const net=structuredClone(input),profile=Array.from(bostonProfile);
  assert.equal(net.sites.length,7);
  assert.equal(net.sites[4].name,'Plaza Entrance');
  assert.equal(net.sites[6].name,'Boston Ave');
  assert.equal(profile.length,3600);
  assert.ok(profile.every(x=>Number.isFinite(x)&&x>=0));
  assert.equal(warmup,600);
  const {cells,approaches,edges,sources}=network(net,{arterialCapacityVph:2300});
  const clocks=net.sites.map(s=>clock(s,0,0,true));
  const phaseHash=createHash('sha256');
  const plaza=approaches.find(a=>a.key==='4E'),stop=cells[plaza.stop[0]];
  assert.equal(cells.length,217);
  assert.deepEqual(plaza.phases,[2,5,2]);
  assert.ok(plaza.stop.every(id=>id===stop.id)&&stop.dx===20&&stop.end===-10);
  assert.equal(stop.lanes,5);
  const rule=dischargeRule(stop,periods);
  for(const a of approaches){
    assert.equal(a.rate.length,12);
    assert.ok(a.rate.every(n=>Number.isFinite(n)&&n>=0));
    a.chain=a.groupsByMove[0].map(i=>cells[i]);
    assert.ok(a.chain[0].start===-70&&a.chain.at(-1).end===-10);
  }
  const arcs=edges.map((e,i)=>({...e,i,src:3*e.from+e.m,dst:3*e.to+(e.newMove??e.m),
    inside:!!cells[e.from]?.inside,controlled:e.leave===plaza.index&&e.phase===2}));
  const phase2=arcs.filter(e=>e.controlled);
  assert.ok(phase2.every(e=>e.from===stop.id&&e.site===4));
  assert.deepEqual([...new Set(phase2.map(e=>e.m))],[0,2]);
  for(const m of [0,2])assert.ok(residual(sum(phase2.filter(e=>e.m===m).map(e=>e.weight)),1)<1e-10);
  const indices=phase2.map(e=>e.i);
  const C=cells.length,N=3*C;
  const n=zeros(N),tag=zeros(N),age=zeros(N),reservoir=zeros(sources.length);
  const dn=zeros(N),dt=zeros(N),da=zeros(N);
  const stock=zeros(C),send=zeros(C),receive=zeros(C),want=zeros(C),sent=zeros(C),taken=zeros(C);
  const offers=zeros(arcs.length);
  const total=i=>n[3*i]+n[3*i+1]+n[3*i+2];
  const balance=()=>sum(n)+sum(reservoir);
  const queues=()=>{
    const result={};
    sources.forEach(({a},i)=>{result[a.key]=(result[a.key]||0)+reservoir[i];});
    return result;
  };
  const rows=approaches.map(()=>[]),density=[],trace=[];
  let at=-warmup,initial,originInitial,preIn=0,preOut=0,entered=0,exited=0;
  let maxError=0,tagError=0,ageError=0,maxUtilization=0,tagIn=0,tagOut=0,elapsedIn=0,elapsedOut=0;
  function step(t){
    const j=Math.max(0,Math.floor(t/300)),recording=t>=0;
    if(t===0){initial=balance();originInitial=queues();}
    if(recording&&t%300===0){
      assert.ok(residual(sum(profile.slice(t,t+300)),net.sites[6].approaches.E.rate[j]*300)<1e-7,'Boston volume');
      density.push(Array(C).fill(0));
      for(const a of approaches)rows[a.index].push(record());
    }
    const states=clocks.map(f=>f(t));
    if(recording)phaseHash.update(states.join(''));
    want.fill(0);sent.fill(0);taken.fill(0);dn.fill(0);dt.fill(0);da.fill(0);
    for(const c of cells){
      const i=c.id,v=stock[i]=total(i);
      send[i]=v>0?Math.min(c.speed/c.dx,c.capacity/v):0;
      receive[i]=Math.max(0,Math.min(c.capacity,c.wave*(c.storage-v)/c.dx));
      if(recording)density[j][i]+=v*1000/(300*c.dx*c.lanes);
    }
    const color=states[4][1];
    const control=recording?rule.step(color,stock[stop.id]):null;
    if(recording){
      elapsedIn+=sum(tag);
      for(let k=0;k<N;k++)age[k]+=tag[k];
      for(const a of approaches){
        const b=rows[a.index][j],signal=states[a.i][a.phases[0]-1];
        b.known+=Number(signal!=='?');b.green+=Number(signal==='G');
        b.queues.push(throughQueue(a.chain,stock));
      }
    }
    for(let i=0;i<sources.length;i++){
      const {a,m}=sources[i],rate=recording&&a.key==='6E'?profile[t]:a.rate[j];
      const arrivals=rate*a.mix[m];
      reservoir[i]+=arrivals;
      if(recording)entered+=arrivals;else preIn+=arrivals;
    }
    for(const e of arcs){
      offers[e.i]=e.phase&&states[e.site][e.phase-1]!=='G'?0:
        e.from<0?reservoir[e.source]:send[e.from]*n[e.src]*e.weight;
    }
    const cap=capOffers(offers,indices,control?.limit??null);
    for(const e of arcs)if(e.to>=0)want[e.to]+=offers[e.i];
    const log=recording?{t,phase:color,stock:stock[stop.id],queue:rows[plaza.index][j].queues.at(-1),
      ...control,...cap,phase2:0,phase5:0,entry:0,service:0,trips:0,delaySeconds:0}:null;
    for(const e of arcs){
      const offer=offers[e.i];
      if(!offer)continue;
      const f=offer*(e.to<0?1:Math.min(1,receive[e.to]/want[e.to]));
      assert.ok(f>=-eps&&f<=offer+eps);
      if(e.from<0)reservoir[e.source]-=f;
      else{dn[e.src]-=f;sent[e.from]+=f;}
      if(e.to>=0){dn[e.dst]+=f;taken[e.to]+=f;}
      else if(recording)exited+=f;else preOut+=f;
      if(!recording)continue;
      // A crossing of the upstream interface creates a new passive
      // time tag, independent of any gate the material just left.
      if(e.enter!==undefined){
        rows[e.enter][j].count+=f;dt[e.dst]+=f;tagIn+=f;
        if(e.enter===plaza.index)log.entry+=f;
      }
      if(!e.inside)continue;
      const share=f/n[e.src],mass=tag[e.src]*share,moment=age[e.src]*share;
      dt[e.src]-=mass;da[e.src]-=moment;
      if(e.leave===undefined){dt[e.dst]+=mass;da[e.dst]+=moment;continue;}
      const b=rows[e.leave][j],lost=moment-mass*60/approaches[e.leave].speed;
      tagOut+=mass;elapsedOut+=moment;
      b.service+=f;b.trips+=mass;b.delaySeconds+=lost;
      if(e.leave===plaza.index){
        log.service+=f;log.trips+=mass;log.delaySeconds+=lost;
        if(e.controlled)log.phase2+=f;else log.phase5+=f;
      }
    }
    for(let i=0;i<N;i++){
      n[i]+=dn[i];tag[i]+=dt[i];age[i]+=da[i];
      assert.ok(n[i]>=-eps&&tag[i]>=-eps&&tag[i]<=n[i]+eps&&age[i]>=-eps,'Invalid movement or tag');
    }
    for(const c of cells){
      const i=c.id,next=total(i);
      assert.ok(sent[i]<=send[i]*stock[i]+eps&&taken[i]<=receive[i]+eps,'Infeasible flux');
      assert.ok(next<=c.storage+eps&&residual(next,stock[i]+taken[i]-sent[i])<eps,'Cell balance');
      maxUtilization=Math.max(maxUtilization,next/c.storage);
    }
    assert.ok(reservoir.every(v=>v>=-eps));
    maxError=Math.max(maxError,residual(preIn+entered-preOut-exited,balance()));
    if(recording){
      tagError=Math.max(tagError,residual(tagIn-tagOut,sum(tag)));
      ageError=Math.max(ageError,residual(elapsedIn-elapsedOut,sum(age)));
      assert.ok(log.phase2<=cap.allowed+eps&&log.service<=stop.capacity+eps);
      if(color!=='G')assert.equal(log.phase2,0);
      if(states[4][4]!=='G')assert.equal(log.phase5,0);
      if(t%300===299)for(const [i,{a}] of sources.entries())rows[a.index][j].backlog+=reservoir[i];
      trace.push(log);
    }
  }
  function advance(endBin){
    assert.ok(Number.isInteger(endBin)&&endBin>0&&endBin<=12&&300*endBin>at,'Advance forward only');
    while(at<endBin*300){step(at);at++;}
    assert.ok(maxError<1e-6&&tagError<1e-6&&ageError<1e-5,'Conservation failure');
    const bins=Object.fromEntries(approaches.map(a=>[a.key,rows[a.index].map(finish)]));
    const audit={preRoll:warmup,periods,duration:rule.duration,threshold:rule.threshold,capacity:stop.capacity,
      seconds:at,cells:C,phaseHash:phaseHash.copy().digest('hex'),preIn,preOut,initial,entered,exited,final:balance(),
      originInitial,originFinal:queues(),originBacklog:sum(reservoir),maxError,tagError,ageError,maxUtilization};
    return structuredClone({audit,bins,density,trace});
  }
  return {advance};
}
module.exports={experiment,dischargeRule,capOffers,throughQueue};
