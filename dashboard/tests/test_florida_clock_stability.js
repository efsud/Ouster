'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {shiftedView,replayKeys,identity,stablePaths}=require('../../scripts/audit_florida_clock_stability.cjs');
const {verify}=require('../../scripts/verify_florida_kpi_matches.cjs');
const {review}=require('../static/florida-access.js');
const {build}=require('../static/uncertain-connections.js');
const inventory=require('../static/sr436-access.json');

function track(start,position){
  return {direction:'eastbound',class_type:'2',points:[0,1,2].map(i=>[start+i*.5,position+i*5,10])};
}
function fixture(arrivals){
  const [a,b]=inventory.sites;
  const snapshot={generated_at:1,sites:[{id:a,station_m:0,tracks:[track(9,-10)]},
    {id:b,station_m:200,tracks:arrivals.map(t=>track(10+t,30))}]};
  const layers={state:'ready',snapshot_generated_at:1,within_intersection:[],between_intersections:[]};
  return {snapshot,layers,access:review(snapshot,layers,inventory)};
}
test('time translations preserve measurements and give opposite relative offsets across every adjacent pair',()=>{
  const s={sites:inventory.sites.map(id=>({id,tracks:[track(10,0)]}))}, original=structuredClone(s);
  for(const shift of [-.5,.5]){
    const v=shiftedView(s,shift);
    for(const [i,site] of v.sites.entries()){
      const p=site.tracks[0].points, q=s.sites[i].tracks[0].points;
      for(let j=0;j<p.length;j++){
        assert.deepEqual(p[j].slice(1),q[j].slice(1));assert.equal(p[j][0]-q[j][0],(i%2?1:-1)*shift/2);
        if(j)assert.equal(p[j][0]-p[j-1][0],q[j][0]-q[j-1][0]);
      }
      if(i)assert.equal(p[0][0]-v.sites[i-1].tracks[0].points[0][0],i%2?shift:-shift);
    }
  }
  assert.deepEqual(s,original);
});
test('a global replay can select a different rival; the filter returns only original paths surviving both solves',()=>{
  for(const arrivals of [[3],[3,3.5]]){
    const {snapshot:s,layers:l,access:a}=fixture(arrivals);const original=structuredClone(s);
    const paths=build(s,l,{access:a,corridorRecovery:true}).paths;assert.equal(paths.length,1);
    const keys=shift=>replayKeys(s,l,a,shift);
    assert.deepEqual(keys(0),new Set(paths.map(identity)));
    const kept=stablePaths(s,l,a,paths);
    if(arrivals.length===1){assert.equal(kept.length,1);assert.equal(kept[0],paths[0]);}
    else{
      assert.equal(keys(-.5).size,1);assert(!keys(-.5).has(identity(paths[0])));
      assert(keys(.5).has(identity(paths[0])));assert.deepEqual(kept,[]);
    }
    assert.deepEqual(s,original);
  }
});
test('time-only reservations and mapped turn exclusions still block a perturbed solve',()=>{
  const {snapshot:s,layers:l,access:a}=fixture([3]);
  const t=s.sites[0].tracks[0];
  // The prior layer has no provenance. Its first point reserves this recorded departure.
  const p={site:s.sites[0].id,points:[t.points.at(-1),[15,50,10]]};
  const reserved={...a,layers:{...a.layers,within_intersection:[p]}};
  for(const shift of [-.5,0,.5]){
    assert.equal(replayKeys(s,l,reserved,shift).size,0);
    const blocked={...a,blocked:{...a.blocked,arrival:new Set([s.sites[1].id+'|0'])}};
    assert.equal(replayKeys(s,l,blocked,shift).size,0);
  }
});
test('abstaining on a masked trial leaves its original two-ended track in the recall denominator',()=>{
  const s={start:0,end:3600,sites:inventory.sites.map((id,i)=>({id,station_m:200*i,tracks:[]}))};
  s.sites[0].tracks=[{...track(0,0),points:Array.from({length:25},(_,i)=>[1+i*.5,-75+i*5,10])}];
  const groups=[];
  const base=verify(s),v=verify(s,{selectPaths:()=>[],onTrial:r=>groups.push(r)});
  assert.equal(base.byDirection.eastbound.correct,1);
  assert.equal(v.byDirection.eastbound.eligible,1);assert.equal(v.byDirection.eastbound.proposed,0);
  assert.equal(groups.reduce((n,r)=>n+r.eligible,0),1);
});
