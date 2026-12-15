'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {group,select,csv}=require('../../scripts/sr436_westbound.cjs');
const {replayBoston}=require('../../scripts/sr436_phase_flow.cjs');
const {values,decision,summary,modes}=require('../static/florida-westbound-metrics.js');

const sample=(direction='westbound')=>({
  direction,ref:{count:10,delay:4},reasons:{count:[],delay:[]},
  phase:{count:4,delay:9},flat:{count:6,delay:8},timed:{count:11,delay:7}
});
test('Boston profiles preserve each interval, including crossings exactly at a boundary',()=>{
  const counts=Array(3600).fill(0);
  counts[0]=2;counts[299]=3;counts[300]=1;counts[3599]=8;
  for(const width of [1,5,15,30,60,100,150,300])for(const share of [0,.25,.5,.75,1]){
    const out=group(counts,width,share);
    for(let t=0;t<3600;t+=300){
      const total=a=>a.slice(t,t+300).reduce((v,n)=>v+n,0);
      assert.ok(Math.abs(total(counts)-total(out))<1e-9);
    }
  }
  assert.equal(group(counts,1,.25)[299],.75+5/300*.75);
  assert.throws(()=>group(counts,31));
  assert.throws(()=>group(counts,1,-1));
  counts[1]=-1;
  assert.throws(()=>group(counts,5));
});
test('replay rejects any volume change even if hour total is correct',()=>{
  const input={sites:Array.from({length:7},()=>({name:'Boston Ave',approaches:{E:{rate:Array(12).fill(1)}}}))};
  const out=Array(3600).fill(1);out[30]=0;out[310]=2;
  assert.throws(()=>replayBoston(input,{},out),/Boston demand/);
});
test('both directions, delay and preservation of scored coverage are required',()=>{
  const trial=()=>[sample(),sample('eastbound'),sample('eastbound')];
  const initial=decision(trial(),'full');
  assert.ok(initial.passes);assert.equal(initial.west.n,1);assert.equal(initial.east.n,2);assert.equal(initial.delay.n,3);
  for(const [i,k,v] of [[0,'count',16],[1,'count',24],[2,'delay',24],[1,'delay',null],[1,'count',null]]){
    const rows=trial();rows[i].timed[k]=v;
    assert.equal(decision(rows,'full').passes,false);
  }
  const rows=trial();rows[1].timed.delay=null;
  assert.equal(decision(rows,'full').delay.lost,1);
  assert.equal(decision([sample()],'full').passes,false);
});
test('before and after share a reference and exclude boundary counts and weak visibility',()=>{
  const a=sample(),b=sample();
  a.reasons.count=['demand input'];b.reasons.delay=['weak two-gate visibility'];
  assert.equal(values(a,'count','full').change,null);
  assert.equal(summary([a,b],'delay','timing').n,1);
  assert.equal(summary([a],'count','timing').after,null);
  assert.equal(summary([b],'count','timing').change,-3);
  assert.equal(values(b,'count','gate').old,-6);
  assert.equal(values(b,'count','gate').next,-4);
});
test('a better westbound score is rejected when timing hurts the corrected baseline',()=>{
  const a={width:1,share:.5,scores:{full:{passes:true,west:{after:1}},timing:{passes:false}}};
  const b={width:30,share:.25,scores:{full:{passes:true,west:{after:3}},timing:{passes:true}}};
  assert.equal(select([a]),null);assert.equal(select([a,b]),b);
});
const file=path.resolve(__dirname,'../static/florida-simulation-westbound.local.json');
test('local map preserves the archived intervals, scoring and conservation',{skip:!fs.existsSync(file)},()=>{
  const data=JSON.parse(fs.readFileSync(file));
  assert.equal(data.geometry.length,7);assert.equal(data.csv,csv(data));
  assert.equal(data.csv.trim().split('\r\n').length,2689);
  for(const p of Object.values(data.periods)){
    assert.equal(p.rows.length,168);
    for(const name of Object.keys(modes))assert.deepEqual(decision(p.rows,name),p.scores[name]);
    for(const s of Object.values(p.audit)){assert.equal(s.cells,217);assert.ok(Math.abs(s.massResidual)<1e-6);}
    for(const r of p.rows){
      assert.equal(r.start,p.start+300*(r.bin-1));
      if(r.boundary)assert.equal(values(r,'count','full').change,null);
    }
    for(const layer of Object.values(p.density)){
      assert.equal(layer.length,12);
      for(const band of layer)assert.ok(band.length===217&&band.every(v=>v>=-1e-7&&v<=145+1e-7));
    }
  }
});
