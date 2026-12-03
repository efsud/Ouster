'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {build,speedSupport,qualifiesForPromotion}=require('../static/uncertain-connections.js');
const {review}=require('../static/florida-access.js');

test('a promotion requires a supported ordered block, the previous ambiguous tier and clear access',()=>{
 const p={sites:['a','b'],review:{tier:'ambiguous',accessExposure:'clear',endpointSpeed:{reason:'passes'}}};
 const policy={method:'endpoint_travel_time_rivals_v1',captures:{am:{snapshot:'verified',blocks:['a|b']}}};
 const blocks=speedSupport(policy,'am','verified');
 assert(qualifiesForPromotion(p,blocks));
 for(const invalid of [speedSupport(policy,'pm','verified'),speedSupport(policy,'am','old'),['b|a'],[]])
  assert.equal(qualifiesForPromotion(p,invalid),false);
 assert.equal(qualifiesForPromotion({...p,mouthReview:{tier:'ambiguous'}},blocks),false);
 for(const change of [{tier:'stronger'},{accessExposure:'near_mouth'},{endpointSpeed:{reason:'rivals'}}])
  assert.equal(qualifiesForPromotion({...p,review:{...p.review,...change}},blocks),false);
});

test('adding endpoint-speed diagnostics preserves assignment and tied competing speeds in both directions',()=>{
 const ids=['west','east'];
 for(const sign of [1,-1]){
  const direction=sign===1?'eastbound':'westbound';
  const track=(t0,x0)=>({direction,class_type:'2',points:[0,1,2,3].map(i=>[t0+i,sign*(x0+10*i),0])});
  const [upId,downId]=sign===1?ids:ids.slice().reverse();
  const up={id:upId,station_m:-100*sign,tracks:[track(0,-50),track(0,-50)]};
  const down={id:downId,station_m:100*sign,tracks:[track(7,20)]};
  const snap={generated_at:1,sites:[up,down]},layers={state:'ready',snapshot_generated_at:1};
  const access=review(snap,layers,{sites:ids,mouths:[]});
  const original=build(snap,layers,{access,corridorRecovery:true});
  const tested=build(snap,layers,{access,corridorRecovery:true,endpointSpeeds:true});
  assert.equal(tested.paths.length,1);
  const p=tested.paths[0];
  assert.equal(p.review.tier,'ambiguous');
  assert.deepEqual(p.endpoint_provenance,original.paths[0].endpoint_provenance);
  assert.deepEqual(p.points,original.paths[0].points);
  assert.equal(p.kpi_eligible,false);
  assert.deepEqual(p.review.endpointSpeed,{reason:'rivals',departureMps:10,arrivalMps:10,predictedSeconds:4,rivalMargins:[null,0]});
 }
});
