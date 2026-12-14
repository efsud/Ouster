'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {earliest,ceiling,checkWindow,geometry,summary}=require('../static/florida-phase-availability.js');
const {network}=require('../static/florida-simulation-engine.js');
const {audit}=require('../../scripts/sr436_phase_availability.cjs');

test('green limits and one cell per step prevent instantaneous release',()=>{
  assert.deepEqual(earliest(3,[0,2,0,2]),[0,2,0,1]);
  assert.throws(()=>earliest(3,[0,2]));
  assert.throws(()=>earliest(-1,[2]));
  const a=[1,2,0,0],g=[3,0,1,0];
  assert.equal(ceiling(0,a,g,1,0).value,2);
  assert.equal(ceiling(0,a,g,1,2).value,1);
  assert.equal(ceiling(0,a,g,1,3).value,0);
  assert.equal(ceiling(.5,a,g,.5,2).value,1);
  assert.equal(ceiling(4,a,g,1,3).value,4);
  assert.throws(()=>ceiling(0,a,g,1.1,0));
});

test('earliest feasible admissions dominate every other short arrival sequence',()=>{
  for(let mask=0;mask<16;mask++)for(let light=0;light<16;light++){
    const slots=m=>[0,1,2,3].map(i=>(m>>i)&1);
    const limits=slots(mask),service=slots(light);
    for(let volume=0;volume<=limits.reduce((a,b)=>a+b,0);volume++){
      const feed=earliest(volume,limits);
      for(const delay of [0,1,3]){
        const best=ceiling(0,feed,service,.5,delay).value;
        for(let x=0;x<16;x++)if((mask&x)===x){
          const other=slots(x);
          if(other.reduce((a,b)=>a+b,0)!==volume)continue;
          assert.ok(ceiling(0,other,service,.5,delay).value<=best+1e-9);
        }
      }
    }
  }
});

test('starting stock is available once across the whole horizon',()=>{
  const trace=[{initial:2,feed:1,service:1,final:2},{initial:2,feed:0,service:2,final:0}];
  const r=checkWindow(trace,[1,0],[1,3],{through:1,steps:1});
  assert.equal(r.mass,3);assert.equal(r.stable,3);
  assert.throws(()=>checkWindow(trace,[2,0],[1,3],{through:1,steps:1}));
});

const file=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-essex-availability.json');
test('the fourth Essex interval has too little supplied mass even under full relaxation',
 {skip:!fs.existsSync(file)},()=>{
   const data=audit();
   assert.deepEqual(data,JSON.parse(fs.readFileSync(file)));
   for(const key of ['before','after']){
     const v=data[key],four=v.bins[3],combined=v.prefixes[3];
     assert.equal(four.continued,127);assert.equal(four.both,141);
     assert.ok(four.mass<four.continued);
     assert.ok(four.stable<four.noLag&&four.stable<four.noTurns);
     assert.equal(combined.both,516);assert.equal(combined.continued,434);
     assert.ok(combined.stable>combined.continued&&combined.mass<combined.both);
     assert.match(summary(four),/falls short/);
     assert.match(summary(combined),/does not establish/);
   }
   const local=require('../static/florida-simulation-phase-study.local.json');
   const mesh=network({sites:local.geometry},local.physics);
   assert.equal(geometry(mesh,local.physics).steps,11);
   const edge=mesh.edges.find(e=>e.from===95&&e.m===0);
   edge.to=edge.from;
   assert.throws(()=>geometry(mesh,local.physics));
});
