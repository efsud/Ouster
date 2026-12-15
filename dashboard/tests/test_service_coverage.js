'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),test=require('node:test');
const {activePhases,coverage,summarize,create,target}=require('../../scripts/sr436_service_coverage.cjs');
const {target:dashboard}=require('../../scripts/sr436_sandbox_export.cjs');
const {file,folder}=require('../../scripts/sr436_sandbox_study.cjs');
const {verify,csv,review}=require('../static/florida-service-coverage.js');
const read=path=>JSON.parse(fs.readFileSync(path));
const skip=![target,dashboard,file(folder,'diagnostic')].every(f=>fs.existsSync(f));

test('only positive weights on modeled arms require phases, including turns sharing an indication',()=>{
  const arms=[{modeled:false},{modeled:true,counts:[11,0,4],phases:[2,5,2]},
    {modeled:true,counts:[0,3,5],phases:[8,1,8]}];
  assert.deepEqual(activePhases(arms),[1,2,8]);
  arms[1].phases[0]=0;
  assert.throws(()=>activePhases(arms));
});

test('a reported red and an unreported indication are distinct without any green',()=>{
  const ticks=['?G???R??','RR???R??','??G??RG?'];
  assert.deepEqual(coverage(ticks,[1,2,6]),{noGreen:[1,6],incomplete:[1,2],incompleteSeconds:2});
  assert.deepEqual(coverage(ticks,[6]),{noGreen:[6],incomplete:[],incompleteSeconds:0});
  assert.throws(()=>coverage(['GG?'],[2]));
});

test('disjoint counts are recomputed after screening and the next instant is outside the window',()=>{
  const window=(lo,hi,extra)=>({lo,hi,eligible:true,noGreen:[],incomplete:[],unknownAtEnd:[],...extra});
  const data=[window(2,10),window(2,5,{unknownAtEnd:[6]}),window(5,9,{incomplete:[4]}),
    window(9,11,{noGreen:[2]}),window(11,14,{eligible:false})];
  assert.deepEqual(summarize(data),{all:{count:5,disjoint:4},eligible:{count:4,disjoint:3},
    green:{count:3,disjoint:2},complete:{count:2,disjoint:1},seam:{count:1,disjoint:1}});
});

test('local archive derives from both sealed models with no track identifiers or per-second clocks',{skip},()=>{
  const d=read(target);
  assert.deepEqual(create(),d);
  assert.equal(verify(d,read(dashboard)),d);
  const raw=JSON.stringify(d);
  for(const x of ['/Users/','OBC-','session','track_id','object_id','replay','anchor','template','profile'])
    assert.ok(!raw.includes(x),x);
  assert.match(review(d,6,'N').note,/through and right/);
  assert.match(review(d,2,'S').note,/absent/);
  assert.ok(d.sites[6].arms.slice(2).every(a=>a.repeated.delay===null&&a.shared));
  assert.deepEqual(d.sites.map(s=>s.review.selected.noGreen),[[],[],[],[],[],[],[4,8]]);
});

test('CSV distinguishes omitted approaches, unsupported turns and missing greens, preserving blanks',{skip},()=>{
  const [names,...data]=csv(read(target)).trimEnd().split('\r\n').map(row=>row.split(','));
  assert.equal(data.length,84);
  assert.equal(names.length,40);
  assert.equal(new Set(names).size,names.length);
  const counts={};
  for(const fields of data){
    assert.equal(fields.length,names.length);
    const r=Object.fromEntries(names.map((name,i)=>[name,fields[i]]));
    counts[r.status]=(counts[r.status]||0)+1;
    if(r.status==='No approach split'){
      assert.deepEqual([r.site,r.approach],['Renaissance Dr','From south']);
      assert.ok(fields.slice(7).every(x=>x===''));
      continue;
    }
    if(r.status==='No repeating green'){
      assert.equal(r.site,'Boston Ave');assert.ok(+r.recorded_green_s>0);
      assert.equal(+r.repeated_green_s,0);assert.equal(+r.repeated_unknown_s,342);
      assert.equal(+r.repeated_served_veh,0);
    }
    for(const k of ['retained','repeated']){
      const external=r.approach.startsWith('From')||r.site==='Boston Ave'&&r.approach==='Westbound'||
        r.site==='Cranes Roost'&&r.approach==='Eastbound';
      for(const f of ['arrivals_veh','outsideS_veh_s','backlog_veh'])assert.equal(r[k+'_'+f]!=='',external);
    }
  }
  assert.deepEqual(counts,{'Positive share':71,'No repeating green':4,'Zero share':6,'No approach split':3});
});

test('stale clocks, missing demand, false service, impossible storage and edited backlog fail closed',{skip},()=>{
  const ref=read(dashboard);
  for(const change of [
    d=>d.start++,d=>d.sites.reverse(),d=>d.sites[2].arms[3].counts[0]++,
    d=>d.sites[6].review.selected.noGreen.pop(),d=>d.sites[6].clocks.repeated[7].green++,
    d=>d.sites[4].review.counts.green.disjoint++,d=>d.sites[3].arms[0].phases[1]=6,
    d=>d.sites[4].arms[1].retained.meanStock=1e6,
    d=>d.sites[5].arms[0].repeated.measures.delaySeconds[2]=null,
    d=>d.sites[6].arms[2].repeated.measures.backlog[1]++,
    d=>{const m=d.sites[6].arms[3].repeated.measures;m.served[0]++;m.offered[0]++}
  ]){
    const data=read(target);change(data);assert.throws(()=>verify(data,ref));
  }
});
