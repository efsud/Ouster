'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const assign=require('../static/feasible-assignment.js');
const {endpointTurn,overlaps,review}=require('../static/florida-access.js');
const inventory=require('../static/sr436-access.json');
const edge=(a,b,priority)=>({a:{index:a},b:{index:b},priority});

test('assignment agrees with exhaustive maximum-cardinality then minimum-cost solutions',()=>{
 let rand=7;
 const draw=()=>((rand=rand*48271%2147483647)%7);
 for(let trial=0;trial<170;trial++){
  const edges=[];
  for(let i=0;i<4;i++)for(let j=0;j<4;j++)if(draw()<4)edges.push(edge(i,j,draw()));
  let max=-1,min=Infinity;
  function check(i,used,n,c){
   if(i===4){if(n>max || n===max&&c<min){max=n;min=c;}return;}
   check(i+1,used,n,c);
   for(const e of edges.filter(e=>e.a.index===i && !used.has(e.b.index))){
    used.add(e.b.index);check(i+1,used,n+1,c+e.priority);used.delete(e.b.index);
   }
  }
  check(0,new Set(),0,0);
  const solution=assign(edges);
  assert.equal(solution.length,max);assert.equal(solution.reduce((n,e)=>n+e.priority,0),min);
 }
});
const gate={direction:'eastbound',x:4,y:-4,ux:0,uy:-1,inflow:true,outflow:true,node:1,way:2,pair:0};
const track=(lateral,points=[[0,4,2],[1,4,2],[2,4,2]])=>({
 direction:'eastbound',points,lateral_end_context:lateral.map((y,i)=>[i,y]),
 lateral_start_context:lateral.map((y,i)=>[i,y])});
test('slow through traffic, wrong access direction, wrong side or absent lateral evidence cannot trigger a turn',()=>{
 assert.equal(endpointTurn(track([0,-.1,-.2]),true,0,[gate]),null);
 assert.equal(endpointTurn(track([0,-2,-4]),true,0,[{...gate,outflow:false}]),null);
 assert.equal(endpointTurn(track([0,-2,-4]),true,0,[{...gate,y:40}]),null);
 assert.equal(endpointTurn(track([0,-2,-4]),true,0,[{...gate,direction:'westbound'}]),null);
 assert.equal(endpointTurn({points:[[0,4,2]]},true,0,[gate]),null);
 assert.equal(endpointTurn(track([0,-2,-4]),true,0,[gate]).role,'possible_outflow');
 assert.equal(endpointTurn(track([-4,-2,0]),false,0,[gate]).role,'possible_inflow');
});
test('a turn ending one local fragment vetoes its local and downstream continuation only',()=>{
 const site=inventory.sites[0],down=inventory.sites[1],t=track([0,-2,-4]);
 t.class_type='2';const admission={sites:inventory.sites,mouths:[{node:1,way:2,pair:0,direction:'eastbound',
  position:[28,-81],toward:[27.9999,-81],inflow:true,outflow:true}]};
 const path={site,points:[[2,4,2],[4,8,2]]};
 const snap={generated_at:1,transform_manifest:{sites:{[site]:{origin:{lat:28,lng:-81}}}},sites:[
  {id:site,station_m:0,projection_bearing_deg:0,tracks:[t]},{id:down,station_m:200,tracks:[]}]};
 const layers={state:'ready',snapshot_generated_at:1,within_intersection:[path],
  between_intersections:[{sites:[site,down],direction:'eastbound',points:path.points}]};
 const result=review(snap,layers,admission);
 assert.equal(result.audit.local.withheld,1);assert.equal(result.audit.adjacent.withheld,1);assert.equal(layers.within_intersection.length,1);
 assert(!result.blocked.arrival.size);assert.throws(()=>review(snap,{...layers,snapshot_generated_at:2},admission));
});
test('overlaps require sustained compatible samples, reject ties and share reservations',()=>{
 const makeTrack=t=>({points:Array.from({length:7},(_,i)=>[t+i,10*(t+i),10]),source_key:[t],direction:'eastbound'});
 const up={tracks:[makeTrack(0)]},down={tracks:[makeTrack(2),makeTrack(2)]};
 const a=[{site:'a',index:0,t:6,class_type:'2'}],b=[{site:'b',index:0,t:2,class_type:'2'}];
 const used={departure:new Set(),arrival:new Set()};
 assert.equal(overlaps(up,down,a,[...b,{...b[0],index:1}],used).length,0);
 const [m]=overlaps(up,down,a,b,used);assert.equal(m.samples,5);assert.equal(m.kpi_eligible,false);
 assert.equal(overlaps(up,down,a,b,used).length,0);
});
test('map inventory covers six links including unnamed eastbound SR-436 ways and one-way customer access',()=>{
 for(let k=0;k<6;k++)assert(inventory.mouths.some(g=>g.pair===k));
 assert.deepEqual(inventory.mouths.filter(m=>m.pair===5 && m.direction==='eastbound').map(m=>m.node).length,4);
 const loop=inventory.mouths.filter(m=>m.way===818379139);
 assert.equal(loop.length,2);assert(loop.some(m=>m.inflow&&!m.outflow));assert(loop.some(m=>!m.inflow&&m.outflow));
});
test('closed-direction review retains a feasible costly candidate, preserves decimal endpoint times, and excludes a wrong-way curve',()=>{
 const {build}=require('../static/uncertain-connections.js');
 const west=inventory.sites[1],east=inventory.sites[2];
 const mk=(t,x,v)=>({direction:'westbound',class_type:'2',points:[0,1,2].map(n=>[t+n,x-n*v,v]),source_key:['s',t]});
 const a=mk(46.58,410,0),b=mk(225.29,175,0);
 const snapshot={generated_at:1,sites:[{id:west,station_m:210,tracks:[b]},{id:east,station_m:420,tracks:[a]}]};
 const layers={state:'ready',snapshot_generated_at:1};
 const run=()=>build(snapshot,layers,{access:review(snapshot,layers,inventory)});
 assert.equal(build(snapshot,layers,{legacy:true}).paths.length,0);
 const r=run();assert.equal(r.paths.length,1);assert(r.paths[0].continuous_curb_only);
 assert.deepEqual(r.paths[0].points.at(-1).slice(0,2),b.points[0].slice(0,2));
 b.points.forEach(p=>p[1]=420);assert.equal(run().paths.length,0);
});
