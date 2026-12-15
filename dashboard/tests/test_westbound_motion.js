'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {profile,points}=require('../static/westbound-motion.js');
test('a feasible varying acceleration preserves coordinates, slopes, integral and motion limits',()=>{
 const a={t:20.25,x:330,v:-10},b={t:22.25,x:305,v:-10};
 const m=profile(a,b,-1);assert(m);
 const p=points(a,b,-1,m);assert.deepEqual(p[0],[a.t,a.x,10]);assert.deepEqual(p.at(-1),[b.t,b.x,10]);
 for(let i=1;i<p.length;i++){
  const [t,x,v]=p[i],[t0,x0,v0]=p[i-1];assert(t>t0 && x<=x0 && v>=0 && v<=35);
  assert(Math.abs(v-v0)/(t-t0)<=6+1e-7);
  assert(Math.abs(x0-x-(t-t0)*(v+v0)/2)<1e-7);
 }
});
test('unreachable speed, stop distance, reversal, speed cap or long interval stay unresolved',()=>{
 const a={t:0,x:320,v:-20};
 for(const b of [{t:4,x:315,v:-20},{t:1,x:300,v:-2},{t:2,x:321,v:-20},
   {t:1,x:280,v:-36},{t:13,x:260,v:-10}])assert.equal(profile(a,b,-1),null);
});

test('the additional pass uses only the reviewed direction and screens size and rival evidence',()=>{
 const {build}=require('../static/uncertain-connections.js');
 const ids=['OBC-AG-SA-C257223','OBC-AG-SA-C251068'],inventory={sites:['west',...ids],mouths:[]};
 const make=(times,x)=>({direction:'westbound',class_type:'2',points:times.map((t,i)=>[t,x-i*10,10])});
 const up=make([18,19,20],350),down=make([22,23,24],305);
 up.shape_end={length_m:4.5};down.shape_start={length_m:4.5};
 const l={state:'ready',snapshot_generated_at:10},s={generated_at:10,sites:[
  {id:ids[0],station_m:210,tracks:[down]},{id:ids[1],station_m:420,tracks:[up]}]};
 const access={layers:l,inventory,blocked:{arrival:new Map(),departure:new Map()}};
 assert.equal(build(s,l,{access,curbRecovery:false}).paths.length,0);
 const [p]=build(s,l,{access}).paths;assert(p.recovery);assert.equal(p.kpi_eligible,false);
 s.sites[0].tracks.push({...down});const tied=build(s,l,{access}).paths;assert.equal(tied.length,1);assert.equal(tied[0].review.tier,'ambiguous');
 down.shape_start.length_m=7;assert.equal(build(s,l,{access}).paths.length,0);
 assert.equal(build(s,l).paths.length,0);
});
test('an open block admits bounded motion in either direction and screens mapped access',()=>{
 const {build}=require('../static/uncertain-connections.js');
 const {review}=require('../static/florida-access.js');
 const ids=['west','east'];
 for(const sign of [1,-1]){
  const direction=sign===1?'eastbound':'westbound';
  const make=(times,x)=>({direction,class_type:'2',points:times.map((t,i)=>[t,sign*(x+10*i),10])});
  const up=make([18,19,20],-20),down=make([22,23,24],25);
  const [uid,did]=sign===1?ids:ids.slice().reverse();
  const snap={generated_at:1,sites:[{id:uid,station_m:-100*sign,projection_bearing_deg:0,tracks:[up]},
   {id:did,station_m:100*sign,projection_bearing_deg:0,tracks:[down]}],transform_manifest:{sites:{}}};
  for(const s of snap.sites)snap.transform_manifest.sites[s.id]={origin:{lat:0,lng:s.station_m/111320}};
  const layers={state:'ready',snapshot_generated_at:1};
  const mouth={direction,pair:0,inflow:true,outflow:false,position:[0,sign*12/111320],toward:[.0001,sign*12/111320]};
  const inventory={sites:ids,mouths:[mouth]};
  const access=review(snap,layers,inventory);
  const run=()=>build(snap,layers,{access,corridorRecovery:true}).paths;
  assert.equal(build(snap,layers,{access}).paths.length,0);
  const [p]=run();assert.equal(p.method,'corridor_bounded_acceleration_v1');assert.equal(p.review.accessExposure,'near_mouth');assert.equal(p.review.tier,'ambiguous');
  mouth.direction=sign===1?'westbound':'eastbound';assert.equal(run()[0].review.tier,'stronger');
  mouth.direction=direction;delete snap.transform_manifest.sites[did];assert.equal(run()[0].review.accessExposure,'unknown');assert.equal(run()[0].review.tier,'ambiguous');
  access.blocked.arrival.set(did+'|0',{});assert.equal(run().length,0);
 }
});
test('knots rounding to one absolute timestamp produce one plotted sample',()=>{
 const a={t:3009,x:0,v:10},b={t:3011,x:20,v:10};
 const m={v0:10,v1:10,knots:[0,1,1+1e-13,2].map(t=>({t,v:10}))};
 const p=points(a,b,1,m);
 assert(p.every((v,i)=>!i||v[0]>p[i-1][0]));
 assert.deepEqual(p.at(-1),[3011,20,10]);
});
