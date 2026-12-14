'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const test=require('node:test');
const {coverage,labels,events,tally,summarize}=require('../../scripts/sr436_phase_passage.cjs');
const {verify,rate}=require('../static/florida-phase-passage.js');
const dir='westbound';
const sample=(options={})=>({
  source_key:['local','1','1'],direction:dir,class_type:1,
  movement:{turn:'straight',role:'through',incoming_direction:dir,outgoing_direction:dir},
  points:[[0,116,0],[1,114,2.5],[2,111,3],[3,109,5],[4,99,9]],
  original_receipt_offsets_s:[0,1,2.4,3.8,4.2],...options});
test('measured WB crossing uses the same bracket on both clocks and a separate release',()=>{
  const t=sample(),z=events([t,t],100,dir);
  assert.equal(z.duplicates,1);
  assert.equal(z.items[0].pass[0],2.5);
  assert.ok(Math.abs(z.items[0].pass[1]-3.1)<1e-12);
  assert.deepEqual(z.items[0].pass,z.items[0].continued);
  assert.deepEqual(z.items[0].release,[1,1]);
  const data=tally(['R','R','R','G','G'],z.items,'pass',0,5);
  assert.equal(data.observed.R,1);assert.equal(data.receipt.G,1);
  assert.equal(data.both,1);assert.equal(data.same,0);
  assert.equal(tally(['R','R','R','G','G'],z.items,'pass',0,3).switches['R-outside'],1);
});
test('never bridge a timing gap, turn, inferred track, or role mismatch',()=>{
  const bad=[{stationary_context:true},{timing_uncertain:true},{method:'match'},
    {movement:{turn:'right'}},{class_type:14},{original_receipt_offsets_s:[0,1,2,4,5]}];
  assert.equal(events(bad.map(sample),100,dir).items.length,0);
  assert.equal(events([sample()],100,'eastbound').items.length,0);
  const fragmented=sample({original_receipt_offsets_s:[0,1,3,4,7]});
  assert.deepEqual(events([fragmented],100,dir).items,[{pass:[2.5,3.5],release:null,continued:null}]);
  assert.equal(events([sample({speed_available:false})],100,dir).items[0].release,null);
  const mismatch=sample();mismatch.movement.incoming_direction='eastbound';
  assert.throws(()=>events([mismatch],100,dir));
});
test('exposure is limited to interior seconds with uninterrupted local support',()=>{
  const mask=Array(16).fill(null);
  const seq='GGGGGG?YRRRRRRRR';
  assert.deepEqual(labels(seq,mask,0,8),['edge','edge','G','G','edge','edge','unknown','yellow']);
  mask[10]='delivery';
  const v=labels(seq,mask,8,16);
  assert.deepEqual(v,['edge','edge','delivery','edge','edge','R','edge','edge']);
  assert.equal(summarize(v,[],0,8).seconds.R,1);
  assert.equal(rate(5,10),'30.0');assert.equal(rate(0,0),'—');
  const bins=Array.from({length:12},(_,j)=>({queueN:j===1?299:300}));
  const m=coverage(bins,{receipt_gaps:[[4.1,5.7]],observation_gaps:[[299,303]]});
  assert.equal(m.filter(x=>x==='delivery').length,3);
  assert.equal(m.filter(x=>x==='incomplete').length,300);
});
const root=path.join(__dirname,'../..'),source=path.join(root,'data/mgctm/phase-study-20261214/nov-phase-passage.json');
const local=path.join(root,'dashboard/static/florida-simulation-phase-passage.local.json');
test('retained and newly reported comparisons reconcile to the same map and coverage',
  {skip:!fs.existsSync(source)||!fs.existsSync(local)},async()=>{
  const z=JSON.parse(fs.readFileSync(source)),a=JSON.parse(fs.readFileSync(local));
  const p=JSON.parse(fs.readFileSync(path.join(root,'dashboard/static/florida-simulation-phase-study.local.json'))).periods.nov;
  assert.ok(await verify(a,p));
  assert.equal(await verify({...a,start:0},p),false);
  assert.equal(await verify({...a,clockHash:'other'},p),false);
  const bad=structuredClone(a);bad.rows[0].detail[0].pass[1][1]++;
  assert.equal(await verify(bad,p),false);
  for(const r of z.rows){
    assert.equal(r.duplicates,0);
    const c=a.rows.find(x=>x.i===r.i&&x.direction===r.direction);
    for(const [j,v] of [r.early,r.later,...r.detail].entries()){
      const row=[c.early,c.later,...c.detail][j];
      assert.deepEqual(row.seconds,a.keys.map(k=>v.seconds[k]));
      for(const k of ['pass','continued','release']){
        assert.equal(v[k].both,v[k].same);
        assert.deepEqual(row[k],['observed','receipt'].map(m=>a.keys.map(key=>v[k][m][key])));
      }
    }
  }
  const site=z.rows.filter(r=>r.i===2);
  for(const r of site)assert.equal(r.assumed,true);
  const e=site.find(r=>r.phase===6),w=site.find(r=>r.phase===2);
  assert.deepEqual([e.early.seconds.G,e.early.seconds.R,e.early.pass.observed.G,e.early.pass.observed.R],[241,66,107,0]);
  assert.equal(e.early.continued.observed.G,107);
  assert.equal(e.early.pass.observed.unknown,159);
  assert.equal(Object.values(w.early.pass.observed).reduce((x,y)=>x+y),0);
  assert.equal(w.later.pass.observed.G,1);
});
