'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {audit}=require('../../scripts/sr436_phase_origins.cjs');
const {envelope,tighten,verify,analyze,sideCell,boundary}=require('../static/florida-phase-origins.js');

test('source time bounds cover every possible short service schedule',()=>{
  for(let initial=0;initial<=3;initial++)for(let rate=0;rate<=3;rate++)for(let cap=1;cap<=3;cap++){
    const values=new Map();
    function extend(stock,time,t){
      if(t===5){
        if(!values.has(stock))values.set(stock,[]);
        values.get(stock).push(time);
        return;
      }
      for(let served=0;served<=Math.min(stock+rate,cap);served++)
        extend(stock+rate-served,time+stock,t+1);
    }
    extend(initial,0,0);
    for(const [end,area] of values)
      assert.deepEqual(envelope(5,initial,rate,cap,[end,end]),[Math.min(...area),Math.max(...area)]);
  }
  assert.throws(()=>envelope(10,0,1,2,[11,12]));
  assert.throws(()=>envelope(10,0,2,1,[0,0]));
});

test('sum of terminal queues constrains each approach without allocating a residual',()=>{
  assert.deepEqual(tighten({a:[2,10],b:[3,12]},6),{a:[2,3],b:[3,4]});
  assert.deepEqual(tighten({a:[2,10],b:[3,12]},21),{a:[9,10],b:[11,12]});
  assert.throws(()=>tighten({a:[2,10],b:[3,12]},23));
  assert.throws(()=>tighten({a:[2,10],b:[3,12]},4));
  assert.equal(sideCell({before:[1.222,4.666],end:3}),'1.22–4.67 → 3.00');
});

const file=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-source-queues.json');
test('all archived cells, direct origins, side queues and linked comparison agree',
 {skip:!fs.existsSync(file)},async()=>{
   const {result:r,payload}=audit();
   assert.deepEqual(r,JSON.parse(fs.readFileSync(file)));
   assert.deepEqual(payload,require('../static/florida-simulation-phase-origins.local.json'));
   const b=require('../static/florida-simulation-phase-boston.local.json');
   assert.equal(await verify(payload,b),true);
   const mixed=structuredClone(payload);
   mixed.inputs['0N'].end+=1;
   assert.equal(await verify(mixed,b),false);
   assert.equal(await verify(null,b),false);
   assert.equal(Object.keys(r.sides).length,13);
   assert.equal(r.demand,6100);
   assert.equal(r.before.hour.total.toFixed(2),'362.79');
   assert.equal(r.after.hour.total.toFixed(2),'287.85');
   assert.equal(r.after.sideEnd.toFixed(2),'876.04');
   assert.equal(r.before.sideEnd.toFixed(2),'919.93');
   assert.ok(r.before.system[1]>r.after.system[0]&&r.after.system[1]>r.before.system[0]);
   assert.match(boundary(r,'0W',3),/56.68 → 0.00/);
   assert.match(boundary(r,'0W',0),/13.63 → 13.63/);
   assert.equal(boundary(r,'3E',3),'');
   const endings=Object.entries(r.sides).filter(([,v])=>v.before[0]>v.end+1e-6);
   assert.deepEqual(endings.map(([k])=>k),['0S','1N','1S','3S']);
   const study=require('../static/florida-simulation-phase-study.local.json');
   const mesh=require('../static/florida-simulation-engine.js').network({sites:study.geometry},study.physics);
   const times=require('../static/florida-phase-accounting.js').analyze(study,b,mesh);
   assert.throws(()=>analyze(b,mesh,mixed.inputs,times));
   const wrong=structuredClone(b);
   wrong.density.before[0][1]=150;
   assert.throws(()=>analyze(wrong,mesh,payload.inputs,times));
});
