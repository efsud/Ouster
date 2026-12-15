'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {attach,render,csv}=require('../static/florida-plaza-recovery.js');
const files=['local-approaches','plaza-timing','plaza-waits','plaza-recovery']
  .map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=files.some(f=>!fs.existsSync(f));
function inputs(){
  const [local,timing,plazaWaits,data]=files.map(f=>JSON.parse(fs.readFileSync(f)));
  return [{...local.periods.nov,timing,plazaWaits},data];
}

test('missing supplement cannot change the original display',()=>{
  const p={};
  assert.equal(render(p,0,false),'');
  assert.throws(()=>attach(p,{version:1}),/Incompatible/);
  assert.deepEqual(p,{});
});

test('inconsistent reports, masks, elapsed bounds or service fail before attaching',{skip},()=>{
  for(const change of [s=>s.start++,s=>s.gaps.pop(),s=>s.gaps[0].b++,
    s=>s.gaps[2].scored=false,s=>s.gaps[2].measuredDuring=[9,12],
    s=>s.gaps[2].ctmCompletions=1,s=>s.gaps[2].firstPhase2--,
    s=>s.gaps[2].cohort.afterReturn[0]=20,s=>s.gaps[2].cohort.delay++,
    s=>s.gaps[2].linkage[1].both[0]--,s=>s.gaps[2].cohort.minimumShareAtOrAfterPhase2=.5,
    s=>s.unknownDelayScored++]){
    const [p,data]=inputs();
    change(data);
    assert.throws(()=>attach(p,data),/Incompatible/);
    assert.ok(!p.recovery);
  }
});

test('same completion gate, correct local times, edge censoring and every map link',{skip},()=>{
  const [p,data]=inputs();
  const initial=JSON.stringify(p.rows);
  attach(p,data);
  for(let j=0;j<=12;j++){
    const html=render(p,j,true);
    assert.match(html,/13:44:20 → 13:45:30/);
    assert.match(html,/98\.88%/);
    assert.match(html,/13 continuous tracks/);
    assert.match(html,/Observed completions<\/th><th>CTM completions/);
    assert.equal(html.match(/data-gap-bin=/g).length,6);
    assert.equal((html.match(/class="current"/g)||[]).length,data.gaps.filter(r=>r.bin===j).length);
    assert.doesNotMatch(html,/NaN|undefined/);
  }
  assert.equal(JSON.stringify(p.rows),initial);
  const [head,...lines]=csv(p).trim().split('\r\n').map(x=>x.split(','));
  assert.equal(lines.length,6);
  assert.equal(head.length,35);
  const get=(i,k)=>lines[i][head.indexOf(k)];
  for(const [i,g] of data.gaps.entries()){
    assert.equal(lines[i].length,head.length);
    assert.equal(Date.parse(get(i,'start_utc')),Math.trunc((p.start+g.a)*1000));
    assert.equal(Date.parse(get(i,'start_ny').replace(' ','T')+'-05:00'),Math.floor(p.start+g.a)*1000);
    assert.equal(get(i,'zone'),'America/New_York');
    assert.equal(get(i,'delay_scored'),String(g.scored));
    assert.equal(get(i,'ctm_completions'),'0');
    assert.equal(Number(get(i,'observed_completions_min')),g.measuredDuring[0]);
    assert.equal(Number(get(i,'observed_completions_max')),g.measuredDuring[1]);
    assert.equal(Number(get(i,'gap_s')),g.b-g.a);
    assert.equal(Number(get(i,'ctm_entries')),g.entries);
    assert.equal(get(i,'after_return_min_s'),String(g.cohort?.afterReturn[0]??''));
    assert.equal(get(i,'both_min'),String(g.linkage?.[1].both[0]??''));
  }
  assert.equal(get(0,'before'),'');
  assert.equal(get(5,'after'),'');
  assert.equal(get(5,'first_phase2_ny'),'');
  assert.equal(get(2,'first_phase5_ny'),'2026-11-24 13:44:54');
  assert.equal(get(2,'first_phase2_ny'),'2026-11-24 13:45:30');
});
