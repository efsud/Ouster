/* A deterministic, offline schedule construction environment. No measured
 * KPI targets enter its reward. The CTM and its retained inputs are read-only. */
'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {library}=require('./sr436_sandbox_clock.cjs');
const {makeRun}=require('./sr436_shared_turn.cjs');
const {prepareNovember}=require('./sr436_plaza_trace.cjs');
const {network,clock}=require('../dashboard/static/florida-simulation-engine.js');
const sum=xs=>xs.reduce((s,x)=>s+x,0);
const total=(xs,k)=>sum(xs.map(v=>v[k]));
const tol=1e-6;
const near=(x,y,k)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<tol,k);
const hold=()=>Array(7).fill('hold');
const groups={east:'W',west:'E',main:'WE',side:'NS'};

function checkRun(net,run){
  const {audit:a,bins,density}=run;
  const {cells,approaches,edges}=network(net,{arterialCapacityVph:2300});
  assert.equal(cells.length,217);
  assert.equal(approaches.length,27);
  assert.equal(density.length*300,a.seconds);
  assert.ok(a.maxMass<tol&&a.maxStock<=1+1e-7&&a.maxTags<tol&&a.maxAge<1e-5);
  near(a.initial+a.entered-a.exited,a.final,'Total mass');
  const clocks=net.sites.map(s=>clock(s,0,0,true));
  const hash=createHash('sha256');
  for(let t=0;t<a.seconds;t++)hash.update(clocks.map(f=>f(t)).join(''));
  assert.equal(hash.digest('hex'),a.phaseHash);
  const exits=new Set(edges.filter(e=>e.from>=0&&e.to<0).map(e=>e.leave+'/'+e.m));
  let arrivals=0,departures=0;
  const exposure={};
  assert.deepEqual(Object.keys(bins),approaches.map(v=>v.key));
  for(const arm of approaches){
    const key=arm.key,rows=bins[key],owned=cells.filter(c=>c.approach===key);
    const f=clocks[arm.i];
    let outside=a.originInitial[key];
    assert.equal(rows.length,density.length);
    if(arm.external)assert.ok(arm.direct,'Only direct entry gates can close a source ledger');
    exposure[key]=rows.map((b,j)=>{
      assert.equal(b.activeSeconds,0);
      assert.equal(b.extraOffered,0);
      const roadSeconds=sum(owned.map(c=>{
        const rho=density[j][c.id];
        assert.ok(Number.isFinite(rho)&&rho>=-tol&&rho<=145+tol);
        return rho*c.lanes*c.dx*.3;
      }));
      near(roadSeconds,b.vehicleSeconds,'Density integral '+key);
      near(total(b.moves,'entered'),b.count);
      near(total(b.moves,'served'),b.service);
      near(total(b.moves,'delaySeconds'),b.delaySeconds);
      near(total(b.moves,'trips'),b.trips);
      near(total(b.moves,'outsideS'),b.outsideS);
      near(total(b.moves,'backlog'),b.backlog);
      const demand=arm.external?arm.rate[j]*300:0;
      arrivals+=demand;
      if(arm.external)outside+=demand-b.count;
      near(outside,b.backlog,'Unserved exterior stock '+key);
      assert.ok(b.queueMean>=0&&b.queueMean<=b.queueMax+tol&&b.queueMax<=60+tol);
      return b.moves.map((m,k)=>{
        near(m.arrivals,demand*arm.mix[k],'Movement demand '+key);
        near(m.served+m.heldBySupply,m.offered,'Movement supply '+key);
        assert.ok(m.served>=-tol&&m.heldBySupply>=-tol&&m.trips<=m.served+tol);
        if(exits.has(arm.index+'/'+k))departures+=m.served;
        const phase=arm.phases[k];
        let green=0,unknown=0;
        for(let t=j*300;t<j*300+300;t++){
          const color=f(t)[phase-1];
          green+=+(color==='G');unknown+=+(color==='?');
        }
        if(!k){assert.equal(green,b.green);assert.equal(300-unknown,b.known);}
        if(!green||!arm.mix[k])near(m.served,0,'Ineligible movement served '+key);
        return {phase,green,unknown,active:arm.mix[k]>0};
      });
    });
  }
  near(sum(Object.values(a.originInitial)),a.initialOutside);
  near(sum(Object.values(bins).map(x=>x.at(-1).backlog)),a.originBacklog);
  near(arrivals,a.entered,'Demand ledger');
  near(departures,a.exited,'Exit ledger');
  return {...run,exposure};
}

// All stock, delay and queue terms are accumulated from the simulated
// approaches. One vehicle can be served by several intersections.
function totals(run,keys,first){
  const rows=keys.flatMap(k=>run.bins[k].slice(first-1));
  const m=rows.flatMap(x=>x.moves);
  const all=keys.flatMap(k=>run.exposure[k].slice(first-1).flat()).filter(x=>x.active);
  const trips=total(rows,'trips'),delaySeconds=total(rows,'delaySeconds');
  const road=total(rows,'vehicleSeconds'),wait=total(rows,'outsideS');
  const served=total(rows,'service');
  const queue=total(rows,'queueMean')/rows.length;
  const byTurn=[0,1,2].map(j=>total(rows.map(x=>x.moves[j]),'served'));
  near(sum(byTurn),served);
  return {approaches:keys.length,entries:total(rows,'count'),trips,delaySeconds,
    delay:trips>tol?delaySeconds/trips:null,served,byTurn,queue,
    peak:Math.max(...rows.map(x=>x.queueMax)),demand:total(m,'arrivals'),
    backlog:sum(keys.map(k=>run.bins[k].at(-1).backlog)),
    startingBacklog:sum(keys.map(k=>first===1?run.audit.originInitial[k]:run.bins[k][first-2].backlog)),
    road,wait,time:road+wait,blocked:total(m,'heldBySupply'),
    unknownStock:total(m,'unknownStockS'),unknown:total(all,'unknown'),green:total(all,'green')};
}

function metrics(run,first=1,detail=false){
  const end=run.density.length,keys=Object.keys(run.bins);
  assert.ok(Number.isInteger(first)&&first>=1&&first<=end);
  const out={first,end,final:run.audit.final};
  for(const [key,arms] of Object.entries(groups)){
    out[key]=totals(run,keys.filter(k=>arms.includes(k[1])),first);
  }
  for(const [key,last] of [['east','6W'],['west','0E']]){
    out[key].throughExit=total(run.bins[last].slice(first-1).map(b=>b.moves[0]),'served');
  }
  for(const k of ['served','trips','entries','delaySeconds','demand','time','backlog','unknown','green']){
    near(out.east[k]+out.west[k],out.main[k],'Directional partition '+k);
  }
  near(out.side.backlog+out.main.backlog,run.audit.originBacklog);
  if(detail)out.arms=Object.fromEntries(keys.map(k=>[k,totals(run,[k],first)]));
  return out;
}

// Each change has a strict bound of two in magnitude. The lower-is-better
// cost terms and higher-is-better service terms therefore cannot outweigh
// the five-point penalty for violating any hard guard.
const weights=Object.freeze({
  'main.delay':.30,'main.time':.12,'main.queue':.06,'main.blocked':.04,final:.06,
  'east.served':.04,'west.served':.04,'side.delay':.10,'side.queue':.08,
  'side.time':.08,'side.backlog':.04,'side.served':.04
});
const guard=Object.freeze({
  east:['served','throughExit','backlog'],west:['served','throughExit','backlog'],
  side:['served','trips','delay','queue','backlog','wait']
});
const higher=k=>['served','throughExit','trips'].includes(k);
function reward(base,trial){
  assert.ok(base.first===trial.first&&base.end===trial.end);
  const failures=[],terms={};
  for(const key of Object.keys(groups)){
    assert.equal(trial[key].approaches,base[key].approaches);
    near(trial[key].demand,base[key].demand,'Unequal exogenous demand');
  }
  for(const [group,fields] of Object.entries(guard))for(const k of fields){
    const x=trial[group][k],y=base[group][k];
    assert.ok(Number.isFinite(x)&&Number.isFinite(y),'Missing '+group+'.'+k);
    if((x-y)*(higher(k)?-1:1)>tol)failures.push(group+'.'+k);
  }
  if(trial.final>base.final+tol)failures.push('final');
  for(const [key,weight] of Object.entries(weights)){
    const names=key.split('.');
    const [x,y]=[trial,base].map(r=>names.reduce((a,k)=>a[k],r));
    assert.ok(Number.isFinite(x)&&Number.isFinite(y),'Missing '+key);
    // A zero contribution must survive a JSON checkpoint without becoming -0.
    terms[key]=x===y?0:weight*2*(x-y)*(higher(names.at(-1))?1:-1)/(Math.abs(x)+Math.abs(y)+2);
  }
  const raw=sum(Object.values(terms)),feasible=!failures.length;
  assert.ok(Math.abs(raw)<=2);
  const value=raw-(feasible?0:5);
  return {value,raw,terms,feasible,failures,
    qualifies:feasible&&raw>1e-10&&trial.main.delay<base.main.delay-tol};
}

// The environment never exposes a simulation trace or a later observation
// as a state feature. A decision adds exactly one site to a partial plan.
function environment(options,evaluate){
  assert.equal(options.length,7);
  const masks=options.map(xs=>{
    assert.ok(Array.isArray(xs)&&xs.length&&xs[0]==='hold'&&new Set(xs).size===xs.length);
    return Object.freeze(xs.slice());
  });
  let prefix=null;
  function state(){
    return Object.freeze({prefix:Object.freeze(prefix.slice()),available:masks[prefix.length]??Object.freeze([]),
      terminal:prefix.length===7});
  }
  function reset(){prefix=[];return state();}
  function step(action){
    assert.ok(prefix&&prefix.length<7,'Reset before a new episode');
    assert.ok(masks[prefix.length].includes(action),'Action unavailable for this site');
    const next=prefix.concat(action);
    const value=next.length===7?evaluate(Object.freeze(next.slice())):0;
    assert.ok(Number.isFinite(value),'Invalid terminal reward');
    prefix=next;
    return {state:state(),reward:value};
  }
  return {reset,step};
}

function simulator(){
  const {info,compile}=library(),{net,profile,p}=prepareNovember();
  assert.equal(info.start,p.start);
  const flat=net.sites[6].approaches.E.rate.flatMap(rate=>Array(300).fill(rate));
  const options=Object.freeze(info.rows.map(r=>Object.freeze(r.actions.map(a=>a.code))));
  function simulate(plan,end,mode='timed'){
    assert.ok([4,6,12].includes(end));
    assert.ok(mode==='timed'||mode==='flat');
    const input=compile(net,plan);
    const state=makeRun(input,mode==='timed'?profile:flat,{shared:false});
    const results={};
    for(const checkpoint of [4,6,12])if(checkpoint<=end){
      results[checkpoint]=checkRun(input,state.advance(checkpoint));
    }
    return results;
  }
  return {info,options,simulate};
}
module.exports={hold,checkRun,metrics,reward,weights,guard,environment,simulator};
