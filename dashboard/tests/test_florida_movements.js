'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs');
const {expand,countWindow,auditSite,build,inputs}=require('../../scripts/sr436_movement_coverage.cjs');
const view=require('../static/florida-movements.js');
const run=s=>Array(300).fill(s);
test('the replay must have exactly one hour with eight explicit states per second',()=>{
  assert.equal(expand([[100,'GYR?????'],[3500,'????????']]).length,3600);
  for(const r of [[[3599,'????????']],[[3600,'?R?..???']],[[3601,'????????']],[[3600,'?']]])assert.throws(()=>expand(r));
});
test('recovered colors are distinct from original reports and joint evidence',()=>{
  const orig=run('?G?R?G??'),used=run('?G?R?GG?');
  const a=countWindow(orig,used);
  assert.deepEqual(a.phases[6],{R:0,Y:0,G:0,missing:0,addedG:300,addedY:0,addedR:0});
  assert.deepEqual(a.joint[0],{a:2,b:4,known:300,different:300,bothGreen:0});
  assert.deepEqual(a.joint[1],{a:2,b:6,known:300,different:0,bothGreen:300});
  assert.equal(a.joint[2].known,0);
  assert.throws(()=>countWindow(orig,run('?R?R?G??')),/changed/);
  assert.throws(()=>countWindow(orig,run('????????')),/changed/);
});
test('an unknown at a bin boundary stays in its own interval and bin summaries must reconcile',()=>{
  const replay=[[300,'RGRRRGRR'],[1,'R?RRRGRR'],[3299,'RGRRRGRR']];
  const bins=Array.from({length:96},(_,i)=>{
    const unknown=Number(i===9);
    return {bin:Math.floor(i/8)+1,phase:i%8+1,known:300-unknown,unknown,addedGreen:0,addedYellow:0,addedRed:0};
  });
  const r=auditSite({replay},{replay,bins});
  assert.equal(r[0].phases[1].missing,0);assert.equal(r[1].phases[1].missing,1);
  assert.equal(r[1].joint[0].known,299);
  bins[9].unknown=0;
  assert.throws(()=>auditSite({replay},{replay,bins}));
});
const available=Object.values(inputs).every(file=>fs.existsSync(file));
const model=available?JSON.parse(fs.readFileSync(inputs.model)):null;
const packet=available?build():null;
test('positive turn weights reflect the fitted arterial and side approach sample',{skip:!available},()=>{
  const result=view.adapt(packet,model);
  for(const [i,site] of result.sites.entries()){
    for(const [arm,a] of Object.entries(site.arms)){
      const rows=view.slice(result,'nov',i,0).turns.filter(x=>x.arm===arm);
      const expected=a.active?1:0;
      assert.ok(Math.abs(rows.reduce((t,x)=>t+(x.share??0),0)-expected)<1e-12);
      assert.deepEqual(rows.map(x=>x.n),model.geometry[i].approaches[arm].turnCounts);
      if(a.active)assert.equal(a.phases[2],a.phases[0]);
      else assert.ok(rows.every(x=>x.phase===null&&x.share===null));
    }
  }
  assert.equal(result.sites[2].arms.S.active,false);
  const plaza=view.slice(result,'dec',4,0).turns.find(r=>r.arm==='N'&&r.movement==='Through');
  assert.equal(plaza.share,0);assert.ok(plaza.classified>0);
});
test('all intervals share the hourly split, while the clock changes with the window',{skip:!available},()=>{
  for(const day of ['nov','dec'])for(const i of packet.sites.keys()){
    const hour=view.slice(packet,day,i,0);
    const rows=Array.from({length:12},(_,j)=>view.slice(packet,day,i,j+1));
    for(const r of rows)assert.deepEqual(r.turns,hour.turns);
    for(const [k,q] of hour.signals.entries()){
      for(const field of ['known','added','missing','G','Y','R','addedG','addedY','addedR']){
        assert.equal(rows.reduce((t,r)=>t+r.signals[k][field],0),q[field]);
      }
      assert.equal(q.known+q.added+q.missing,3600);
    }
    assert.equal(view.csv(packet,day,0).trim().split('\r\n').length,85);
  }
});
test('out-of-date movement data cannot alter a working map',{skip:!available},()=>{
  for(const change of [d=>d.sites[2].arms.W.nov[0]++,d=>d.periods.dec.start++,
    d=>d.periods.nov.bins[2][0].phases[0].missing++,d=>d.sites[4].arms.E.phases.fill(1),
    d=>d.periods.nov.bins[0][0].joint[0].known=301]){
    const v=structuredClone(packet);change(v);
    assert.throws(()=>view.adapt(v,model),/Incompatible/);
  }
});
