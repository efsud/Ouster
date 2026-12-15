'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {flankAcceleration,estimate,score} = require('../../scripts/florida_flank_shape.cjs');
const {summarize} = require('../../scripts/summarize_florida_flank_shape.cjs');

test('constant acceleration is recovered from visible flanks in both travel directions', () => {
  for (const sign of [-1,1]) {
    const pt = t => [t, sign*(100+10*t+.25*t*t),10+.5*t];
    const before = [-2,-1.5,-1,-.5,0].map(pt), after = [4,4.5,5,5.5,6].map(pt);
    const points = [0,1,2,3,4].map(pt);
    assert.equal(flankAcceleration(before,true,sign),.5);
    assert.equal(flankAcceleration(after,false,sign),.5);
    const alt = estimate(points,before,after,sign);
    assert(alt.every(([t,x]) => Math.abs(x-pt(t)[1])<1e-8));
    assert.deepEqual(alt[0],points[0].slice(0,2));
    assert.deepEqual(alt.at(-1),points.at(-1).slice(0,2));
  }
});
test('weak flanks, impossible derivatives, and long gaps fall back to the original shape', () => {
  const before = [-2,-1.5,-1,-.5,0].map(t=>[t,10*t]), after = [8,8.5,9,9.5,10].map(t=>[t,10*t]);
  assert.equal(flankAcceleration([[-2,-20],[0,0]],true,1),null);
  assert.equal(estimate([[0,0,35],[8,15,35]],before,after,1),null);
  assert.equal(estimate([[0,0,10],[13,100,10]],before,after,1),null);
  assert.deepEqual(score({points:[[0,0,10],[8,80,10]],direction:'eastbound'},[],[],[[4,41]]),
    {applied:false,baseline:1,candidate:1});
});
test('repeated directed-block views do not overweight a source mask or vehicle', () => {
  const r = {object:'site|session|12',track:1,width:15,applied:true,baseline:4,candidate:2};
  const s = summarize([r,r,{...r,width:5,baseline:0,candidate:0},{...r,object:'other',applied:false,baseline:1,candidate:1}]);
  assert.equal(s.objects,2); assert.equal(s.unique_mask_trials,3);
  assert.equal(s.baseline_mae_m,1.5); assert.equal(s.candidate_mae_m,1);
  assert.equal(s.objects_with_candidate,1);
});
