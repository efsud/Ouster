/* Read-only queue diagnostic. Read existing paired comparisons only.
 * No calls to simulate(), archived signal changes, or access to raw tracks. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {summarize,changes,change}=require('../dashboard/static/florida-phase-queues.js');
const root=path.resolve(__dirname,'..');
const mapFile=path.join(root,'dashboard/static/florida-simulation-phase-study.local.json');
const dir=path.join(root,'data/mgctm/phase-study-20261214');
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-8);
const digest=b=>createHash('sha256').update(b).digest('hex');
const directions=['eastbound','westbound'];

function review(rows,summary){
  const keys=new Set();
  for(const r of rows){
    assert.ok(Number.isInteger(r.i)&&r.i>=0&&r.i<7&&directions.includes(r.direction));
    assert.ok(Number.isInteger(r.bin)&&r.bin>=1&&r.bin<=12);
    keys.add([r.i,r.direction,r.bin].join('|'));
    for(const k of ['queue','delay','count'])for(const side of ['before','after']){
      const error=r.errors[k],reasons=error[side+'Reasons'];
      if(reasons.length){assert.equal(error[side],null);continue;}
      assert.ok(Number.isFinite(r[side][k])&&Number.isFinite(r.observed[k]));
      near(error[side],r[side][k]-r.observed[k]);
      if(k==='queue'){
        assert.equal(r.observed.coveredSeconds,300);
        assert.ok(r.i!==5||r.direction!=='westbound');
      }
    }
  }
  assert.equal(rows.length,168);assert.equal(keys.size,168);
  const all=summarize(rows),byDirection={};
  for(const direction of directions){
    const selected=rows.filter(r=>r.direction===direction);
    const sites=Array.from({length:7},(_,i)=>{
      const z=selected.filter(r=>r.i===i);
      return {i,name:z[0].site,...summarize(z)};
    });
    byDirection[direction]={...summarize(selected),sites};
  }
  for(const [key,z] of [['queue',all.queue],['delay',all.delay],
      ['east',byDirection.eastbound.count],['west',byDirection.westbound.count]]){
    for(const field of ['n','before','after','change','biasBefore','biasAfter'])near(z[field],summary[key][field]);
  }
  const changed=changes(rows).map(r=>({i:r.i,bin:r.bin,direction:r.direction,
    recorded:r.observed.queue,before:r.before.queue,after:r.after.queue,
    queueDelta:change(r,'queue'),delayDelta:change(r,'delay'),countDelta:change(r,'count')}));
  near(changed.reduce((v,r)=>v+r.queueDelta,0)/all.queue.n,all.queue.change);
  return {all,byDirection,changed};
}

function audit(){
  checkLock();
  const bytes=fs.readFileSync(mapFile),map=JSON.parse(bytes);
  assert.equal(map.version,1);
  const mesh=network({sites:map.geometry},map.physics);
  const approaches=mesh.approaches.filter(a=>a.main);
  assert.equal(approaches.length,14);
  for(const a of approaches){
    const group=a.groupsByMove[0].map(id=>mesh.cells[id]);
    assert.deepEqual(group.map(c=>c.dx),[20,20,20]);
    assert.ok(group.every(c=>c.inside&&c.group==='shared'));
  }
  const result={version:1,mapHash:digest(bytes),sensitivityMetres:12,days:{}};
  for(const day of ['nov','dec8']){
    const input=fs.readFileSync(path.join(dir,day+'-retained.json'));
    const data=JSON.parse(input),view=map.periods[day];
    assert.equal(data.day,day);
    assert.equal(view.start,data.start);assert.equal(view.end-view.start,3600);
    assert.deepEqual(view.rows,data.rows);assert.deepEqual(view.summary,data.summary);
    for(const row of data.rows)assert.equal(row.start,data.start+300*(row.bin-1));
    result.days[day]={sourceHash:digest(input),...review(data.rows,data.summary)};
  }
  return result;
}
if(require.main===module)console.log(JSON.stringify(audit()));
module.exports={audit,review};
