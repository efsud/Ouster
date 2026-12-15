'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {create,target}=require('../../scripts/sr436_shared_export.cjs');
const view=require('../static/florida-shared-turn.js');
const {files}=require('../../scripts/sr436_shared_study.cjs');
const {root,paths}=require('../../scripts/sr436_plaza_trace.cjs');
const path=require('node:path');
const base=path.join(root,paths.dashboard);
const local=[base,target,...files].every(f=>fs.existsSync(f));
const check=(name,fn)=>test(name,{skip:!local},fn);
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));

check('the installed local overlay exactly reproduces the privately sealed runs',()=>{
  assert.deepEqual(read(target),create());
  const packet=read(target),control=read(base),p=view.adapt(packet,control);
  assert.equal(p.start,control.periods.nov.start);
  assert.match(view.headline(p),/13:16:39–14:16:39 America\/New_York/);
  assert.match(view.headline(p),/rejected/);
  assert.match(view.stages(p),/4\.59e-8/);
  assert.equal(p.scores.full.delay.n,109);
  assert.equal(p.scores.full.west.n,52);
  assert.equal(p.scores.full.east.n,36);
  assert.deepEqual(p.density.phase,packet.before.density);
  assert.deepEqual(p.density.timed,packet.after.density);
  assert.deepEqual(control,read(base));
});

check('refuse swapped site, wrong date, lost mask, signal mismatch, malformed movements and altered score',()=>{
  const control=read(base);
  for(const fn of [
    x=>x.sites.reverse(),x=>x.qualifies=true,x=>x.start++,
    x=>x.before.density[5][6]++,x=>x.after.density[6].pop(),
    x=>x.scores.early.east.mask.pop(),x=>x.scores.later.west.after++,
    x=>x.scores.full.pass=true,x=>x.after.audit.maxMass=.01,
    x=>x.after.bins['3S'][9].moves[2].entered++,
    x=>x.after.bins['2E'][0].known--,x=>x.after.audit.phaseHash='different'
  ]){
    const bad=read(target);fn(bad);assert.throws(()=>view.adapt(bad,control));
  }
});

check('all sites, directions and time windows include explicit unavailable values',()=>{
  const p=view.adapt(read(target),read(base));
  for(const direction of ['eastbound','westbound'])for(let i=0;i<7;i++){
    const rows=p.rows.filter(r=>r.direction===direction&&r.i===i);
    for(let bin=0;bin<=12;bin++)for(const metric of ['count','delay','entries']){
      const body=view.focus(p,bin,i,direction,metric);
      assert.equal(body.includes('Omitted'),i===2);
      assert.ok(body.includes(p.sites[i]));
      const html=view.intervals(rows,bin,metric);
      assert.equal(html.match(/data-bin=/g).length,12);
      if(metric==='count'&&rows[0].boundary)assert.match(html,/demand input/);
      if(direction==='westbound'&&i===1)assert.match(html,/weak two-gate visibility/);
      assert.doesNotMatch(body+html+view.support(rows,bin),/undefined|NaN|Infinity/);
    }
  }
  assert.equal(view.exportPairs(p).trim().split('\r\n').length,169);
  assert.equal(view.exportTurns(p).trim().split('\r\n').length,973);
});
