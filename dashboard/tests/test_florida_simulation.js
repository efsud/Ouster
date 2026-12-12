'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const E=require('../static/florida-simulation-engine.js');
const path=require('node:path');
const fixture={id:'fixture',template:{cycle:80,anchor:7,main:0,side:2,
  runs:[[40,'RGRRRGRR'],[5,'RYRRRYRR'],[30,'RRRGRRRG'],[5,'RRRYRRRY']]},
  replay:[[3600,'RGRRRGRR']],approaches:{}};
for(const [arm,dest,p] of [['W','ENS',6],['E','WSN',2],['N','SEW',8],['S','NWE',4]]){
  fixture.approaches[arm]={destinations:dest,turnCounts:[8,1,1],rate:Array(12).fill(.12),speed:15,length:60,
    groups:{shared:1},phases:[p,p,p]};
}
const input={sites:[fixture]};
test('positive offset delays every phase, including across the cycle boundary',()=>{
  const base=E.clock(fixture), shifted=E.clock(fixture,10);
  for(let t=-80;t<180;t++)assert.equal(shifted(t+10),base(t));
});
test('transfer changes green in both directions, preserves cycle and yellow, and enforces bounds',()=>{
  for(const shift of [-10,5,0]){
    const clock=E.clock(fixture,0,shift),cycle=Array.from({length:80},(_,t)=>clock(t));
    assert.equal(cycle.filter(x=>x[5]==='G').length,40+shift);
    assert.equal(cycle.filter(x=>x[7]==='G').length,30-shift);
    assert.equal(cycle.filter(x=>x.includes('Y')).length,10);
    assert.equal(clock(80),clock(0));
  }
  assert.throws(()=>E.clock(fixture,0,16));assert.throws(()=>E.clock(fixture,0,-26));
  assert.throws(()=>E.clock(fixture,0,.5));
});
test('recorded gaps remain unknown, zero edits reproduce baseline, both controls act independently',()=>{
  const archive=structuredClone(fixture);archive.replay=[[6,'????????'],[3594,'RGRRRGRR']];
  assert.equal(E.clock(archive,0,0,true)(5),'????????');
  assert.equal(E.clock(archive,0,0,true)(6),'RGRRRGRR');
  const base=E.simulate(input),edit={fixture:{offset:7,split:5}};
  for(const mode of ['offset','split','both'])assert.deepEqual(E.simulate(input,{},mode),base);
  assert.deepEqual(E.simulate(input,edit,'split'),E.simulate(input,{fixture:{offset:0,split:5}},'both'));
  const changed=E.simulate(input,edit,'both');
  assert.ok(changed.local['0N'].control>base.local['0N'].control);
  assert.ok(changed.corridor.control<base.corridor.control);
  assert.equal(changed.audit.initial,base.audit.initial);
  assert.ok(Math.abs(changed.audit.initial+changed.audit.entered-changed.audit.exited-changed.audit.final)<1e-6);
});
test('unserved demand remains in storage or origin backlog, zero demand has missing delay',()=>{
  const d=structuredClone(input);
  for(const a of Object.values(d.sites[0].approaches))a.rate.fill(0);
  const empty=E.simulate(d);assert.equal(empty.corridor.control,null);assert.equal(empty.corridor.volume,0);
  const blocked=structuredClone(fixture);blocked.replay=[[3600,'RRRRRRRR']];
  const run=E.simulate({sites:[blocked]}, {}, 'replay');
  assert.equal(run.audit.exited,0);assert.ok(run.audit.originBacklog>0);assert.equal(run.corridor.control,null);
});
for(const file of process.argv.slice(2)){
  const d=require(path.resolve(file));
  test('field aggregate and four paired schedules · '+file,()=>{
    assert.equal(d.end-d.start,3600);assert.equal(d.sites.length,7);
    const mesh=E.network(d),last=d.sites.at(-1),edit={[last.id]:{offset:10,split:Math.min(5,E.limits(last).max)}};
    assert.equal(mesh.approaches.filter(a=>a.main).length,14);
    for(const c of mesh.cells)assert.ok(c.dx>=Math.max(c.speed,4.5));
    for(const s of d.sites){
      assert.ok(s.polls>0);assert.equal(s.replay.reduce((n,x)=>n+x[0],0),3600);
      for(const a of Object.values(s.approaches))assert.ok(a.coverage>=0&&a.coverage<=1);
    }
    let initial;
    for(const mode of ['replay','baseline','offset','split','both']){
      const r=E.simulate(d,edit,mode),a=r.audit;
      initial??=a.initial;assert.equal(a.initial,initial);
      assert.ok(a.massResidual<1e-6 && Math.abs(a.initial+a.entered-a.exited-a.final)<1e-6);
      assert.equal(r.corridor.queueSamples,14*3600);
      assert.ok(Math.abs(r.corridor.volume-r.eastbound.volume-r.westbound.volume)<1e-6);
      for(const key of ['volume','control','stopped','queue','upstreamAog','split','discharge'])assert.ok(Number.isFinite(r.corridor[key]));
      for(const key of ['upstreamAog','split'])assert.ok(r.corridor[key]>=0&&r.corridor[key]<=100);
      assert.ok(r.corridor.queue<=60+1e-8);
    }
  });
}
