'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const view=require('../static/florida-joint-phases.js');
const {build,target,files}=require('../../scripts/sr436_joint_phases.cjs');
const baseline=path.join(__dirname,'../static/florida-simulation-shared-turn.local.json');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const local=[...Object.values(files),target,baseline].every(f=>fs.existsSync(f));
const check=(name,fn)=>test(name,{skip:!local},fn);

check('the local evidence is reproducible, with complete chronological and per-movement displays',()=>{
  const original=read(target),report=build(),moves=read(files.movements),trial=read(baseline);
  assert.deepEqual(original,report);
  const p=view.adapt(report,moves,trial);
  for(const [i,site] of p.sites.entries())for(const pair of site.pairs)for(let b=0;b<=12;b++){
    const html=view.render(p,i,pair.target,pair.source,b);
    assert.doesNotMatch(html,/NaN|undefined|Infinity/);
    assert.ok(html.includes('Can P'+pair.source+' stand in for P'+pair.target+'?'));
    assert.ok(html.includes('No substitution'));
  }
  assert.equal(view.csv(p).trim().split('\r\n').length,393);
  assert.deepEqual(original,p);
  assert.throws(()=>view.render(p,0,1,1,0));assert.throws(()=>view.render(p,1,2,4,13));
});
check('distinguish overlap, coincident gaps and small but contradictory samples',()=>{
  const p=view.adapt(read(target),read(files.movements));
  const plaza=view.render(p,4,2,6,0),renaissance=view.render(p,2,8,3,0);
  assert.match(plaza,/321 disagreements in 3,471/);
  assert.match(plaza,/21 of the 71 seconds/);
  assert.match(plaza,/Westbound right/);
  assert.match(renaissance,/0 disagreements in 2,639/);
  assert.match(renaissance,/0 of the 617 seconds/);
  assert.match(renaissance,/Too few sequences/);
  assert.match(view.render(p,2,2,4,7),/13:46:39–13:51:39/);
  assert.match(view.render(p,2,2,4,0),/277 disagreements in 355/);
});
check('reject stale hashes, altered scopes, duplicate pairs, dates, shifted denominators and unearned support',()=>{
  const movements=read(files.movements),trial=read(baseline);
  for(const change of [
    x=>x.start--,x=>x.source.novClock='stale',x=>x.sites.reverse(),
    x=>x.sites[0].pairs[1]=x.sites[0].pairs[2],
    x=>x.sites[4].pairs[1].diagnostic[0].known++,
    x=>x.sites[2].pairs[0].replay.known--,
    x=>x.sites[2].pairs[0].selected=true,
    x=>x.sites[3].phases[0].missing++,
    x=>x.sites[0].moves[0].windows[0].greenStockS++,
    x=>x.sites[2].moves[0].phase=7
  ]){
    const q=read(target);change(q);assert.throws(()=>view.adapt(q,movements,trial));
  }
});
