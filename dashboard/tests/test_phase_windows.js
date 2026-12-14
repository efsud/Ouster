'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {analyze,stocks,period}=require('../static/florida-phase-windows.js');
const {audit,review,approach}=require('../../scripts/sr436_phase_windows.cjs');
const {network}=require('../static/florida-simulation-engine.js');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6);
function row(bin,direction='eastbound',trips=15,delay=8){
  return {i:1,bin,direction,before:{count:3,trips},after:{count:3,trips:25},observed:{n:18},
    errors:{count:{before:-3,after:2},delay:{before:delay,after:-4}}};
}

test('fixed windows include each boundary once and exclude missing delay from both paired values',()=>{
  const input=[row(1),row(2,'westbound',.8,null),row(3),row(10,'westbound',14),row(11),row(12,'westbound')];
  const x=analyze(input);
  assert.deepEqual(x.windows.map(z=>z.delay.n),[1,2,2]);
  assert.deepEqual(x.windows.map(z=>z.delay.gain),[1,0,0]);
  assert.equal(x.hour.delay.change,-4);assert.equal(x.hour.delay.n,5);
  assert.equal(x.hour.wb.n,3);assert.equal(x.gainedError,4);
  assert.equal(x.sparse.n,1);assert.equal(x.enough.n,4);
  assert.equal(x.selected[0].status,'Trial only');
  assert.equal(x.selected[0].oldError,null);
  assert.equal(x.selected[1].status,'Low completions');
  assert.equal(x.enoughWest.n,1);
  assert.equal(analyze([]).hour.delay.change,null);
});

test('either count regression, missing direction or lost delay coverage prevents a pass',()=>{
  const a=row(1),b=row(2,'westbound');
  assert.ok(period([a,b],1,2).passes);
  assert.equal(period([a,b],1,1).passes,false);
  for(const target of [a,b]){
    target.errors.count.after=-4;assert.equal(period([a,b],1,2).passes,false);
    target.errors.count.after=2;
  }
  b.errors.delay.after=null;
  assert.equal(period([a,b],1,2).passes,false);
  assert.equal(period([a,b],1,2).delay.loss,1);
});

test('stock counts only tagged trips and carries completions across five-minute boundaries',()=>{
  const rows=Array.from({length:12},(_,j)=>row(j+1,'westbound',3));
  rows[0].before.trips=1.5;rows[6].before.trips=4;
  const snapshot=structuredClone(rows);
  const path=stocks(rows.slice().reverse(),'before');
  assert.deepEqual(path,Array(6).fill(1.5).concat(Array(6).fill(.5)));
  assert.deepEqual(snapshot,rows);
  assert.throws(()=>stocks(rows.slice(1),'before'),/complete approach/);
  const local={volume:36,eligibleTrips:35.5,control:0};
  rows.forEach(r=>r.before.delaySeconds=0);
  assert.throws(()=>approach(rows,'before',local,1));
  near(approach(rows,'before',local,2).end.at(-1),.5);
  rows[2].direction='eastbound';assert.throws(()=>stocks(rows,'before'));
  rows[2].direction='westbound';rows[0].before.trips=4;
  assert.throws(()=>stocks(rows,'before'),/More tagged exits/);
});

const root=path.join(__dirname,'../..');
const view=path.join(root,'dashboard/static/florida-simulation-phase-study.local.json');
const file=path.join(root,'data/mgctm/phase-study-20261214/nov-retained.json');
const skip=![view,file].every(v=>fs.existsSync(v));
test('archived model and dashboard reconcile at both endpoints without reruns',{skip},()=>{
  const {nov,dec8}=audit().days;
  assert.deepEqual(nov.windows.map(w=>w.delay.n),[15,67,16]);
  assert.deepEqual(dec8.windows.map(w=>w.delay.n),[17,63,14]);
  assert.equal(nov.windows[1].passes,false);assert.equal(dec8.windows[1].passes,true);
  assert.ok(nov.windows[1].wb.change>2.8&&nov.windows[1].delay.change<0);
  assert.equal(nov.sparse.n,4);assert.equal(nov.enough.n,94);
  assert.ok(nov.enoughWest.change>0&&nov.hour.westDelay.change<0);
  assert.equal(dec8.enough.n,92);assert.equal(dec8.hour.delay.gain,7);
  assert.equal(dec8.selected.filter(r=>r.status==='Trial only').reduce((t,r)=>t+r.measured,0),513);
  near(nov.before.tagged,nov.after.tagged);
  assert.ok(dec8.before.tagged>236&&dec8.after.tagged<61);
  assert.ok(nov.before.parts.side.backlog>900);
  near(dec8.before.parts.side.backlog,dec8.before.backlog);
  for(const d of [nov,dec8]){
    near(d.before.arrived,d.after.arrived);
    for(const arm of [d.before,d.after]){
      near(arm.initial+arm.arrived-arm.left,arm.onRoad+arm.backlog);
      assert.ok(arm.tagged<=arm.onRoad);
    }
  }
});

test('changed masks, delay ratios, stock and mass invalidate the check',{skip},()=>{
  const data=JSON.parse(fs.readFileSync(file)),m=JSON.parse(fs.readFileSync(view));
  const mesh=network({sites:m.geometry},m.physics);
  for(const mutate of [x=>x.before.audit.final++,x=>x.rows[0].errors.delay.beforeReasons.push('gap'),
     x=>x.rows[0].after.trips++,x=>x.rows[0].before.delaySeconds++,x=>x.after.local['0W'].volume++]){
    const copy=structuredClone(data);mutate(copy);assert.throws(()=>review(copy,mesh));
  }
});

test('phase and replay sections use distinct element IDs',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../static/florida-phase-study.html'),'utf8');
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(a=>a[1]);
  assert.ok(ids.includes('edgeFinding')&&ids.includes('timeWindowFinding'));
  assert.equal(new Set(ids).size,ids.length);
});
