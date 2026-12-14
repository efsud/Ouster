'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {receiving,compare,analyze,describe,comparison}=require('../static/florida-phase-plaza.js');
const {audit}=require('../../scripts/sr436_phase_plaza.cjs');
const {network}=require('../static/florida-simulation-engine.js');

test('only the first cell accepts traffic, even if other cells have room',()=>{
  assert.equal(receiving(10,2,.3,80,0,0),20);
  assert.equal(receiving(10,2,.3,80,100,10),0);
  assert.ok(Math.abs(receiving(10,2,.3,80,99.9,10)-.24)<1e-8);
  assert.throws(()=>receiving(10,2,.3,80,100,9));
  assert.throws(()=>receiving(10,2,.3,80,80,10));
  const a={lo:10,hi:20,linkPct:100,jamSeconds:10,feed:0};
  const b={...a,linkPct:10,jamSeconds:0,feed:4};
  const head={capacity:2,wave:6,dx:20};
  assert.equal(compare(a,b,head,80).seconds,2);
  assert.equal(compare(b,a,head,80).seconds,0);
  assert.throws(()=>compare({...a,feed:.01},b,head,80));
  assert.throws(()=>compare(a,{...b,lo:20},head,80));
});

test('ten-second bounds cover hidden first-cell stocks without assuming attempted flow',()=>{
  let state=321;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/2**32);
  for(let k=0;k<1500;k++){
    const head={capacity:2.5,wave:5.5,dx:18},stock=80;
    let changed=0;
    function sample(){
      const z=Array.from({length:10},()=>Array.from({length:8},()=>10*(1-rand()**3*(k%2?.02:1))));
      const total=z.map(r=>r.reduce((a,b)=>a+b));
      const rates=z.map(r=>Math.min(2.5,5.5*(10-r[0])/18));
      const feed=rates.reduce((a,b)=>a+b*rand(),0);
      return {rates,row:{lo:0,hi:10,linkPct:total.reduce((a,b)=>a+b)/8,
        jamSeconds:total.filter(n=>n>=.99*stock).length,feed}};
    }
    const a=sample(),b=sample();
    const result=compare(a.row,b.row,head,stock);
    for(let i=0;i<10;i++)changed+=b.rates[i]>a.rates[i];
    assert.ok(result.seconds<=changed);
    assert.ok(result.ceiling>=a.rates.reduce((x,y)=>x+y)-1e-7);
  }
});

const file=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-plaza-supply.json');
test('November shifted feed uses Plaza P2, with unchanged count and different in-segment time',
 {skip:!fs.existsSync(file)},()=>{
   const r=audit();assert.deepEqual(r,JSON.parse(fs.readFileSync(file)));
   assert.deepEqual([r.bin,r.shift.start,r.shift.end,r.tight.start,r.tight.end],[3,610,730,620,650]);
   assert.deepEqual(r.blocks.filter(v=>v.jam===10).map(v=>v.seconds),[7,7,4]);
   assert.ok(r.tight.upper<.431&&r.tight.after>44.55&&r.tight.before<.283);
   assert.equal(r.tight.unknown7,30);assert.equal(r.tight.unknown8,0);
   assert.ok(Math.abs(r.timeChange-3243.6213328)<1e-6);
   assert.ok(Math.abs(r.timeChange-r.delayChange)<1e-6);
   assert.match(describe(r,t=>t),/0.431.*44.55.*18 of these 30.*unknown/);
   assert.match(comparison(r,t=>t),/161.36.*108.*21.60.*1.21.*2.67.*60 to 20/);
   const study=structuredClone(require('../static/florida-simulation-phase-study.local.json'));
   const b=structuredClone(require('../static/florida-simulation-phase-boston.local.json'));
   const mesh=network({sites:study.geometry},study.physics);
   b.density.before[2][134]+=.25;
   assert.throws(()=>analyze(study,b,mesh));
   b.density.before[2][134]-=.25;
   for(const k of ['prior','trial']){
     const signal=study.periods.nov.evidence[4][k].find(([n,s])=>n===151&&s==='RGR?RG?R');
     signal[1]='RGR?RGGR';
   }
   assert.throws(()=>analyze(study,b,mesh));
});
