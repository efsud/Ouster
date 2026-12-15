/* Read-only SR-436 replay with passive counters at Plaza westbound.
 * Keep the archived solver immutable. Match every recorded-hour interface,
 * density and gate score before interpreting any warm-up sensitivity. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {network,clock,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const {group}=require('./sr436_westbound.cjs');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const {revisedInput}=require('./sr436_phase_replay.cjs');
const {near}=require('./sr436_phase_flow.cjs');
const root=path.resolve(__dirname,'..');
const load=p=>JSON.parse(fs.readFileSync(path.join(root,p)));
const key=r=>r.i+(r.direction==='westbound'?'E':'W');
const sum=a=>a.reduce((s,v)=>s+v,0);
const zeros=n=>new Float64Array(n);
const intervals=fn=>Array.from({length:12},fn);
const paths={
  geometry:'data/mgctm/validation-20261124-20261208T200100/frozen-model.json',
  recording:'data/mgctm/validation-20261124-20261208T200100/nov24-ctm.json',
  arrivals:'data/mgctm/westbound-replay/nov-arrivals.json',
  signals:'data/mgctm/phase-study-20261214/nov-signals.json',
  dashboard:'dashboard/static/florida-simulation-westbound.local.json',
  observations:'data/mgctm/ctm-followup-20261214/nov-plaza-traversals.json'
};
function prepareNovember(){
  const archive=load(paths.dashboard),p=archive.periods.nov,obs=load(paths.observations);
  const fixed=load(paths.geometry),record=load(paths.recording),arrivals=load(paths.arrivals);
  const signals=load(paths.signals);
  assert.equal(record.clock,'receipt_debursted');
  assert.equal(new Date(record.start*1000).toISOString().slice(0,10),'2026-11-24');
  for(const x of [p,obs,arrivals,signals])assert.equal(x.start,record.start);
  assert.equal(p.rows.length,168);
  assert.equal(archive.selection.share,.25);
  assert.equal(archive.selection.width,1);
  assert.deepEqual(fixed.physics,{arterialCapacityVph:2300});
  const net=revisedInput(replayInputs(fixed.geometry,record),signals);
  const profile=group(arrivals.counts,1,.25);
  const boundary=p.rows.filter(r=>key(r)==='6E');
  assert.equal(boundary.length,12);
  net.sites[6].approaches.E.rate=boundary.map((r,j)=>{
    const count=sum(arrivals.counts.slice(300*j,300*j+300));
    assert.ok(r.boundary&&count===r.ref.count&&r.bin===j+1);
    return count/300;
  });
  const approach=p.rows.filter(r=>key(r)==='4E');
  assert.equal(approach.length,12);
  for(const [j,r] of approach.entries()){
    assert.equal(r.bin,j+1);
    for(const [k,field] of [['entries','count'],['completions','n']])
      assert.equal(sum(obs[k].slice(j*60,j*60+60)),r.ref[field]);
    assert.equal(obs.rows[j].all.n,r.ref.n);
    near(obs.rows[j].all.seconds,r.ref.delay*r.ref.n,'Completion delay');
  }
  return {net,profile,p,obs};
}

// Generate the baseline fluxes in two passes. Mass moves once per second.
// Label only material which crossed the 70 m interface during the hour.
// Keep its first time moment without reconstructing individual vehicles.
function replay(net,profile,preRoll=warmup){
  assert.ok(Number.isInteger(preRoll)&&preRoll>=0&&preRoll<=3600);
  assert.equal(profile.length,3600);
  assert.ok(profile.every(x=>Number.isFinite(x)&&x>=0));
  const {cells,edges,approaches,sources}=network(net,{arterialCapacityVph:2300});
  assert.equal(cells.length,217);
  const signals=net.sites.map(site=>clock(site,0,0,true));
  const plaza=approaches.find(a=>a.key==='4E');
  assert.equal(plaza.phases[0],2);
  assert.equal(plaza.speed,17.8816);
  const link=cells.filter(c=>c.approach===plaza.key&&!c.inside);
  assert.deepEqual(plaza.inside.map(i=>cells[i].start),[-70,-50,-30]);
  for(let j=0;j<12;j++)near(sum(profile.slice(300*j,300*j+300)),300*net.sites[6].approaches.E.rate[j],'External demand');
  const C=cells.length,N=C*3,stock=zeros(N),pending=zeros(sources.length);
  const tags=zeros(N),seconds=zeros(N),flow=zeros(edges.length);
  const quantity=zeros(C),fraction=zeros(C),limit=zeros(C),request=zeros(C);
  const change=zeros(N),dt=zeros(N),ds=zeros(N);
  const density=intervals(()=>Array(C).fill(0));
  const bins=Object.fromEntries(approaches.map(a=>[a.key,intervals(()=>({count:0,trips:0,delaySeconds:0}))]));
  const trace=[];
  const balance=()=>sum(stock)+sum(pending);
  const amount=id=>stock[id*3]+stock[id*3+1]+stock[id*3+2];
  const routes=edges.map(e=>({...e,fromKey:cells[e.from]?.approach,toKey:cells[e.to]?.approach,
    entry:approaches[e.enter]?.key,exit:approaches[e.leave]?.key,
    src:3*e.from+e.m,dst:3*e.to+(e.newMove??e.m)}));
  let entered=0,exited=0,maxError=0,initial,originInitial,openingLink,openingSegment,preIn=0,preOut=0;
  for(let t=-preRoll;t<3600;t++){
    const record=t>=0,j=Math.max(0,Math.floor(t/300)),colors=signals.map(fn=>fn(t));
    request.fill(0);change.fill(0);dt.fill(0);ds.fill(0);
    if(record)for(let k=0;k<N;k++)seconds[k]+=tags[k];
    for(const c of cells){
      const i=c.id,n=quantity[i]=amount(i);
      if(record)density[j][i]+=n*1000/(300*c.dx*c.lanes);
      fraction[i]=n>0?Math.min(c.speed/c.dx,c.capacity/n):0;
      limit[i]=Math.max(0,Math.min(c.capacity,c.wave*(c.storage-n)/c.dx));
    }
    const segment=sum(plaza.inside.map(i=>quantity[i])),upstream=sum(link.map(c=>quantity[c.id]));
    if(t===0){
      initial=balance();originInitial=sum(pending);openingLink=upstream;openingSegment=segment;
      near(preIn-preOut,initial,'Warm-up mass');
    }
    const line={phase:colors[4][1],upstream,segment,fromPalm:0,fromSide:0,entry:0,exit:0,
      trips:0,delaySeconds:0,receivingLoss:0,queue:0,entryLoss:0};
    for(let k=plaza.inside.length-1;k>=0;k--){
      const c=cells[plaza.inside[k]];
      if(quantity[c.id]<=c.capacity*c.dx/c.speed+1e-10)break;
      line.queue+=c.dx;
    }
    for(let i=0;i<sources.length;i++){
      const {a,m}=sources[i],supply=a.mix[m]*(record&&a.key==='6E'?profile[t]:a.rate[j]);
      pending[i]+=supply;
      if(record)entered+=supply;else preIn+=supply;
    }
    for(let i=0;i<routes.length;i++){
      const e=routes[i];
      flow[i]=e.phase&&colors[e.site][e.phase-1]!=='G'?0:
        e.from<0?pending[e.source]:fraction[e.from]*stock[e.src]*e.weight;
      if(e.to>=0)request[e.to]+=flow[i];
    }
    for(let i=0;i<routes.length;i++){
      if(flow[i]===0)continue;
      const e=routes[i],{src,dst}=e;
      const moved=flow[i]*(e.to<0?1:Math.min(1,limit[e.to]/request[e.to]));
      if(e.from<0)pending[e.source]-=moved;else change[src]-=moved;
      if(e.to>=0)change[dst]+=moved;else if(record)exited+=moved;else preOut+=moved;
      if(!record)continue;
      if(e.toKey==='4E'&&e.fromKey!=='4E'){
        assert.ok(['5E','5N','5S'].includes(e.fromKey));
        line[e.fromKey==='5E'?'fromPalm':'fromSide']+=moved;
      }
      if(e.entry){
        bins[e.entry][j].count+=moved;dt[dst]+=moved;
        if(e.entry==='4E'){line.entry+=moved;line.entryLoss+=flow[i]-moved;}
      }
      if(e.from<0||!cells[e.from].inside)continue;
      const share=moved/stock[src],mass=tags[src]*share,age=seconds[src]*share;
      dt[src]-=mass;ds[src]-=age;
      if(e.exit){
        const delay=age-mass*60/approaches[e.leave].speed;
        const b=bins[e.exit][j];
        b.trips+=mass;b.delaySeconds+=delay;
        if(e.exit==='4E'){
          line.exit+=moved;line.trips+=mass;line.delaySeconds+=delay;
          line.receivingLoss+=flow[i]-moved;
        }
      }else{dt[dst]+=mass;ds[dst]+=age;}
    }
    for(let k=0;k<N;k++){
      stock[k]+=change[k];tags[k]+=dt[k];seconds[k]+=ds[k];
      assert.ok(stock[k]>=-1e-7&&tags[k]>=-1e-7&&tags[k]<=stock[k]+1e-7&&seconds[k]>=-1e-6);
    }
    for(const c of cells)assert.ok(amount(c.id)<=c.storage+1e-7);
    assert.ok(pending.every(v=>v>=-1e-7));
    maxError=Math.max(maxError,Math.abs(preIn+entered-preOut-exited-balance()));
    if(record){
      near(upstream+line.fromPalm+line.fromSide-line.entry,sum(link.map(c=>amount(c.id))),'Palm–Plaza link');
      near(segment+line.entry-line.exit,sum(plaza.inside.map(amount)),'Plaza segment');
      trace.push(line);
    }
  }
  near(maxError,0,'Balance including warm-up');
  for(const rows of Object.values(bins))for(const b of rows)b.delay=b.trips>=1?b.delaySeconds/b.trips:null;
  const audit={preRoll,preIn,preOut,initial,originInitial,openingLink,openingSegment,
    entered,exited,final:balance(),originFinal:sum(pending),maxError};
  return {audit,bins,density,trace};
}

function verifyBaseline(result,p){
  assert.equal(result.audit.preRoll,warmup);
  assert.equal(result.trace.length,3600);
  const keys=new Set();
  for(const r of p.rows){
    const id=key(r)+'-'+r.bin;
    assert.ok(!keys.has(id));keys.add(id);
    for(const field of ['count','trips','delaySeconds','delay'])
      near(result.bins[key(r)][r.bin-1][field],r.timed[field],id+' '+field);
  }
  assert.equal(keys.size,168);
  assert.equal(result.density.length,12);
  for(const [j,row] of result.density.entries()){
    assert.equal(row.length,217);
    row.forEach((x,i)=>near(x,p.density.timed[j][i],'Density'));
  }
}
module.exports={prepareNovember,replay,verifyBaseline,paths,key,load,root};
