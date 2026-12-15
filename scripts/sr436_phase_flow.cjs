/* Independent flow accounting for SR-436, with optional Boston arrival replay.
 * Reuse the locked network definition and signal sequence. Recompute all
 * movement fluxes, storage and tagged travel time outside engine.simulate.
 * No fitted discharge extensions or edits are supported here. */
'use strict';
const assert=require('node:assert/strict');
const {network,clock,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const {p95}=require('./sr436_phase_replay.cjs');
const sum=v=>v.reduce((s,x)=>s+x,0);
function near(x,y,context,tolerance=1e-6){
  if(x===null||y===null)return assert.equal(x,y,context);
  assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<tolerance,
    context+' differs: '+x+' / '+y);
}
const periods=[[0,300],[300,600],[600,620],[620,900],[900,1200],[0,620]];
function summarizeTrace(seconds,lo,hi){
  const part=seconds.slice(lo,hi);
  const total=k=>sum(part.map(r=>r[k]));
  const fraction=key=>100*total(key)/(hi-lo);
  assert.equal(part.length,hi-lo);
  const trips=total('trips'),service=total('service');
  const residual=part[0].stock+total('upstream')-service-part.at(-1).final;
  near(residual,0,'Window balance');
  return {lo,hi,entries:total('entries'),trips,service,initial:part[0].stock,final:part.at(-1).final,
    feed:total('upstream'),balance:residual,
    delay:trips>=1?total('delaySeconds')/trips:null,queue:p95(part.map(v=>v.queue)),
    linkPct:fraction('link'),jamSeconds:part.filter(r=>r.link>=.99).length,
    green:part.filter(r=>r.color==='G').length,unknown:part.filter(r=>r.color==='?').length};
}
function checkFlows(input,physics,reference){
  assert.ok(reference?.audit && reference.bins && reference.density);
  return solve(input,physics,reference,null);
}

// Measured external demand only. No changes to internal arrivals, warm-up,
// routing or signals. Arrival attempts still compete for receiving capacity.
function replayBoston(input,physics,profile){
  assert.equal(input.sites[6].name,'Boston Ave');
  assert.ok(profile.length===3600 && Array.from(profile).every(v=>Number.isFinite(v)&&v>=0));
  for(let j=0;j<12;j++){
    near(sum(profile.slice(300*j,300*j+300)),300*input.sites[6].approaches.E.rate[j],'Boston demand');
  }
  return solve(input,physics,null,profile);
}

function solve(input,physics,reference,profile){
  assert.deepEqual(physics,{arterialCapacityVph:2300});
  const {cells,edges,approaches,sources}=network(input,physics);
  const controls=input.sites.map(s=>clock(s,0,0,true));
  const length=cells.length*3;
  const zeros=n=>new Float64Array(n);
  const vehicle=zeros(length),tag=zeros(length),age=zeros(length),reservoir=zeros(sources.length);
  const stats=approaches.map(a=>({bins:Array.from({length:12},()=>({count:0,trips:0,delaySeconds:0,exits:0})),
    q:[],trace:[],cells:cells.filter(c=>c.approach===a.key),link:cells.filter(c=>c.approach===a.key&&!c.inside)}));
  const density=Array.from({length:12},()=>zeros(cells.length));
  const occupancy=c=>vehicle[3*c.id]+vehicle[3*c.id+1]+vehicle[3*c.id+2];
  let initial,arrivals=0,departures=0,maxError=0;
  for(let t=-warmup;t<3600;t++){
    const bin=Math.max(0,Math.floor(t/300)),record=t>=0;
    if(t===0)initial=sum(vehicle)+sum(reservoir);
    const colors=controls.map(f=>f(t)),stock=cells.map(occupancy);
    const wanted=zeros(cells.length),availability=zeros(cells.length);
    const fraction=zeros(cells.length);
    for(const c of cells){
      const n=stock[c.id];
      if(record)density[bin][c.id]+=n;
      // One-second triangular sending and receiving functions.
      fraction[c.id]=n>0?Math.min(c.speed/c.dx,c.capacity/n):0;
      availability[c.id]=Math.max(0,Math.min(c.capacity,(c.wave/c.dx)*(c.storage-n)));
      if(record&&c.inside)for(let m=0;m<3;m++)age[3*c.id+m]+=tag[3*c.id+m];
    }
    for(const [j,{a,m}] of sources.entries()){
      const add=a.mix[m]*(profile && record && a.key==='6E' ? profile[t] : a.rate[bin]);
      reservoir[j]+=add;
      if(record)arrivals+=add;
    }
    const offers=edges.map(e=>{
      if(e.phase&&colors[e.site][e.phase-1]!=='G')return 0;
      const offer=e.from<0?reservoir[e.source]:vehicle[3*e.from+e.m]*fraction[e.from]*e.weight;
      if(e.to>=0)wanted[e.to]+=offer;
      return offer;
    });
    const dv=zeros(length),dt=zeros(length),da=zeros(length);
    const flows=approaches.map(()=>({entries:0,trips:0,service:0,upstream:0,delaySeconds:0}));
    for(let j=0;j<edges.length;j++){
      const e=edges[j];
      if(!offers[j])continue;
      const scale=e.to<0?1:Math.min(1,availability[e.to]/wanted[e.to]);
      const moved=offers[j]*scale,src=3*e.from+e.m,dst=3*e.to+(e.newMove??e.m);
      if(e.from<0)reservoir[e.source]-=moved;
      else dv[src]-=moved;
      if(e.to>=0)dv[dst]+=moved;
      else if(record)departures+=moved;
      if(!record)continue;
      if(e.enter!==undefined){
        flows[e.enter].entries+=moved;
        dt[dst]+=moved;
      }
      if(e.leave!==undefined){
        flows[e.leave].service+=moved;
        if(e.to>=0){
          const next=approaches.find(a=>a.key===cells[e.to].approach);
          flows[next.index].upstream+=moved;
        }
      }
      if(e.from<0||!cells[e.from].inside)continue;
      const share=moved/vehicle[src],cohort=tag[src]*share,elapsed=age[src]*share;
      da[src]-=elapsed;dt[src]-=cohort;
      if(e.leave===undefined){
        da[dst]+=elapsed;dt[dst]+=cohort;
      }else{
        flows[e.leave].trips+=cohort;
        flows[e.leave].delaySeconds+=elapsed-cohort*60/approaches[e.leave].speed;
      }
    }
    for(let k=0;k<length;k++){
      vehicle[k]+=dv[k];tag[k]+=dt[k];age[k]+=da[k];
      assert.ok(vehicle[k]>=-1e-7&&tag[k]>=-1e-7&&tag[k]<=vehicle[k]+1e-7,'Invalid tagged mass');
    }
    for(const c of cells)assert.ok(occupancy(c)<=c.storage+1e-7,'Cell overflow '+c.id);
    if(!record)continue;
    maxError=Math.max(maxError,Math.abs(initial+arrivals-departures-sum(vehicle)-sum(reservoir)));
    for(const a of approaches){
      const info=stats[a.index],f=flows[a.index],b=info.bins[bin];
      b.count+=f.entries;b.trips+=f.trips;b.delaySeconds+=f.delaySeconds;b.exits+=f.service;
      let queue=0;
      for(const id of a.groupsByMove[0].slice().reverse()){
        const c=cells[id];
        if(stock[id]<=c.capacity*c.dx/c.speed+1e-10)break;
        queue+=c.dx;
      }
      info.q.push(queue);
      if(!['2E','3E'].includes(a.key))continue;
      assert.ok(!a.external&&info.link.length);
      const start=sum(info.cells.map(c=>stock[c.id])),end=sum(info.cells.map(occupancy));
      const link=sum(info.link.map(c=>stock[c.id]))/sum(info.link.map(c=>c.storage));
      near(start+f.upstream-f.service,end,'One-second approach balance');
      assert.ok(link>=-1e-8&&link<=1+1e-8);
      info.trace.push({...f,stock:start,final:end,queue,link,color:colors[a.i][a.phases[0]-1]});
    }
  }
  near(maxError,0,'Maximum flow imbalance');
  const audit={initial,entered:arrivals,exited:departures,final:sum(vehicle)+sum(reservoir),originBacklog:sum(reservoir)};
  if(profile){
    const bins={};
    for(const a of approaches.filter(a=>a.main)){
      bins[a.key]=stats[a.index].bins.map(({count,trips,delaySeconds})=>({
        count,trips,delaySeconds,delay:trips>=1?delaySeconds/trips:null
      }));
    }
    const cellDensity=density.map(band=>cells.map(c=>band[c.id]*1000/(300*c.dx*c.lanes)));
    return {fiveMinute:bins,cellDensity,audit:{...audit,cells:cells.length,maxError,
      massResidual:initial+arrivals-departures-audit.final}};
  }
  for(const [k,v] of Object.entries(audit))near(v,reference.audit[k],k);
  let densityError=0,delayError=0;
  for(const [j,band] of density.entries())for(const c of cells){
    const v=band[c.id]*1000/(300*c.dx*c.lanes),ref=reference.density[j][c.id];
    near(v,ref,'Cell density '+c.id);
    densityError=Math.max(densityError,Math.abs(v-ref));
  }
  const rows={},traces={},side={};
  for(const a of approaches){
    const data=stats[a.index];
    if(!a.main){
      const flow=sum(data.bins.map(b=>b.trips)),delay=sum(data.bins.map(b=>b.delaySeconds));
      side[a.key]={trips:flow,delaySeconds:delay,delay:flow>=1?delay/flow:null,queue:p95(data.q)};
      continue;
    }
    if(data.trace.length){
      const trace=data.trace;
      traces[a.key]={windows:periods.map(([lo,hi])=>summarizeTrace(trace,lo,hi)),
        timeline:Array.from({length:120},(_,j)=>summarizeTrace(trace,10*j,10*j+10))};
    }
    if(reference.queues)for(const [t,q] of data.q.entries())near(q,reference.queues[a.key][t],'Through queue');
    rows[a.key]=data.bins.map((b,j)=>{
      b.delay=b.trips>=1?b.delaySeconds/b.trips:null;
      const ref=reference.bins[a.key][j];
      for(const k of ['count','delaySeconds','trips','delay'])near(b[k],ref[k],a.key+' bin '+(j+1)+' '+k);
      if(ref.delay!==null)delayError=Math.max(delayError,Math.abs(ref.delay-b.delay));
      const link=data.link,capacity=sum(link.map(c=>c.storage));
      const average=sum(link.map(c=>density[j][c.id]/300));
      return {...ref,exits:b.exits,queue:p95(data.q.slice(j*300,j*300+300)),linkPct:capacity?100*average/capacity:null};
    });
  }
  return {rows,traces,side,checks:{...audit,maxError,densityError,delayError}};
}
module.exports={checkFlows,replayBoston,near,summarizeTrace};
