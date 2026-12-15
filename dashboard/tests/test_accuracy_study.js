'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const engine=require('../static/florida-simulation-engine.js');
const report=path.join(__dirname,'../static/florida-simulation-accuracy.local.json');

function fixture(){
  const approaches={};
  for(const [arm,ph,dest] of [['W',6,'ENS'],['E',2,'WSN']])
    approaches[arm]={turnCounts:[8,2,0],groups:{shared:3},length:150,linkLanes:4,
      phases:[ph,1,ph],destinations:dest,rate:Array(12).fill(.45),speed:15};
  return {sites:[{id:'A',approaches,template:{cycle:60,runs:[[35,'RGRRRGRR'],[25,'GRRRRRRR']],
    main:0,side:1,anchor:0},replay:Array.from({length:60},()=>[[35,'RGRRRGRR'],[25,'GRRRRRRR']]).flat()}]};
}
test('inventory changes only mainline storage upstream of the measurement segment',()=>{
  const cells=engine.network(fixture(),{inventoryLinks:true}).cells;
  assert.ok(cells.some(c=>!c.inside));
  for(const c of cells)assert.equal(c.lanes,c.inside?3:4);
});
test('partial release honors red and unknown signals, capacity, mass and direction',()=>{
  const d=fixture(),physics={eastOnly:true,arterialCapacityVph:2000,referenceCapacityVph:2300,laneRelease:1,startupSeconds:2};
  const run=(input,p)=>engine.simulate(input,{},'replay',{physics:p,fiveMinute:true});
  const baseline=run(d,{arterialCapacityVph:2300}),candidate=run(d,physics);
  assert.deepEqual(candidate.fiveMinute['0E'],baseline.fiveMinute['0E']);
  assert.notDeepEqual(candidate.fiveMinute['0W'],baseline.fiveMinute['0W']);
  assert.ok(candidate.audit.massResidual<1e-6);
  for(const state of ['RRRRRRRR','????????']){
    d.sites[0].replay=[[3600,state]];
    const r=run(d,physics);
    assert.equal(r.audit.exited,0);
    assert.ok(r.fiveMinute['0W'].every(b=>b.delay===null));
  }
  assert.throws(()=>run(d,{laneRelease:1.01}));
  assert.throws(()=>run(d,{startupSeconds:-1}));
  assert.throws(()=>run(d,{eastOnly:true}));
});
test('scores recomputed independently from public rows match locked decisions',{skip:!fs.existsSync(report)},()=>{
  const data=JSON.parse(fs.readFileSync(report));
  for(const period of Object.values(data.periods).concat(data.rejected?[data.rejected]:[])){
    assert.equal(period.rows.length,168);
    assert.equal(new Set(period.rows.map(r=>[r.id,r.direction,r.bin].join('/'))).size,168);
    assert.equal(period.end-period.start,3600);
    const checks=[];
    for(const [key,metric,dir] of [['eb','count','Eastbound'],['wb','count','Westbound'],['delay','delay']]){
      const eligible=period.rows.filter(r=>!r[metric+'Reasons'].length&&Number.isFinite(r.observed[metric])&&
        (!dir||dir===r.direction&&!r.boundary)&&Number.isFinite(r.baseline[metric]));
      const s=period.scores[key];
      assert.equal(eligible.length,s.n);
      assert.ok(s.n>0);
      for(const [field,label] of [['baseline','base'],['model','candidate']]){
        const mae=eligible.reduce((tot,r)=>tot+Math.abs(r[field][metric]-r.observed[metric]),0)/s.n;
        assert.ok(Math.abs(s[label]-mae)<1e-8);
      }
      checks.push(metric==='count'?s.candidate<=s.base:s.candidate<s.base);
    }
    assert.equal(period.scores.pass,checks.every(Boolean));
    for(const density of period.density){
      assert.equal(density.length,12);
      assert.ok(density.flat().every(v=>v>=-1e-8&&v<145.00001));
    }
  }
  assert.ok(data.periods.valid.rows.filter(r=>r.site==='Palm Springs Dr'&&r.direction==='Westbound').every(r=>r.countReasons.length&&r.delayReasons.length));
  assert.equal(data.passed,data.advanced&&data.periods.test.scores.pass);
  assert.ok(!JSON.stringify(data).includes('source_key'));
});
