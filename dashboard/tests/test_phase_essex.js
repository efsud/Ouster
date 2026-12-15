'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {interval,combine,analyze}=require('../../scripts/sr436_phase_essex.cjs');
const {format,compatible,finding,description}=require('../static/florida-phase-essex.js');

test('a mixed ten-second total must allow for side turns and unstable through greens',()=>{
  assert.deepEqual(interval(8,6,4,3,4),{all:[4,6],stable:[1,4]});
  assert.deepEqual(interval(8,9,7,2,0),{all:[8,8],stable:[6,7]});
  assert.deepEqual(interval(5,7,0,0,8),{all:[0,0],stable:[0,0]});
  assert.throws(()=>interval(6,2,6,1,1));
  assert.throws(()=>interval(0,0,-1,0,0));
  assert.deepEqual(combine([interval(5,7,0,0,8),interval(1,1,2,0,0)]),{all:[1,1],stable:[1,1]});
});

test('enumerated integer flows attain the limits for every small feasible allocation',()=>{
  for(let stable=0;stable<=4;stable++)for(let edge=0;edge<=3;edge++)for(let side=0;side<=3;side++){
    for(let feed=0;feed<=10;feed++)for(let service=0;service<=8;service++){
      const choices=[];
      for(let a=0;a<=stable;a++)for(let b=0;b<=edge;b++){
        if(a+b>service||feed-a-b<0||feed-a-b>side)continue;
        choices.push({stable:a,all:a+b});
      }
      const get=()=>interval(feed,service,stable,edge,side);
      if(!choices.length){assert.throws(get);continue;}
      const result=get();
      for(const k of ['all','stable']){
        const vals=choices.map(q=>q[k]);
        assert.deepEqual(result[k],[Math.min(...vals),Math.max(...vals)]);
      }
    }
  }
});

test('a small positive discharge is distinct from zero and fractional ranges round outward',()=>{
  assert.equal(format([0,0]),'0');
  assert.equal(format([0,1e-9]),'<0.01');
  assert.equal(format([99.535,102.839]),'99.53–102.84');
});

const local=k=>path.join(__dirname,'../static/florida-simulation-phase-'+k+'.local.json');
const read=k=>JSON.parse(fs.readFileSync(local(k)));
const reportFile=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-essex-through.json');
test('all four saved comparisons agree with both clock tallies and reject changed feed or phase histories',
 {skip:![reportFile,...['study','boston','essex','passage'].map(local)].every(v=>fs.existsSync(v))},async()=>{
   const result=analyze(),study=read('study'),boston=read('boston');
   const pass=read('passage').rows.find(r=>r.i===3&&r.phase===2);
   assert.deepEqual(result,read('essex'));
   assert.deepEqual(result,JSON.parse(fs.readFileSync(reportFile)));
   assert.equal(await compatible(result,study,boston),true);
   assert.deepEqual(result.bins.map(r=>r.obs.both),[113,110,152,141]);
   assert.deepEqual(result.bins.map(r=>r.obs.continued),[94,91,122,127]);
   for(const [j,r] of result.bins.entries()){
     assert.equal(r.obs.stable,r.obs.shared);assert.equal(r.obs.red,0);
     assert.equal(r.obs.debursted,pass.detail[j].pass[0][0]);
     assert.equal(r.obs.receipt,pass.detail[j].pass[1][0]);
     for(const k of ['before','after']){
       assert.equal(r[k].mixed,0);
       assert.equal(r[k].all[0],r[k].all[1]);
     }
   }
   const two=result.bins[1];
   assert.match(finding(two,()=>'',result.start),/110 .*91 .*<0.01.*99.53–102.84/);
   assert.match(description(two),/133 of the 133/);
   assert.ok(two.before.all[1]<1e-8);
   assert.ok(two.after.stable[0]>two.obs.continued&&two.after.stable[1]<two.obs.both);
   assert.ok(result.bins[3].after.stable[1]<result.bins[3].obs.continued);
   boston.trace.after['2E'].timeline[30].feed++;
   assert.equal(await compatible(result,study,boston),false);
   study.periods.nov.evidence[3].prior[1][0]++;
   assert.equal(await compatible(result,study,read('boston')),false);
});
