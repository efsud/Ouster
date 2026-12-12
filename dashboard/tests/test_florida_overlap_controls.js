'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {blockStudy,completeIn,shiftDonors,supportedLonger}=require('../../scripts/audit_florida_overlap_controls.cjs');

function track(t,x,id,sign=1){
  return {source_key:['test',id,'2'],direction:sign===1?'eastbound':'westbound',
    original_receipt_start:t+1000,original_receipt_end:t+1004,
    points:Array.from({length:9},(_,i)=>[t+i/2,x+sign*4*i,8])};
}
function ends(site,departure){
  return site.tracks.map((p,index)=>({site:site.id,index,class_type:'2',t:p.points.at(departure?-1:0)[0]}));
}
function replay(sign,duplicate=false,reserve=[]){
  const up={id:'A',receipt_gaps:[],tracks:[track(320,0,'u',sign)]};
  const down={id:'B',receipt_gaps:[],tracks:[track(21,8*sign,'old',sign),track(321,8*sign,'now',sign)]};
  if(duplicate)down.tracks.push(track(21,8*sign,'rival',sign));
  const ds=ends(down,false).sort((a,b)=>a.t-b.t);
  const before=JSON.stringify(down.tracks);
  const result=blockStudy(up,down,ends(up,true),ds,{departure:new Set(reserve),arrival:new Set()},
    up.tracks[0].direction,1000,600);
  assert.equal(JSON.stringify(down.tracks),before);
  return result.rows[0];
}
test('a real pair and a nonconcurrent lookalike can pass both production rules in either direction',()=>{
  for(const sign of [1,-1]){
    const r=replay(sign);
    assert.deepEqual([r.concurrent,r.control,r.concurrentLonger,r.controlLonger],[1,1,1,1]);
    assert.equal(r.fullInWindow,r.nativeAlsoInFull);
  }
});
test('endpoint reservations and tied competition survive the negative-control replay',()=>{
  const reserved=replay(1,false,['A|0']);
  assert.equal(reserved.upstream,0);assert.equal(reserved.control,0);
  const tied=replay(1,true);
  assert.equal(tied.earlierDownstream,2);assert.equal(tied.concurrent,1);assert.equal(tied.control,0);
});
test('both receipt and plot intervals must be complete and free of a recorded outage',()=>{
  const site={id:'B',receipt_gaps:[],tracks:[track(297,0,'edge'),track(320,0,'inside'),track(400,0,'outage')]};
  site.receipt_gaps.push([401,403]);
  const e=ends(site,false);
  assert.deepEqual(completeIn(site,e,300,600,1000).map(v=>v.index),[1]);
  site.tracks[1].original_receipt_start=1299.99;
  assert.equal(completeIn(site,e,300,600,1000).length,0);
  const shifted=shiftDonors(site,[e[1]],300);
  assert.equal(shifted.site.tracks[1].original_receipt_start,1299.99);
  assert.equal(shifted.site.tracks[1].points[0][0],620);
});
test('longer support must span both two measured seconds and twenty projected metres',()=>{
  const up={tracks:[track(0,0,'u')]};
  const check=end=>supportedLonger({overlap_time:[0,end],departure_index:0},up);
  assert.equal(check(1.5),false);assert.equal(check(2),false);assert.equal(check(2.5),true);
});
