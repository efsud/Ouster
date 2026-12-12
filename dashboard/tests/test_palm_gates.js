'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {simulate}=require('../static/florida-simulation-engine.js');
const {audit,measure}=require('../../scripts/palm_gate_measurements.cjs');

function track(id,t,x,move='EW'){
  return {direction:'westbound',source_key:['session',id,'1'],class_type:'1',movement:{movement:move},
    points:x.map((p,i)=>[t[i],p,12])};
}
test('entries deduplicate local IDs, give no credit for unseen crossings and retain exit-bin delay',()=>{
  const a=track('a',[298,300,302,304],[80,55,20,0]);
  const inside=track('b',[1,3],[20,5]);
  const hole=track('c',[1,9],[90,0]);
  const east={...track('d',[2,3],[80,0]),direction:'eastbound'};
  const site={id:'Palm',station_m:0,coverage:Array(60).fill(1),tracks:[a,inside,hole,east,structuredClone(a)]};
  const evidence=audit(site);
  assert.equal(evidence.tallies[70].unique,1);
  assert.deepEqual(evidence.tallies[10].moves,{EW:2});
  for(const g of [70,50,30]){
    const rows=measure(site,'westbound',g,15);
    assert.deepEqual(rows.map(r=>r.count),evidence.tallies[g].bins);
    assert.equal(rows[1].n,1);
  }
  const rows=measure(site,'westbound',70,15);
  assert.equal(rows[0].count,1);
  assert.equal(rows[0].n,0);
  assert.ok(Math.abs(rows[1].delay-(303-298.8-60/15))<1e-10);
});
function fixture(){
  const approaches={};
  for(const [arm,dest,ph] of [['W','ENS',6],['E','WSN',2]]){
    approaches[arm]={destinations:dest,turnCounts:[8,1,1],rate:Array(12).fill(.12),speed:17.8816,length:120,
      groups:{shared:2,left:1,right:1},phases:[ph,ph,ph]};
  }
  return {sites:[{id:'a',name:'fixture',template:{cycle:80,anchor:0,main:0,side:2,
    runs:[[40,'RGRRRGRR'],[5,'RYRRRYRR'],[30,'RRRGRRRG'],[5,'RRRYRRRY']]},
    replay:[[3600,'RGRRRGRR']],approaches}]};
}
test('relocating a gate preserves every physical cell density and all other counts and delays',()=>{
  const d=fixture(), options={fiveMinute:true,cellDensity:true,firstBin:3,endBin:5};
  const base=simulate(d,{},'replay',options);
  for(const g of [30,50]){
    const inner=simulate(d,{},'replay',{...options,measurementGate:{approach:'0E',upstreamMetres:g}});
    assert.deepEqual(inner.audit,base.audit);
    assert.deepEqual(inner.cellDensity,base.cellDensity);
    assert.deepEqual(inner.fiveMinute['0W'],base.fiveMinute['0W']);
    const bins=inner.fiveMinute['0E'];
    assert.equal(bins[2].count,0);assert.equal(bins[5].delay,null);
    assert.ok(bins[3].count>0&&bins[4].delay!==null);
    assert.ok(Math.abs(bins[4].delay)<1e-6);
  }
  assert.throws(()=>simulate(d,{},'replay',{measurementGate:{approach:'0E',upstreamMetres:40}}),/boundary/);
});

test('saved-hour map keeps a real zero, missing model and unavailable intervals distinct',()=>{
  const history=require('../static/florida-palm-history.js');
  const header='start_new_york,end_new_york,entry_gate_m,strip,entries,ctm_entries,through_phase_seconds,frame_seconds,two_gate_trips,mean_delay_s,ctm_mean_delay_s,broad_through_crossings,inside_original_strip,inside_mapped_strip,median_through_offset_north_m';
  const time='2026-12-09T07:05:00-05:00,2026-12-09T07:10:00-05:00';
  const text=header+'\r\n'+time+',70,observed,0,,298,290,0,,,11,0,11,21.4\r\n'+time+',70,mapped,14,,298,290,9,3.2,,11,0,11,21.4\r\n';
  const saved=history.read(text),start=Date.parse('2026-12-09T07:00:00-05:00')/1000;
  const p=history.packet(saved,start,{site:'Palm',map:{},speed:17.8816});
  assert.equal(p.gates[70].observed[1].count,0);assert.equal(p.gates[70].mapped[1].count,14);
  assert.equal(p.gates[70].model[1],null);assert.equal(p.gates[70].observed[0].count,null);
  assert.deepEqual(p.savedBins,[false,true,...Array(10).fill(false)]);
  assert.equal(p.lateral.bins[1].median,21.4);
});
