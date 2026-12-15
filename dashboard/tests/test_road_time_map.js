'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const lib=require('../static/florida-road-time.js');
const {build,published}=require('../../scripts/sr436_road_time_map.cjs');
const {filename,files}=require('../../scripts/sr436_plaza_vehicle_time.cjs');
const {root}=require('../../scripts/sr436_plaza_trace.cjs');
const source=k=>path.join(root,'dashboard/static/florida-simulation-'+k+'.local.json');
const skip=[published,...[filename,...files].map(k=>path.join(root,k)),
  ...['westbound','plaza-clock','discharge'].map(source)].some(f=>!fs.existsSync(f));
const read=k=>JSON.parse(fs.readFileSync(source(k)));
function inputs(){
  const archive=read('westbound');
  const graph=require('../static/florida-simulation-engine.js').network({sites:archive.geometry},archive.physics);
  const clock=require('../static/florida-plaza-clock.js').adapt(read('plaza-clock'),archive);
  const discharge=require('../static/florida-discharge-review.js').adapt(read('discharge'),archive);
  return [read('road-time'),archive,graph,clock,discharge];
}

test('full-hour bars sum occupied time, split exclusions and average queue lengths',()=>{
  const rows=[];
  for(let i=0;i<7;i++)for(const dir of ['eastbound','westbound'])for(let bin=1;bin<=12;bin++){
    rows.push({i,dir,bin,link:true,name:'Station '+i,before:100,after:101,total:1,gate:3,upstream:-2,
      delay:4,scored:bin===2?0:4,excluded:bin===2?4:0,pairs:bin===2?0:1,queueBefore:bin,queueAfter:bin+1});
  }
  rows.push(...rows.slice(0,12).map(r=>({...r,dir:'side'})));
  const view={rows};
  const west=lib.select(view,'westbound',0),east=lib.select(view,'eastbound',2);
  assert.deepEqual(west.sites.map(r=>r.site),[6,5,4,3,2,1,0]);
  assert.deepEqual(east.sites.map(r=>r.site),[0,1,2,3,4,5,6]);
  assert.equal(west.all.total,84);
  assert.equal(west.all.scored,308);
  assert.equal(west.all.excluded,28);
  assert.equal(west.all.queueBefore,6.5);
  assert.equal(east.all.pairs,0);
  assert.equal(east.all.delay,28);
  assert.throws(()=>lib.select(view,'side',0));
  assert.throws(()=>lib.select(view,'eastbound',13));
  assert.throws(()=>lib.adapt({},{}));
});

test('private map packet is reproducible, contains only aggregates and is optional per study',{skip},()=>{
  const [report,archive,mesh,clock,discharge]=inputs();
  assert.deepEqual(JSON.parse(JSON.stringify(build())),report);
  assert.doesNotMatch(JSON.stringify(report),/source|hash|data\/|trace|fragment|\.json/);
  assert.equal(lib.adapt(report,archive,mesh,clock).size,2);
  assert.equal(lib.adapt(report,archive,mesh,null,discharge).size,2);
  const all=lib.adapt(report,archive,mesh,clock,discharge);
  assert.equal(all.size,4);
  for(const [t,view] of all){
    assert.equal(view.id,t.mode||'ramp'+t.periods);
    assert.equal(view.rows.length,324);
    assert.equal(lib.csv(view).trim().split('\r\n').length,325);
    for(const d of ['westbound','eastbound'])for(let b=0;b<=12;b++){
      const html=lib.render(view,d,b,3);
      assert.doesNotMatch(html,/NaN|undefined|Infinity/);
      assert.equal(html.match(/data-road-site=/g).length,7);
      assert.match(html,/America\/New_York/);
      assert.equal(lib.select(view,d,b).all.n,b?7:84);
    }
  }
  const t=all.get(clock.trials[1]);
  const focus=lib.render(t,'westbound',6,3,true);
  assert.match(focus,/502.31 vehicle-seconds.*480.77.*86 of 184/);
  assert.match(focus,/11 seconds.*13:44:02.*5.12 of 6.41.*13:46:09.*13:46:12/);
  assert.match(focus,/11.27 → 14.87 m. This interval was excluded/);
  assert.match(focus,/<details open>/);
  assert.match(lib.render(t,'westbound',0,4),/3.2%.*498.47.*478.65/);
  assert.match(lib.render(t,'eastbound',0,4),/58 more green/);
  assert.doesNotMatch(lib.render(t,'eastbound',0,4),/5.12 of 6.41/);
});

test('do not display mixed clocks, stale corrections, wrong geometry or changed masks',{skip},()=>{
  const original=inputs();
  for(const edit of [
    a=>a[0].start++,a=>a[0].retained='continuous',a=>a[0].cases.reverse(),
    a=>a[0].cases[0].rows[0].bins[0].delay++,a=>a[0].cases[3].rows.pop(),
    a=>a[0].cases[1].rows[0].bins[0].pairs=2,a=>a[0].window.steps++,
    a=>a[0].cases[1].rows.find(r=>r.key==='3E').bins[5].pairs=1,
    a=>a[2].cells[0].lanes++,a=>a[2].cells[0].dx++,a=>a[2].cells.reverse(),
    a=>a[1].geometry[0].approaches.W.length++,a=>a[3].trials[1].density.timed[5][12]++,
    a=>a[4].trials[0].rows[0].phase.queueMean++,
    a=>a[0].cases[0].rows.find(r=>r.key==='1N').bins[0].queueAfter++
  ]){
    const copy=structuredClone(original);
    edit(copy);
    assert.throws(()=>lib.adapt(...copy),/Inconsistent/,edit.toString());
  }
});
