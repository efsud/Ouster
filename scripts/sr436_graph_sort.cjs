/* Optional graph layer for the offline November CTM.
 * Called only after the original CTM has allocated downstream supply.
 * It can sort movement stocks on an internal link. It has no actuator,
 * no arrival or travel-time targets and no access to later time steps. */
'use strict';
const assert=require('node:assert/strict');
const EPS=1e-8;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const bounded=x=>Math.max(0,Math.min(1,x));
const near=(a,b)=>Math.abs(a-b)<=EPS;
function features(weights,z,up,down,greenBalance){
  return Math.tanh(weights[0]*z+weights[1]*up+weights[2]*down+weights[3]*greenBalance);
}
function readout(weights,left,right){
  return .25*bounded(weights[4]+weights[5]*(left+right)/2);
}
// The total flow has already been accepted by the receiving cell. Reassign
// part of it only within the available movement-specific sending envelopes.
function sortFlow(f,n,colors,ratio,rho){
  assert.ok(rho>=0&&rho<=.25&&ratio>0&&ratio<=1);
  assert.equal(f.length,n.length);assert.equal(f.length,colors.length);
  const out=Array.from(f);
  let blocked=0,space=0,masked=false;
  for(let k=0;k<f.length;k++){
    assert.ok(f[k]>=-EPS&&n[k]>=-EPS&&f[k]<=n[k]*ratio+EPS);
    if(colors[k]==='R')blocked+=Math.max(0,f[k]);
    else if(colors[k]==='G')space+=Math.max(0,ratio*n[k]-f[k]);
    else masked=true;
  }
  if(masked)return {out,mass:0};
  const mass=rho*Math.min(blocked,space);
  if(mass<1e-14)return {out,mass:0};
  for(let k=0;k<f.length;k++){
    if(colors[k]==='R')out[k]-=mass*Math.max(0,f[k])/blocked;
    else out[k]+=mass*Math.max(0,ratio*n[k]-f[k])/space;
    assert.ok(out[k]>=-EPS&&out[k]<=n[k]*ratio+EPS);
  }
  assert.ok(near(sum(out),sum(f)));
  return {out,mass};
}

function graph({cells,edges,approaches}){
  const owners=new Map(approaches.map(a=>[a.key,a]));
  const nodes=cells.map((c,i)=>{
    assert.equal(i,c.id);
    assert.ok(c.speed>0&&c.dx>=c.speed&&c.storage>0&&owners.has(c.approach));
    return {id:i,up:new Set(),down:new Set(),arcs:[]};
  });
  const incoming=cells.map(()=>[]);
  for(const [idx,e] of edges.entries()){
    if(e.from<0&&e.to<0)throw Error('Invalid CTM arc');
    if(e.from>=0)nodes[e.from].arcs.push(idx);
    if(e.to>=0)incoming[e.to].push(idx);
    if(e.from<0||e.to<0||!(e.weight>0))continue;
    const a=owners.get(cells[e.from].approach);
    if(!(a.mix[e.m]>0))continue;
    nodes[e.from].down.add(e.to);
    nodes[e.to].up.add(e.from);
  }
  const groups=[];
  for(const c of cells){
    const a=owners.get(c.approach),src=nodes[c.id];
    if(!a.main||!c.inside||c.group!=='shared'||c.lanes<2||src.down.size!==1)continue;
    const [id]=src.down;
    const to=cells[id];
    if(to.approach!==c.approach||to.group!=='shared'||to.lanes!==c.lanes||!to.inside||!near(c.end,to.start))continue;
    const valid=src.arcs.every(i=>{
      const e=edges[i];
      return e.to===id&&e.weight===1&&e.phase===undefined&&e.enter===undefined&&
        e.leave===undefined&&e.newMove===undefined;
    });
    if(!valid||incoming[id].length!==src.arcs.length)continue;
    const active=src.arcs.filter(i=>a.mix[edges[i].m]>0);
    const movements=active.map(i=>edges[i].m);
    const phases=movements.map(m=>a.phases[m]);
    if(new Set(phases).size<2||active.length<2)continue;
    assert.equal(new Set(movements).size,active.length);
    assert.ok(phases.every(p=>Number.isInteger(p)&&p>=1&&p<=8));
    groups.push({from:c.id,to:id,ratio:c.speed/c.dx,owner:a.key,site:a.i,links:active,movements,phases});
  }
  return {nodes:nodes.map(v=>({id:v.id,up:[...v.up],down:[...v.down]})),groups};
}

function layer(mesh,coefficients){
  const w=Array.from(coefficients);
  assert.ok(w.length===6&&w.every(x=>Number.isFinite(x)&&Math.abs(x)<=4));
  const {nodes,groups}=graph(mesh);
  const size=mesh.cells.length;
  const scale=mesh.cells.map(c=>2/c.storage);
  const z=new Float64Array(size);
  const mean=(ids,i)=>ids.length?sum(ids.map(k=>z[k]))/ids.length:z[i];
  function hidden(id,n,group,colors){
    const node=nodes[id];
    let mass=0,balance=0;
    for(const [k,m] of group.movements.entries()){
      const value=Math.max(0,n[3*id+m]);
      balance+=colors[k]==='G'?value:-value;mass+=value;
    }
    return features(w,z[id],mean(node.up,id),mean(node.down,id),mass?balance/mass:0);
  }
  function step(accepted,n,stock,signals){
    assert.ok(n.length===size*3&&accepted.length===mesh.edges.length&&stock.length===size);
    for(let i=0;i<size;i++){
      const used=stock[i];
      assert.ok(used>=-EPS&&used<=mesh.cells[i].storage+EPS&&near(n[3*i]+n[3*i+1]+n[3*i+2],used));
      z[i]=Math.max(-1,Math.min(1,used*scale[i]-1));
    }
    const audit={opportunities:0,changed:0,mass:0,maxFraction:0,masked:0};
    for(const g of groups){
      const colors=g.phases.map(p=>signals[g.site][p-1]);
      if(colors.some(x=>x!=='G'&&x!=='R')){audit.masked++;continue;}
      if(!colors.includes('G')||!colors.includes('R'))continue;
      audit.opportunities++;
      const rate=readout(w,hidden(g.from,n,g,colors),hidden(g.to,n,g,colors));
      audit.maxFraction=Math.max(audit.maxFraction,rate);
      if(!rate)continue;
      const f=g.links.map(i=>accepted[i]),stocks=g.movements.map(m=>n[3*g.from+m]);
      const {mass,out}=sortFlow(f,stocks,colors,g.ratio,rate);
      if(!mass)continue;
      audit.changed++;audit.mass+=mass;
      for(const [k,i] of g.links.entries())accepted[i]=out[k];
    }
    return audit;
  }
  return {step,count:groups.length};
}
module.exports={graph,layer,sortFlow,features,readout};
