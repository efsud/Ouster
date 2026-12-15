/* Replay the locked network with local Plaza parameters and passive Hattaway
 * gates. The archival solver and its dependency hashes are left untouched. */
'use strict';
const assert=require('node:assert/strict');
const {network,clock,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const speed=17.8816;
const sum=a=>a.reduce((s,v)=>s+v,0);
const series=make=>Array.from({length:12},make);
const zeros=n=>new Float64Array(n);
const stats=()=>series(()=>({count:0,trips:0,delaySeconds:0}));
const finish=b=>{b.delay=b.trips>=1?b.delaySeconds/b.trips:null;};
const state=c=>c==='G'?'green':c==='?'?'unknown':'redYellow';

// Cached westbound road sections measured from the Plaza sensor longitude.
// The 40 mph observation reference is unchanged when simulated speeds vary.
function configure(cells,{layout='base',cruise=speed,scope='inside',capacity=2300}={}){
  assert.ok(['base','four','mapped'].includes(layout)&&['inside','approach'].includes(scope));
  assert.ok(cruise>0&&cruise<=speed&&capacity>0&&capacity<=2300);
  const changed=[];
  for(const c of cells.filter(c=>c.approach==='4E')){
    const x=-(c.start+c.end)/2;
    const lanes=layout==='base'?5:layout==='four'?4:x<31.7?4:x<81.6?5:x<152.1?4:3;
    const v=c.inside||scope==='approach'?cruise:speed;
    const q=(c.inside?capacity:2300)/3600;
    const wave=q/(.145-q/v);
    assert.ok(wave>0&&c.dx>=Math.max(v,wave));
    Object.assign(c,{lanes,speed:v,wave,capacity:lanes*q,storage:c.dx*lanes*.145});
    changed.push({id:c.id,lanes,v,capacity:lanes*q*3600});
  }
  assert.equal(changed.length,10);
  return changed;
}

// A counter follows mass and its first time moment through a set of cells.
// A vehicle entering several nested segments is counted once in each layer.
// These observers never write to physical stocks or sending/receiving limits.
function observer(size,metres){
  const mass=zeros(size),age=zeros(size),dm=zeros(size),da=zeros(size);
  return {
    start(){for(let k=0;k<size;k++)age[k]+=mass[k];},
    add(dst,amount,record){dm[dst]+=amount;record.count+=amount;},
    move(src,dst,share,record){
      const n=share*mass[src],elapsed=share*age[src];
      dm[src]-=n;da[src]-=elapsed;
      if(record){record.trips+=n;record.delaySeconds+=elapsed-n*metres/speed;}
      else{dm[dst]+=n;da[dst]+=elapsed;}
    },
    commit(n){
      for(let k=0;k<size;k++){
        mass[k]+=dm[k];age[k]+=da[k];
        assert.ok(mass[k]>=-1e-7&&mass[k]<=n[k]+1e-7);
      }
      dm.fill(0);da.fill(0);
    }
  };
}
function solve(net,profile,settings={}){
  assert.equal(profile.length,3600);
  const {cells,approaches,sources,edges}=network(net,{arterialCapacityVph:2300});
  const plaza=configure(cells,settings);
  const clocks=net.sites.map(s=>clock(s,0,0,true));
  assert.equal(cells.length,217);
  const N=cells.length*3,n=zeros(N),dn=zeros(N),reservoir=zeros(sources.length);
  const density=series(()=>Array(cells.length).fill(0)),send=zeros(cells.length),recv=send.slice(),request=send.slice();
  const offer=zeros(edges.length),primary=observer(N,60);
  const bins=Object.fromEntries(approaches.map(a=>[a.key,stats()]));
  const short={30:stats(),50:stats()};
  const local=[30,50].map(g=>({g,tag:observer(N,g-10)}));
  const colors=['green','redYellow','unknown'];
  const groups=Object.fromEntries(colors.map(c=>[c,{tag:observer(N,60),rows:stats()}]));
  const tags=[primary,...local.map(x=>x.tag),...colors.map(c=>groups[c].tag)];
  const localArms=new Set(['1E','4E']);
  for(const k of localArms)assert.deepEqual(cells.filter(c=>c.approach===k&&c.inside).map(c=>c.start),[-70,-50,-30]);
  const fixedEdges=edges.map(e=>({...e,fromCell:cells[e.from],toCell:cells[e.to],
    entry:approaches[e.enter]?.key,exit:approaches[e.leave]?.key}));
  let initial,entered=0,exited=0,maxError=0;
  const balance=()=>sum(n)+sum(reservoir);
  for(let t=-warmup;t<3600;t++){
    if(t===0)initial=balance();
    const j=Math.max(0,Math.floor(t/300)),record=t>=0,signals=clocks.map(f=>f(t));
    if(record)for(const tag of tags)tag.start();
    request.fill(0);dn.fill(0);
    for(const c of cells){
      const i=c.id,total=n[3*i]+n[3*i+1]+n[3*i+2];
      assert.ok(total>=-1e-7&&total<=c.storage+1e-7);
      if(record)density[j][i]+=total*1000/(300*c.dx*c.lanes);
      send[i]=total>0?Math.min(c.speed/c.dx,c.capacity/total):0;
      recv[i]=Math.max(0,Math.min(c.capacity,c.wave*(c.storage-total)/c.dx));
    }
    for(const [l,{a,m}] of sources.entries()){
      const flow=(record&&a.key==='6E'?profile[t]:a.rate[j])*a.mix[m];
      reservoir[l]+=flow;
      if(record)entered+=flow;
    }
    for(let i=0;i<fixedEdges.length;i++){
      const e=fixedEdges[i];
      const amount=e.phase&&signals[e.site][e.phase-1]!=='G'?0:
        e.from<0?reservoir[e.source]:send[e.from]*n[3*e.from+e.m]*e.weight;
      offer[i]=amount;
      if(e.to>=0)request[e.to]+=amount;
    }
    for(let i=0;i<fixedEdges.length;i++){
      if(!offer[i])continue;
      const e=fixedEdges[i],moved=offer[i]*(e.to<0?1:Math.min(1,recv[e.to]/request[e.to]));
      const src=3*e.from+e.m,dst=3*e.to+(e.newMove??e.m);
      if(e.from<0)reservoir[e.source]-=moved;else dn[src]-=moved;
      if(e.to>=0)dn[dst]+=moved;else if(record)exited+=moved;
      if(!record)continue;
      if(e.entry){
        primary.add(dst,moved,bins[e.entry][j]);
        if(e.entry==='4E'){
          const group=groups[state(signals[4][1])];
          group.tag.add(dst,moved,group.rows[j]);
        }
      }
      if(!e.fromCell?.inside)continue;
      const share=moved/n[src],exit=e.exit?bins[e.exit][j]:null;
      primary.move(src,dst,share,exit);
      if(e.fromCell.approach==='4E'){
        for(const c of colors)groups[c].tag.move(src,dst,share,exit?groups[c].rows[j]:null);
      }
      if(e.fromCell.approach==='1E'){
        for(const {g,tag} of local){
          if(e.toCell?.approach==='1E'&&e.toCell.start===-g)tag.add(dst,moved,short[g][j]);
          if(e.fromCell.start>=-g)tag.move(src,dst,share,exit?short[g][j]:null);
        }
      }
    }
    for(let k=0;k<N;k++){n[k]+=dn[k];assert.ok(n[k]>=-1e-7);}
    if(record){
      for(const tag of tags)tag.commit(n);
      maxError=Math.max(maxError,Math.abs(initial+entered-exited-balance()));
    }
  }
  assert.ok(maxError<1e-6);
  const platoons=Object.fromEntries(colors.map(c=>[c,groups[c].rows]));
  for(const set of [bins,short,platoons])for(const rows of Object.values(set))rows.forEach(finish);
  for(const [j,r] of bins['4E'].entries())for(const k of ['count','trips','delaySeconds']){
    assert.ok(Math.abs(sum(colors.map(c=>platoons[c][j][k]))-r[k])<1e-6);
  }
  return {bins,short,platoons,density,plaza,audit:{initial,entered,exited,final:balance(),maxError}};
}
module.exports={solve,configure,speed};
