'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {bounds,change,summarize,changes}=require('../static/florida-phase-queues.js');
const {audit,review}=require('../../scripts/sr436_phase_queues.cjs');
const {p95}=require('../../scripts/sr436_phase_replay.cjs');
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8);

function row(q,b,a,delay=4,errors=[5,1]){
  return {observed:{queue:q,delay},before:{queue:b},after:{queue:a},
    errors:{queue:{before:q==null?null:b-q,after:q==null?null:a-q},
      delay:{before:errors[0],after:errors[1]},count:{before:null,after:null}}};
}

test('absolute-error bounds use one shared reference and clip to both ends of the strip',()=>{
  assert.deepEqual(bounds(20,60,0),{low:40,high:40});
  assert.deepEqual(bounds(0,20,0),{low:-4,high:20});
  assert.deepEqual(bounds(60,40,60),{low:-4,high:20});
  assert.deepEqual(bounds(10,40,31,0),{low:-12,high:-12});
  for(const bad of [undefined,null,-1,61,NaN])assert.throws(()=>bounds(20,60,bad));
  assert.throws(()=>bounds(0,20,0,-1));
});

test('interval extrema agree with exhaustive enumeration on an integer grid',()=>{
  for(const before of [0,1,20,40,60])for(const after of [0,1,20,40,60]){
    for(const q of [0,5,20,45,50,60]){
      const values=[];
      for(let x=0;x<=60;x++)if(Math.abs(x-q)<=12)values.push(Math.abs(after-x)-Math.abs(before-x));
      assert.deepEqual(bounds(before,after,q),{low:Math.min(...values),high:Math.max(...values)});
    }
  }
});

test('the 300-second percentile can be zero with a brief positive queue and can fall between cells',()=>{
  const values=n=>Array.from({length:300},(_,t)=>t<n?20:0);
  near(p95(values(14)),0);near(p95(values(15)),1);near(p95(values(16)),20);
});

test('missing support stays blank and improved delay may coincide with a larger queue error',()=>{
  const noQueue=row(null,40,0),noDelay=row(0,60,20,4,[null,7]),conflict=row(0,20,60);
  const rows=[noQueue,noDelay,conflict],copy=structuredClone(rows);
  const z=summarize(rows);
  assert.deepEqual(rows,copy);
  assert.equal(z.recordedZero,2);
  assert.equal(z.queue.n,2);assert.equal(z.delay.n,2);
  assert.equal(z.jointDelay.n,1);assert.equal(z.jointQueue.n,1);
  assert.equal(z.queue.change,0);assert.equal(z.jointQueue.change,40);
  assert.equal(z.jointDelay.change,-4);assert.equal(z.opposite,1);
  assert.equal(z.capBefore,1);assert.equal(z.capAfter,1);assert.equal(z.capBoth,0);
  assert.equal(change(noDelay,'delay'),null);
  assert.equal(change(noQueue,'queue'),null);
  assert.equal(summarize([noQueue]).queue.change,null);
  assert.equal(summarize([]).low,null);
});

test('a shifted estimate can have the same absolute error',()=>{
  const same=row(20,0,40),still=row(50,60,60);
  const z=summarize([same,still]);
  assert.equal(z.changed,1);assert.equal(z.tied,2);assert.equal(z.capBoth,1);
  assert.deepEqual(changes([same,still]),[same]);
});

const file=path.join(__dirname,'../static/florida-simulation-phase-study.local.json');
const skip=!fs.existsSync(file);
test('the archived map and all 336 original rows agree including the two different delay masks',{skip},()=>{
  const {nov,dec8}=audit().days;
  assert.deepEqual([nov.all.queue.n,nov.all.jointQueue.n,nov.all.recordedZero],[59,59,50]);
  assert.deepEqual([dec8.all.queue.n,dec8.all.jointQueue.n,dec8.all.recordedZero],[62,60,44]);
  assert.equal(nov.changed.length,8);assert.equal(dec8.changed.length,15);
  assert.ok(nov.all.low<0&&nov.all.high>0&&dec8.all.high<0);
  assert.ok(nov.byDirection.westbound.low>0);
  assert.ok(dec8.byDirection.westbound.low<0&&dec8.byDirection.westbound.high>0);
  for(const d of [nov,dec8]){
    const wb=d.byDirection.westbound;
    assert.equal(wb.nonzeroQueue.change,0);assert.ok(wb.queue.change>0);
    assert.ok(d.byDirection.eastbound.queue.change<0);
    assert.ok(d.changed.filter(x=>x.direction==='westbound').every(x=>x.recorded===0));
    assert.equal(wb.sites[5].queue.n,0);
  }
  const [one]=nov.changed.filter(x=>x.direction==='westbound');
  assert.equal(one.i,0);assert.equal(one.bin,2);
  near(one.queueDelta,40);near(nov.byDirection.westbound.queue.change,40/27);
  assert.ok(one.delayDelta<0&&one.countDelta<0);
});

test('missing rows, limited coverage and tampered comparisons fail the audit',{skip},()=>{
  const {rows,summary}=JSON.parse(fs.readFileSync(file)).periods.nov;
  assert.throws(()=>review(rows.slice(1),summary));
  const good=rows.find(r=>r.errors.queue.before!==null);
  good.observed.coveredSeconds=299;
  assert.throws(()=>review(rows,summary));
  good.observed.coveredSeconds=300;
  good.errors.queue.before+=1;
  assert.throws(()=>review(rows,summary));
});
