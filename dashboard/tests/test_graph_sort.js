'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {graph,layer,sortFlow,readout,features}=require('../../scripts/sr436_graph_sort.cjs');
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,[a,b].join(' vs '));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const zero=Array(6).fill(0);
function road(){
  const a={key:'0W',main:true,i:0,mix:[.5,.25,.25],phases:[1,2,1]};
  const cells=Array.from({length:4},(_,i)=>({id:i,approach:'0W',group:i?'shared':'link',
    lanes:3,speed:12,dx:20,start:20*i,end:20*(i+1),inside:i>0,storage:12}));
  const edges=[];
  for(let i=0;i<=4;i++)for(let m=0;m<3;m++){
    const e={from:i-1,to:i<4?i:-1,m,weight:1};
    if(i===1)e.enter=0;
    if(i===4){e.leave=0;e.phase=a.phases[m];}
    edges.push(e);
  }
  return {cells,edges,approaches:[a]};
}
function step(mesh,weights,signal='GR',neighbor=2){
  const n=[neighbor,1,0,3,4,1,3,4,1,3,4,1],stock=[neighbor+1,8,8,8];
  const x=Array.from({length:5},()=>[.75,1,.25]).flat();
  const y=x.slice(),z=n.slice();
  const run=layer(mesh,weights);
  const audit=run.step(y,n,stock,[signal]);
  assert.deepEqual(z,n);
  return {x,y,audit};
}
test('sorting moves only accepted mass from blocked shares to active headroom',()=>{
  const f=[.75,1,.25],n=[3,4,1];
  const {out,mass}=sortFlow(f,n,'GRG',.6,.25);
  close(mass,.25);close(out[0],.9375);close(out[1],.75);close(out[2],.3125);
  close(sum(out),sum(f));assert.deepEqual(f,[.75,1,.25]);
  const low=sortFlow([.55,1,.6],[1,2,1],'GRG',.6,.25);
  close(low.mass,.0125);
  assert.equal(sortFlow([.6,1,.6],[1,2,1],'GRG',.6,.25).mass,0);
  assert.throws(()=>sortFlow(f,n,'GRG',.6,.26));
  assert.throws(()=>sortFlow(f,n,'GRG',.2,.2));
  assert.throws(()=>sortFlow([.1,2,2],n,'?RG',.5,.15));
});
test('movement outflow stays within each class CFL envelope on a deterministic grid',()=>{
  for(const x of [0,.01,.75,2,10])for(const y of [0,.2,1.1,5])for(const z of [0,.05,.6,2])
    for(const v of [.1,.55,1])for(const fraction of [0,.08,.25])for(const signal of ['GRG','RGR']){
      const n=[x,y,z],f=n.map(x=>.4*x*v);
      const {out,mass}=sortFlow(f,n,signal,v,fraction);
      close(sum(f),sum(out));
      close(sum(out.map((t,k)=>signal[k]==='G'?t-f[k]:0)),mass);
      for(let i=0;i<3;i++){
        assert.ok(out[i]>=0&&out[i]<=v*n[i]+1e-10);
        assert.ok(signal[i]==='R'?out[i]<=f[i]:out[i]>=f[i]);
      }
    }
});
test('internal links exclude entries, stops, merge nodes, single lanes and dedicated pockets',()=>{
  const g=graph(road());
  assert.deepEqual(g.nodes.map(x=>x.up),[[],[0],[1],[2]]);
  assert.deepEqual(g.nodes.map(x=>x.down),[[1],[2],[3],[]]);
  assert.deepEqual(g.groups.map(x=>x.links),[[6,7,8],[9,10,11]]);
  for(const change of [
    m=>m.cells[2].lanes=1,m=>m.cells[2].group='left',
    m=>m.approaches[0].main=false,m=>m.approaches[0].phases[1]=1,
    m=>m.approaches[0].mix=[.8,0,.2]
  ]){
    const m=road();change(m);assert.equal(graph(m).groups.length,0);
  }
  const merge=road();merge.edges.push({from:0,to:2,m:0,weight:1});
  assert.deepEqual(graph(merge).groups.map(g=>g.from),[2]);
});
test('zero weights are identity. Missing, yellow and uniform colors are masked',()=>{
  for(const [w,c] of [[zero,'GR'],...['G?','?R','YG','RY','GG','RR'].map(code=>[[1,1,1,1,1,1],code])]){
    const {x,y,audit}=step(road(),w,c);
    assert.deepEqual(x,y);assert.equal(audit.changed,0);
    assert.equal(audit.masked,/[?Y]/.test(c)?2:0);
  }
  for(const w of [[],[0,0,0,0,0,NaN],[0,0,0,0,0,4.001]])assert.throws(()=>layer(road(),w));
});
test('message passing responds to the upstream neighbor without changing entry or service flows',()=>{
  const m=road(),w=[0,1,0,0,.5,.4];
  const low=step(m,w,'GR',1),high=step(m,w,'GR',10);
  assert.deepEqual(low.y.slice(0,6),low.x.slice(0,6));assert.deepEqual(low.y.slice(12),low.x.slice(12));
  assert.ok(high.y[6]>low.y[6]&&high.y[7]<low.y[7]);
  assert.deepEqual(high.y.slice(9),low.y.slice(9));
  assert.equal(high.audit.changed,2);assert.ok(high.audit.maxFraction<=.25);
  const h0=features(w,0,2*2/12-1,0,0),h1=features(w,0,2*8/12-1,0,0);
  close(low.x[7]-low.y[7],readout(w,h0,h1));
  for(const i of [6,9])close(sum(low.y.slice(i,i+3)),sum(low.x.slice(i,i+3)));
  const reversed=step(m,w,'RG',1);
  assert.ok(reversed.y[7]>reversed.x[7]);
});

test('on the November network no learned allocation touches an entry, exit or signal edge',{
  skip:!Object.values(require('../../scripts/sr436_plaza_trace.cjs').paths).every(
    f=>require('node:fs').existsSync(require('node:path').join(__dirname,'../..',f)))
},()=>{
  const {net}=require('../../scripts/sr436_plaza_trace.cjs').prepareNovember();
  const mesh=require('../static/florida-simulation-engine.js').network(net,{arterialCapacityVph:2300});
  const g=graph(mesh);
  assert.equal(g.nodes.length,217);assert.equal(g.groups.length,16);
  assert.equal(sum(g.nodes.map(n=>n.up.length)),220);
  assert.deepEqual([...new Set(g.groups.map(x=>x.owner))],['0W','1W','1E','2W','3E','4W','4E','5W']);
  for(const {links,from,to} of g.groups){
    assert.equal(mesh.cells[from].group,'shared');assert.equal(mesh.cells[to].group,'shared');
    assert.equal(mesh.cells[from].approach,mesh.cells[to].approach);
    assert.equal(mesh.cells[from].end,mesh.cells[to].start);
    for(const i of links){
      const e=mesh.edges[i];
      for(const name of ['phase','enter','leave','newMove'])assert.equal(e[name],undefined);
      assert.equal(e.from,from);assert.equal(e.to,to);
    }
  }
});
