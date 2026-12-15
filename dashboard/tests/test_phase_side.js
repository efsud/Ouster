'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {screen,masksFor,analyze,explain,place}=require('../static/florida-phase-side.js');
const spec={mix:[.5,.5,0],initial:0,rate:2,cap:1,lag:0,storage:1};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);

test('capacity belongs to the stop, including when two phases overlap',()=>{
  const a=screen(spec,[3,3,3],[1,3]);
  assert.equal(a[3].green,3);
  assert.equal(a[3].staticFloor,3);
  assert.equal(a[3].remaining,3);
  assert.equal(a[3].external,2);
  const b=screen({...spec,cap:3},[1,1,1],[3])[3];
  assert.equal(b.subset,2);
  assert.equal(b.remaining,3);
});

test('eligible arrivals and initial outside stock respect transit lag',()=>{
  const a=screen({...spec,cap:10,initial:4,lag:2},[3,0,0,3,0],[2,3,5]);
  assert.equal(a[2].remaining,8);
  assert.equal(a[3].staticFloor,0);
  assert.equal(a[3].remaining,10);
  assert.equal(a[5].remaining,6);
  assert.throws(()=>screen(spec,[8],[1]));
  assert.throws(()=>screen(spec,[3],[2]));
  assert.throws(()=>screen({...spec,mix:[1,1,0]},[3],[1]));
});

test('unknown is a separate theoretical allowance, yellow and red never serve',()=>{
  const slots=masksFor([[1,'G?GYYYYY'],[3599,'YRG?????']],[1,2,3],spec.mix);
  assert.deepEqual(slots.replay.slice(0,2),[1,0]);
  assert.deepEqual(slots.optimistic.slice(0,2),[3,0]);
  assert.throws(()=>masksFor([[3600,'GYR']],[1,2,3],spec.mix));
  assert.throws(()=>masksFor([[1,'????????']],[1,2,3],spec.mix));
});

test('small integer queues agree with exhaustive choices of who can pass',()=>{
  for(let scenario=0;scenario<256;scenario++){
    const masks=[0,1,2,3].map(t=>(scenario>>(2*t))&3);
    const v=screen(spec,masks,[1,2,3,4]);
    let states=[[0,0]];
    for(const [t,mask] of masks.entries()){
      states=states.flatMap(([x,y])=>[[x+1,y+1],...(mask&1?[[x,y+1]]:[]),...(mask&2?[[x+1,y]]:[])]);
      near(v[t+1].remaining,Math.min(...states.map(([x,y])=>x+y)));
    }
  }
});

const folder=path.resolve(__dirname,'../../data/mgctm/phase-study-20261214');
test('archived November sources, phase evidence and conclusions',{skip:!fs.existsSync(path.join(folder,'nov-side-service.json'))},()=>{
  const study=require('../static/florida-simulation-phase-study.local.json');
  const b=require('../static/florida-simulation-phase-boston.local.json');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:study.geometry},study.physics);
  const origins=require(path.join(folder,'nov-source-queues.json'));
  const x=analyze(study,b,mesh,origins);
  assert.deepEqual(x,require(path.join(folder,'nov-side-service.json')));
  near(x.totals.after.external,563.188543);
  near(x.totals.after.optimistic,46.949846);
  near(x.totals.after.external,x.totals.before.external);
  assert.deepEqual(Object.keys(x.sides).filter(k=>x.sides[k].after.optimistic[3600].external>0),['0S']);
  near(x.sides['2N'].before.replay[620].external,12.483333);
  near(x.sides['2N'].after.replay[620].external,0);
  assert.match(explain(x,origins),/563.19.*876.04.*64.3%.*46.95/);
  assert.match(place(x,0,'Cranes Roost',0),/Cranes Roost.*159.82.*227.91/);
  assert.match(place(x,2,'Renaissance Dr',0),/620.*12.48.*0.00/);
  assert.match(place(x,2,'Renaissance Dr',2),/600 s/);
  const wrong=structuredClone(origins);
  wrong.sides['1N'].demand++;
  assert.throws(()=>analyze(study,b,mesh,wrong));
});
