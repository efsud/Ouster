'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {compare,decision,evaluate,p95,revisedInput}=require('../../scripts/sr436_phase_replay.cjs');

test('a phase fill cannot rewrite previously observed colors',()=>{
 const net={sites:[{name:'test',replay:[[3600,'?GG?????']]}]};
 const data={sites:[{name:'test',replay:[[3600,'?RG?????']],bins:[]}]};
 assert.throws(()=>revisedInput(net,data),/observed indication/);
});

test('scoring uses original support and excludes boundary demand',()=>{
 const src={observed:{count:20,delay:8,coveredSeconds:300},boundary:true,countReasons:[],delayReasons:[]};
 const sim={count:25,delay:15,queue:20};
 const r=evaluate(src,sim,sim,12);
 assert.equal(r.count.after,null);
 assert.equal(r.delay.after,7);
 assert.equal(r.queue.before,8);
 src.delayReasons=['unknown original phase'];
 assert.equal(evaluate(src,sim,sim,12).delay.after,null);
 src.delayReasons=[];src.observed.coveredSeconds=299;
 assert.equal(evaluate(src,sim,sim,12).queue.after,null);
 assert.equal(p95([60,0,0,0,0]).toFixed(1),'48.0');
});

test('no delay win through lost support or worse directional counts',()=>{
 const sample=direction=>({direction,errors:{delay:{before:3,after:2},count:{before:-2,after:1},queue:{before:null,after:null}}});
 const a=sample('eastbound'),b=sample('westbound');
 assert.equal(decision([a,b]).passes,true);
 a.errors.count.after=2.1;
 assert.equal(decision([a,b]).passes,false);
 a.errors.count.after=1;b.errors.delay.after=null;
 assert.equal(decision([a,b]).passes,false);
 assert.equal(compare([a,b],'delay').loss,1);
});

const folder=path.join(__dirname,'../../data/mgctm/phase-study-20261214');
for(const day of ['nov','dec8']){
 const file=path.join(folder,day+'-replay.json');
 test(day+' archived replay retains matched support and storage bounds',{skip:!fs.existsSync(file)},()=>{
  const result=JSON.parse(fs.readFileSync(file));
  assert.equal(result.rows.length,168);
  assert.deepEqual(decision(result.rows),result.summary);
  for(const sim of [result.before,result.after])assert.ok(Math.abs(sim.audit.massResidual)<1e-6);
  for(const r of result.rows){
   if(r.known<240)assert.equal(r.errors.delay.after,null);
   if(r.boundary)assert.equal(r.errors.count.after,null);
   for(const s of [r.before,r.after]){
    assert.ok(s.queue>=0&&s.queue<=60.00001);
    assert.ok(s.linkPct===null||s.linkPct>=-1e-6&&s.linkPct<=100.00001);
   }
  }
 });
}
