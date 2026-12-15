'use strict';
const test=require('node:test'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const map=require('../static/florida-graph-pilot.js');
const {create,target}=require('../../scripts/sr436_graph_export.cjs');
const {file}=require('../../scripts/sr436_graph_study.cjs');
const {paths,root}=require('../../scripts/sr436_plaza_trace.cjs');
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const dashboard=path.join(root,paths.dashboard);
const local=[file('diagnostic'),dashboard,target].every(f=>fs.existsSync(f));
const check=(name,fn)=>test(name,{skip:!local},fn);
check('map and exports use the sealed pilot and the original scoring gates for all 168 intervals',()=>{
  const packet=create(),master=read(dashboard);
  assert.deepEqual(packet,read(target));
  for(const name of ['weights','centers','probes','learned','parents','source','trainState'])assert.ok(!(name in packet));
  const data=map.adapt(packet,master);
  assert.equal(data.rows.length,168);
  assert.equal(data.scores.full.delay.n,109);
  assert.equal(data.blocks.full.common.delay.n,94);
  assert.equal(data.blocks.diagnostic.common.delay.n,53);
  assert.match(map.headline(data),/13:16:39–14:16:39 America\/New_York/);
  assert.match(map.headline(data),/rejected/);
  assert.match(map.stages(data),/Validation · 5–6/);
  for(const r of data.rows)if(r.bin===1)assert.deepEqual(r.previous,{delay:null,count:null});
  assert.ok(data.rows.every(r=>!r.boundary||r.previous.count===null));
  assert.equal(map.exportPairs(data).trim().split('\r\n').length,169);
  for(const d of ['westbound','eastbound'])for(let i=0;i<7;i++)for(let j=0;j<=12;j++){
    const rows=data.rows.filter(r=>r.direction===d&&r.i===i);
    assert.equal(rows.length,12);
    const detail=map.focus(data,j,i,d,'count');
    assert.equal(detail.includes('Omitted'),i===2);
    assert.ok(detail.includes(data.sites[i]));
    assert.match(detail,/6\.435/);
    assert.match(detail,/11\.452/);
    assert.match(detail,/data-graph-bin="10"/);
    assert.doesNotMatch(detail+map.support(rows,j),/undefined|Infinity|NaN/);
  }
  assert.deepEqual(master,read(dashboard));
});
check('refuse changed clocks, mixed sources, lost pairs, and corrupted common samples or transfers',()=>{
  const archive=read(dashboard);
  for(const change of [
    v=>v.qualified=true,v=>v.start--,v=>v.sites.reverse(),
    v=>v.before.density[0][0]++,v=>v.after.density[2].pop(),
    v=>v.before.audit.phaseHash='old',v=>v.after.audit.maxClass=.01,
    v=>v.after.bins['2E'][0].green--,v=>v.after.bins['5W'][2].moves[2].trips++,
    v=>v.blocks.train.metrics.east.mask.reverse(),v=>v.blocks.validate.metrics.west.gained++,
    v=>v.blocks.diagnostic.common.delay.mask.pop(),v=>v.blocks.full.common.east.persistence++,
    v=>v.transfers[0].windows[0].mass++,v=>v.transfers.pop()
  ]){
    const trial=read(target);change(trial);assert.throws(()=>map.adapt(trial,archive));
  }
});
