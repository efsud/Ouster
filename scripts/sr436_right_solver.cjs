/* Right-turn sensitivity adapted from the frozen sr436_shared_turn control. Demand and phases are inputs.
 * Neither traffic targets nor fitted delay adjustments enter this solver. */
'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {network,clock,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const {throughQueue}=require('./sr436_plaza_discharge.cjs');
const {p95}=require('./sr436_phase_replay.cjs');
const zero=n=>new Float64Array(n);
const sum=xs=>xs.reduce((s,x)=>s+x,0);
const eps=1e-7;
const perVehicle=(c,n)=>n>0?Math.min(c.speed/c.dx,c.capacity/n):0;

// In the terminal cell only, the green right-turn sending rate can be
// smaller than the shared capacity share. Recompute receiving competition
// with the reduced offer. No reassignment to other turns or special green.
function rightRate(base,cap,dx,color){
  if(color!=='G')return 0;
  return cap==null?base:Math.min(base,cap/dx);
}

function movement(){
  return {entered:0,served:0,trips:0,delaySeconds:0,offered:0,heldBySupply:0,
    greenStockS:0,redStockS:0,yellowStockS:0,unknownStockS:0,arrivals:0,outsideS:0,backlog:0};
}
function sample(){
  return {count:0,service:0,trips:0,delaySeconds:0,known:0,green:0,queues:[],
    extraOffered:0,activeSeconds:0,withheldOffer:0,backlog:0,outsideS:0,vehicleSeconds:0,moves:[movement(),movement(),movement()]};
}
function summarize(b){
  const {queues,...data}=b;
  assert.equal(queues.length,300);
  for(const [total,k] of [['count','entered'],['service','served'],['trips','trips'],
    ['delaySeconds','delaySeconds'],['backlog','backlog'],['outsideS','outsideS']]){
    assert.ok(Math.abs(b[total]-sum(b.moves.map(x=>x[k])))<eps,'Movement totals');
  }
  return {...data,delay:b.trips>=1?b.delaySeconds/b.trips:null,
    queueMean:sum(queues)/300,queue95:p95(queues),queueMax:Math.max(...queues)};
}
function makeRun(input,profile,caps={}){
  // Caps are the only new parameter. The phase clock is immutable.
  const net=structuredClone(input),boston=Array.from(profile);
  assert.equal(net.sites.length,7);
  assert.equal(boston.length,3600);
  assert.ok(boston.every(v=>Number.isFinite(v)&&v>=0));
  const {cells,edges,approaches,sources}=network(net,{arterialCapacityVph:2300});
  assert.equal(cells.length,217);
  assert.equal(approaches.length,27);
  const clocks=net.sites.map(s=>clock(s,0,0,true)),hash=createHash('sha256');
  const byCell=Object.fromEntries(approaches.map(a=>[a.key,a.index]));
  for(const a of approaches){
    a.chain=a.groupsByMove[0].map(i=>cells[i]);
    assert.equal(a.chain[0].start,-70);assert.equal(a.chain.at(-1).end,-10);
    assert.ok(a.rate.length===12&&a.rate.every(x=>Number.isFinite(x)&&x>=0));
    assert.ok(Math.abs(sum(a.mix)-1)<eps);
  }
  for(const c of cells){
    assert.ok(c.dx>=Math.max(c.speed,c.wave)&&c.lanes>=1&&c.storage>0);
    c.owner=byCell[c.approach];
  }
  for(const [key,v] of Object.entries(caps)){
    const a=approaches[byCell[key]];
    assert.ok(a&&a.mix[2]>0&&Number.isFinite(v)&&v>2.5&&v<=a.speed,'Invalid right-turn limit');
    const c=cells[a.stop[2]];
    assert.equal(c.dx,a.main?20:15);
    assert.equal(c.end,-10);
    assert.equal(a.phases[2],a.phases[0]);
    assert.equal(a.speed,a.main?17.8816:11.176);
  }
  const arcs=edges.map((e,i)=>({...e,i,src:3*e.from+e.m,dst:3*e.to+(e.newMove??e.m),
    tracked:e.from>=0&&cells[e.from].inside}));
  const C=cells.length,N=C*3;
  const n=zero(N),tags=zero(N),age=zero(N),dn=zero(N),dt=zero(N),da=zero(N),outside=zero(sources.length);
  const stock=zero(C),rate=zero(C),supply=zero(C),request=zero(C),sent=zero(C),received=zero(C);
  const offered=zero(edges.length),density=[],rows=approaches.map(()=>[]);
  const mass=()=>sum(n)+sum(outside);
  let t=-warmup,preIn=0,preOut=0,entered=0,exited=0,initial,initialOutside,originInitial;
  let crossed=0,completed=0,elapsed=0,finishedTime=0,maxMass=0,maxTags=0,maxAge=0,maxStock=0;
  const slots=(a,m,v)=>sum(a.groupsByMove[m].map(i=>v[3*i+m]));
  const ledger=Object.fromEntries(approaches.map(a=>[a.key,[]]));
  const previous=Object.fromEntries(approaches.map(a=>[a.key,[0,0,0]]));
  const rtRate=zero(C);
  let maxClass=0;
  function step(){
    const record=t>=0,j=Math.max(0,Math.floor(t/300));
    if(t===0){
      initial=mass();initialOutside=sum(outside);
      originInitial=Object.fromEntries(approaches.map(a=>[a.key,0]));
      for(const [k,s] of sources.entries())originInitial[s.a.key]+=outside[k];
    }
    if(record&&t%300===0){
      assert.ok(Math.abs(sum(boston.slice(t,t+300))-net.sites[6].approaches.E.rate[j]*300)<eps);
      density.push(Array(C).fill(0));
      for(const list of rows)list.push(sample());
    }
    const colors=clocks.map(fn=>fn(t));
    if(record)hash.update(colors.join(''));
    for(const array of [dn,dt,da,sent,received,request])array.fill(0);
    for(const c of cells){
      const i=c.id,s=stock[i]=n[3*i]+n[3*i+1]+n[3*i+2];
      rate[i]=perVehicle(c,s);
      supply[i]=Math.max(0,Math.min(c.capacity,c.wave*(c.storage-s)/c.dx));
      if(record){
        rows[c.owner][j].vehicleSeconds+=s;
        density[j][i]+=s*1000/(c.dx*c.lanes*300);
      }
    }
    if(record){
      elapsed+=sum(tags);
      for(let k=0;k<N;k++)age[k]+=tags[k];
      for(const a of approaches){
        const b=rows[a.index][j],signal=colors[a.i],through=signal[a.phases[0]-1];
        b.known+=Number(through!=='?');b.green+=Number(through==='G');
        b.queues.push(throughQueue(a.chain,stock));
        for(let m=0;m<3;m++){
          const code=signal[a.phases[m]-1];
          const key={G:'greenStockS',Y:'yellowStockS',R:'redStockS','?':'unknownStockS'}[code];
          assert.ok(key);
          b.moves[m][key]+=n[3*a.stop[m]+m];
        }
        const id=a.stop[2],cell=cells[id];
        const adjusted=rightRate(rate[id],caps[a.key],cell.dx,signal[a.phases[2]-1]);
        rtRate[id]=adjusted;
        if(adjusted>0&&adjusted<rate[id]){
          const withheld=(rate[id]-adjusted)*n[3*id+2];
          b.withheldOffer+=withheld;
          if(withheld>1e-10)b.activeSeconds++;
        }
      }
    }
    for(const [k,{a,m}] of sources.entries()){
      const v=(record&&a.key==='6E'?boston[t]:a.rate[j])*a.mix[m];
      if(record){
        const b=rows[a.index][j];
        b.outsideS+=outside[k];b.moves[m].outsideS+=outside[k];b.moves[m].arrivals+=v;
        entered+=v;
      }else preIn+=v;
      outside[k]+=v;
    }
    for(const e of arcs){
      const v=e.phase&&colors[e.site][e.phase-1]!=='G'?0:
        e.from<0?outside[e.source]:
        (record&&e.leave!==undefined&&e.m===2?rtRate[e.from]:rate[e.from])*n[e.src]*e.weight;
      offered[e.i]=v;
      if(e.to>=0)request[e.to]+=v;
    }
    for(const e of arcs){
      const v=offered[e.i];
      if(!v)continue;
      const moved=v*(e.to<0?1:Math.min(1,supply[e.to]/request[e.to]));
      assert.ok(moved>=-eps&&moved<=v+eps);
      if(e.from<0)outside[e.source]-=moved;
      else{dn[e.src]-=moved;sent[e.from]+=moved;}
      if(e.to>=0){dn[e.dst]+=moved;received[e.to]+=moved;}
      else if(record)exited+=moved;else preOut+=moved;
      if(e.leave!==undefined)assert.equal(colors[e.site][e.phase-1],'G');
      if(!record)continue;
      if(e.enter!==undefined){
        const b=rows[e.enter][j];
        b.count+=moved;b.moves[e.newMove??e.m].entered+=moved;
        dt[e.dst]+=moved;crossed+=moved;
      }
      if(!e.tracked)continue;
      const f=moved/n[e.src],trip=tags[e.src]*f,time=age[e.src]*f;
      dt[e.src]-=trip;da[e.src]-=time;
      if(e.leave===undefined){dt[e.dst]+=trip;da[e.dst]+=time;continue;}
      const a=approaches[e.leave],b=rows[a.index][j],m=b.moves[e.m];
      const delay=time-trip*60/a.speed;
      b.service+=moved;b.trips+=trip;b.delaySeconds+=delay;
      m.served+=moved;m.trips+=trip;m.delaySeconds+=delay;m.offered+=v;m.heldBySupply+=v-moved;
      completed+=trip;finishedTime+=time;
    }
    for(let k=0;k<N;k++){
      n[k]+=dn[k];tags[k]+=dt[k];age[k]+=da[k];
      assert.ok(n[k]>=-eps&&tags[k]>=-eps&&tags[k]<=n[k]+eps&&age[k]>=-eps,'Negative stock or invalid time tag');
    }
    for(const c of cells){
      const i=c.id,next=n[3*i]+n[3*i+1]+n[3*i+2];
      assert.ok(next<=c.storage+eps);
      assert.ok(sent[i]<=Math.min(stock[i]*c.speed/c.dx,c.capacity)+eps&&received[i]<=supply[i]+eps);
      assert.ok(Math.abs(next-stock[i]-received[i]+sent[i])<eps);
      maxStock=Math.max(maxStock,next/c.storage);
    }
    assert.ok(outside.every(x=>x>=-eps));
    maxMass=Math.max(maxMass,Math.abs(preIn+entered-preOut-exited-mass()));
    if(record){
      if(t%300===299)for(const a of approaches){
        const b=rows[a.index][j];
        ledger[a.key].push(b.moves.map((m,index)=>{
          const start=previous[a.key][index],end=slots(a,index,tags);
          maxClass=Math.max(maxClass,Math.abs(start+m.entered-m.trips-end));
          previous[a.key][index]=end;
          return {start,end};
        }));
      }
      maxTags=Math.max(maxTags,Math.abs(crossed-completed-sum(tags)));
      maxAge=Math.max(maxAge,Math.abs(elapsed-finishedTime-sum(age)));
      if(t%300===299)for(const [k,{a,m}] of sources.entries()){
        const b=rows[a.index][j];b.backlog+=outside[k];b.moves[m].backlog+=outside[k];
      }
    }
    t++;
  }
  function advance(endBin){
    assert.ok(Number.isInteger(endBin)&&endBin>=1&&endBin<=12&&endBin*300>t);
    while(t<endBin*300)step();
    assert.ok(maxMass<1e-6&&maxTags<1e-6&&maxAge<1e-5,'Conservation failed');
    const bins=Object.fromEntries(approaches.map(a=>[a.key,rows[a.index].map(summarize)]));
    assert.ok(maxClass<1e-7);
    const audit={maxClass,initial,initialOutside,originInitial,entered,exited,final:mass(),originBacklog:sum(outside),
      seconds:t,phaseHash:hash.copy().digest('hex'),maxMass,maxTags,maxAge,maxStock};
    assert.ok(Math.abs(initial+entered-exited-audit.final)<1e-6);
    return structuredClone({audit,bins,density,ledger});
  }
  return {advance};
}
module.exports={makeRun,rightRate};
