'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {trial,evaluateSite,crossingIndex,error}=require('../../scripts/audit_florida_masked_approaches.cjs');

function track(sign){
  const dir=sign===1?'eastbound':'westbound';
  return {source_key:['session','test','2'],class_type:'2',direction:dir,
    movement:{turn:'straight',incoming_direction:dir,outgoing_direction:dir,can_match_next:true,can_match_previous:true},
    original_receipt_start:100,original_receipt_end:115,
    points:Array.from({length:30},(_,i)=>[i/2,500+sign*(-115+5*i),10])};
}
test('both signed directions reproduce a linear trip using visible ends only',()=>{
  for(const sign of [-1,1]){
    const tr=track(sign);
    const a=trial(tr,500,sign,[]);
    assert.equal(a.reason,'scored');
    assert(a.predicted.every((value,i)=>Math.abs(value-a.constant[i])<1e-10));
    assert.deepEqual(a.constant,[4.5,10.5]);
    tr.points[9][1]-=sign*2;
    const b=trial(tr,500,sign,[]);
    assert.deepEqual(b.predicted,a.predicted);
    assert.deepEqual(b.constant,a.constant);
    assert.notDeepEqual(b.reference,a.reference);
    assert.equal(error(4.5,b.reference[0]),0);
  }
});
test('receipt gaps, missing spatial support, reverse crossings and mapped access are excluded',()=>{
  const tr=track(1);
  assert.equal(trial(tr,500,1,[],[[103,105]]).reason,'originalReceiptGap');
  assert.equal(trial(tr,500,1,[{low:411,high:415}]).reason,'mappedAccessOrUnknown');
  assert.equal(trial({...tr,points:tr.points.slice(7)},500,1,[]).reason,'insufficientMaskCoverage');
  assert.equal(trial({...tr,points:tr.points.filter((_,i)=>i<12||i>15)},500,1,[]).reason,'discontinuousReference');
  assert.equal(crossingIndex([-72,-69,-71,-65],-70),-1);
});
test('one unique local passage per site/session/object and direction is required',()=>{
  const tr=track(1);
  assert.deepEqual(evaluateSite(500,1,[tr,{...tr}],[]).decisions,{repeatedPassageId:2});
  assert.deepEqual(evaluateSite(500,1,[{...tr,movement:{...tr.movement,turn:'right'}}],[]).decisions,{});
  assert.equal(evaluateSite(500,-1,[tr],[]).straightFragments,0);
  const row=evaluateSite(500,1,[tr],[]);
  assert.equal(row.duration.tie,1);assert.equal(row.duration.cubicInside,1);
});
