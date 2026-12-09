'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {simulate}=require('../static/florida-simulation-engine.js');
const {replayInputs,trainingGeometry,scoreRows,phaseCoverage,errors}=require('../../scripts/calibrate_florida_ctm.cjs');
const display=require('../static/florida-ctm-errors.js');
const sum=a=>a.reduce((x,y)=>x+y,0);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' versus '+b);

const fixture={id:'a',station:0,template:{cycle:60,anchor:0,main:0,side:1,
  runs:[[55,'GGGGGGGG'],[5,'GGGGGGGG']]},replay:[[360,'RRRRRRRR'],[3240,'GGGGGGGG']],approaches:{}};
for(const [arm,dirs,phase] of [['W','ENS',6],['E','WSN',2],['N','SEW',8],['S','NWE',4]]){
  fixture.approaches[arm]={speed:15,length:60,destinations:dirs,turnCounts:[1,0,0],
    groups:{shared:1},phases:[phase,phase,phase],rate:[.01,...Array(11).fill(0)]};
}
test('cross-bin journeys retain entry age and close the hourly count and delay accounts',()=>{
  const r=simulate({sites:[fixture]}, {},'replay',{fiveMinute:true}),b=r.fiveMinute['0W'];
  assert.equal(b.length,12);assert.equal(b[0].delay,null);
  assert.ok(b[1].trips>2 && b[1].delay>60);
  close(sum(b.map(x=>x.count)),r.local['0W'].volume);
  close(sum(b.map(x=>x.trips)),r.local['0W'].eligibleTrips);
  close(sum(b.map(x=>x.delaySeconds)),r.local['0W'].eligibleTrips*r.local['0W'].control);
  assert.throws(()=>simulate({sites:[fixture]}, {},'replay',{physics:{arterialCapacityVph:-2}}));
});
test('boundary flow and unscored bins cannot enter primary metrics, sensitivity retains the mask',()=>{
  const obs={count:5,delay:5,n:15,coveredSeconds:250},inc={count:7,delay:7,n:18,coveredSeconds:250};
  const measured=()=>Array.from({length:12},()=>({observed:{...obs},inclusive:{...inc},stopCrossings:20,completed:15}));
  const model=()=>Array.from({length:12},()=>({count:8,trips:6,delay:8}));
  const r={start:0,targets:{'0W':measured(),'0E':measured()}};
  r.targets['0W'][1].completed=3;r.targets['0W'][2].observed.n=2;
  const rows=scoreRows(r,{sites:[{...fixture,name:'Test',replay:[[3600,'GGGGGGGG']]}]},
    {fiveMinute:{'0W':model(),'0E':model()}});
  assert.equal(errors(rows,'count').n,0);
  assert.equal(errors(rows,'delay').n,22);assert.equal(errors(rows,'delay','inclusive').mae,1);
  assert.equal(errors(rows,'delay').bias,3);
  assert.deepEqual(phaseCoverage([[200,'????????'],[3400,'GGGGGGGG']],6).slice(0,2),[100,300]);
});
const paths=process.argv.slice(2);
if(paths.length){
  const path=require('node:path');
  const [train,check,report]=paths.map(p=>require(path.resolve(p)));
  test('holdout internal observations and turn shares do not set predicted traffic',()=>{
    const geo=trainingGeometry(train),before=replayInputs(geo,check),altered=structuredClone(check);
    for(const [i,s] of altered.network.sites.entries())for(const arm of ['E','W']){
      const k=i+arm;altered.movementCounts[k]=[1,999,1];
      for(const t of altered.targets[k]){
        t.observed.delay=5000;t.inclusive.count=555;
        if(!(i===0&&arm==='W'||i===6&&arm==='E'))t.observed.count=4000;
      }
      s.approaches[arm].turnCounts=[99,2,0];
    }
    assert.deepEqual(replayInputs(geo,altered),before);
  });
  test('the timing editor replays the calibrated network and all twelve bins match the published results',()=>{
    for(const period of ['train','check']){
      const p=report[period],r=simulate(p.timing,{},'replay',{fiveMinute:true});
      assert.equal(p.rows.length,168);assert.ok(r.audit.massResidual<1e-6);
      assert.equal(new Set(p.rows.map(x=>x.id)).size,7);
      const ids=p.timing.sites.map(s=>s.id);
      for(const b of p.rows){
        const key=ids.indexOf(b.id)+(b.direction==='Eastbound'?'W':'E');
        assert.deepEqual(r.fiveMinute[key][b.bin-1],b.model);
        close(b.start,p.start+300*(b.bin-1));close(b.end-b.start,300);
      }
      for(const metric of ['count','delay']){
        assert.deepEqual(display.summary(p.rows,metric),p[metric]);
        assert.deepEqual(display.summary(p.rows,metric,'inclusive'),p.sensitivity[metric]);
      }
    }
    assert.equal(display.csv(report).trim().split('\r\n').length,673);
    assert.ok(report.train.end<report.check.start);
  });
}
