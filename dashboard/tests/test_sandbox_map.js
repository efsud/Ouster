'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const data=require('../static/florida-sandbox-data.js');
const {create,target}=require('../../scripts/sr436_sandbox_export.cjs');
const {file,folder}=require('../../scripts/sr436_sandbox_study.cjs');
const skip=!fs.existsSync(target)||!fs.existsSync(file(folder,'diagnostic'));
const read=()=>JSON.parse(fs.readFileSync(target));
const row=(trips,delaySeconds,queue,backlog)=>({trips,delaySeconds,queue,backlog,
  entries:11,served:12,wait:800,through:10,left:1.5,right:.5,green:90,unknown:15});
test('time selection is local, validated, and aligned to the fractional start',()=>{
  const d={start:1795544199.120136};
  assert.deepEqual(data.span(d,1),['13:16:39','13:21:39']);
  assert.deepEqual(data.span(d,'validation'),['13:36:39','13:46:39']);
  assert.deepEqual(data.span(d,'later'),['13:46:39','14:16:39']);
  assert.deepEqual(data.span(d,12),['14:11:39','14:16:39']);
  for(const p of [0,'01','__proto__',' ',13,1.5,null])assert.throws(()=>data.range(p));
});
test('pool mass before division, keep missing directions blank and take backlog at period end',()=>{
  const run={bins:{'0W':[row(3,300,10,10)],'0E':[row(1,0,50,4)],'1N':[row(1e-10,0,60,28)]}};
  const main=data.aggregate(run,'main',1);
  assert.equal(main.delay,75);assert.equal(main.queue,30);assert.equal(main.backlog,14);
  assert.equal(data.aggregate(run,'east',1).through,10);
  assert.equal(data.aggregate(run,'side',1).delay,null);
  assert.equal(data.aggregate(run,'2S',1),null);
  const four=[...Array(4)].map((_,j)=>row(2,40,j*10,j+1));
  const r=data.aggregate({bins:{'3S':four}},'side','train');
  assert.equal(r.backlog,4);assert.equal(r.queue,15);assert.equal(r.delay,20);
  assert.equal(data.density({density:[[10],[20],[30],[40]]},0,'train'),25);
});
test('all paired map numbers match the locked study outputs and exclude private input fields',{skip},()=>{
  const d=read();assert.deepEqual(create(),d);
  assert.equal(d.cells.length,217);
  const serialized=JSON.stringify(d);
  for(const s of ['OBC-','object_id','raw','trajectory','sessionId','replay','episode','prefix','weights','parents','/Users/'])
    assert.ok(!serialized.includes(s),s);
  for(const mode of ['timed','flat']){
    const ref=d[mode].reference;
    for(const [id,r] of Object.entries(d[mode])){
      for(const b of Object.keys(data.blocks))for(const [k,a] of Object.entries(r.bins)){
        const x=data.aggregate(r,k,b);
        assert.ok(x.queue>=0&&x.queue<=60);
        assert.ok(Math.abs(x.through+x.left+x.right-x.served)<1e-6);
        if(k==='6N'||k==='6S')assert.equal(x.delay,null);
        assert.equal(a.length,12);
      }
      const csv=data.csv(d,mode,id).trim().split('\r\n').map(s=>s.split(','));
      assert.equal(csv.length,337);
      const h=csv.shift(),ix=k=>h.indexOf(k);
      assert.ok(csv.every(row=>row.length===h.length));
      assert.equal(csv.filter(row=>row[ix('status')]==='No modeled demand split').length,12);
      for(const row of csv){
        const name=row[ix('site')],dir=row[ix('approach')];
        if(name==='Boston Ave'&&dir.startsWith('From')){
          assert.equal(row[ix('before_delay')],'');assert.equal(row[ix('after_delay')],'');
          assert.equal(row[ix('delta_delay')],'');assert.notEqual(row[ix('after_backlog')],'');
        }
      }
      if(id==='learned'){
        const before=data.aggregate(ref,'6W','full'),after=data.aggregate(r,'6W','full');
        assert.ok(after.through<before.through);
        assert.deepEqual(r.scores.full.failures,['east.throughExit']);
      }
    }
  }
});
test('stale clock budgets, asymmetric support, inconsistent scores and nonphysical density fail closed',{skip},()=>{
  const source=read();
  for(const edit of [
    d=>d.timed.reference.bins['0W'][0].delaySeconds++,
    d=>d.timed.learned.bins['0W'][0].through++,
    d=>d.timed.learned.bins['0W'][0].unknown++,
    d=>d.timed.learned.scores.full.failures=[],
    d=>d.timed.learned.scores.full.qualifies=true,
    d=>d.flat.reference.density[1][2]=-12,
    d=>d.sites[6].options.hold[7].green++,
    d=>d.sites[5].name='<bad>',
    d=>d.cells.pop(),
    d=>delete d.timed.fixedSplit.bins['4S'],
    d=>d.timed.fixedOffset.plan[4]='override',
    d=>d.flat.learned.plan[3]='hold',
    d=>d.start+=86400
  ]){
    const d=structuredClone(source);edit(d);assert.throws(()=>data.verify(d));
  }
});
