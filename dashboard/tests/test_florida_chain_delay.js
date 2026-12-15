'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {evaluate}=require('../../scripts/florida_hour_kpis.cjs');
const {Trace,summarize,residual}=require('../../scripts/check_florida_chain_delay.cjs');

function fixture(direction='westbound'){
  const sign=direction==='eastbound'?1:-1;
  const track=(id,values)=>({source_key:['session',id,'2'],direction,
    points:values.map(([t,x])=>[t,sign*x,10])});
  const a=track('up',[[0,-110],[1,-100]]);
  const b=track('down',[[9,-20],[11,0],[12,10]]);
  const edge={b:1,kind:'Adjacent hypotheses',sites:['A','B'],
    path:{direction,points:[[1,-100*sign,10],[5,-40*sign,10],[9,-20*sign,10]]}};
  const s={start:100,end:120,sites:[{id:'A',station_m:-150*sign,tracks:[a]},{id:'B',station_m:0,tracks:[b]}]};
  const net={nodes:[{tr:a,id:0,site:'A',sourceIndex:0},{tr:b,id:1,site:'B',sourceIndex:0}],
    incoming:new Set([1]),next:new Map([[0,edge]])};
  const r={period:1,block:'A|B',side:'arrival',indices:[0,0],key:['session','down'],direction,
    entry:[3,3.1],stop:[10,10.1],isolated:[null,null]};
  return {s,net,r};
}
function run(s,net,refs){
  const trace=new Trace(refs,s);trace.indexNetwork(net);
  const args=[s,net,{},true,null,20,undefined,null];
  const traced=evaluate(...args,trace);
  assert.deepEqual(traced,evaluate(...args));
  return trace;
}

test('a missing half-trip can be credited by an estimated entry and the exact observed stop fragment',()=>{
  for(const direction of ['eastbound','westbound']){
    const {s,net,r}=fixture(direction);
    const p=run(s,net,[r]).get(r);
    assert.deepEqual(p,{entry:3,stop:10,duration:7,entrySource:'sameLinkFarHalfEstimate',stopSource:'observedParent'});
    const row={trips:0,rawTravelTimeLowerSumS:0,rawTravelTimeUpperSumS:0,
      paired:{n:0,originalErrorSumS:0,adjustedErrorSumS:0},baseline:{coverage:{},sources:{}},candidate:{coverage:{},sources:{}}};
    summarize(row,r,p,{...p,entry:2.8,duration:7.2});
    assert.equal(row.baseline.coverage.recoveredByFullChain,1);
    assert.equal(row.candidate.entry.early,1);
    assert.equal(row.baseline.duration.inside,1);
    assert.equal(row.paired.worsened,1);
  }
});
test('a duplicate raw identity or an unrelated selected fragment cannot validate a reference',()=>{
  const {s,net,r}=fixture();
  assert.equal(run(s,net,[r,{...r}]).get(r).reason,'multipleRawTripsForId');
  const other={...s.sites[1].tracks[0],points:[[13,20],[14,0]]};
  s.sites[1].tracks.push(other);
  net.nodes.push({tr:other,id:2,site:'B',sourceIndex:1});
  const reference={...r,indices:[0,1]};
  assert.equal(run(s,net,[reference]).get(reference).reason,'differentFragmentChain');
});
test('a break between gates clears the earlier entry and its provenance',()=>{
  const {s,net,r}=fixture();
  s.sites[1].tracks[0].points=[[9,20],[14,15],[15,5]];
  assert.equal(run(s,net,[r]).get(r).reason,'incompleteOrReversed');
});
test('crossing provenance distinguishes an added measurement interval from the adjacent estimated segment',()=>{
  const {s,net,r}=fixture();
  const tr=new Trace([r],s), edge=net.next.get(0), p=edge.path;
  tr.indexNetwork(net);
  tr.changed.set(p,{arrival:{fit:[8,5,2]}});
  p.points=[[1,100,10],[5,40,10],[8,25,10],[9,20,10]];
  assert.equal(tr.source({part:{p},index:3},r),'sameLinkMeasuredExtension');
  assert.equal(tr.source({part:{p},index:2},r),'sameLinkNearHalfEstimate');
  assert.equal(residual(2,[3,4]),-1);
  assert.equal(residual(5,[3,4]),1);
});
