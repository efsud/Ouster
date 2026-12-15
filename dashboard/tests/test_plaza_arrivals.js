'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const ui=require('../static/florida-plaza-arrivals.js');
const cs=require('../static/florida-plaza-cells.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['westbound','plaza-cells','plaza-clock','discharge','plaza-arrival-limits'].every(k=>fs.existsSync(file(k)));
function load(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const west=read('westbound');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:west.geometry},west.physics);
  const clock=require('../static/florida-plaza-clock.js').adapt(read('plaza-clock'),west);
  const ramps=require('../static/florida-discharge-review.js').adapt(read('discharge'),west);
  const cells=cs.adapt(read('plaza-cells'),west,mesh,clock,ramps);
  return [read('plaza-arrival-limits'),cells,west,mesh];
}
test('optional map module rejects unversioned data',()=>{
  assert.throws(()=>ui.adapt({version:0}),/Inconsistent/);
});
test('rejects changed gates, area limits, upstream conditions, count masks or observation profile',{skip},()=>{
  const [raw,...rest]=load(),before=JSON.stringify(rest[1]);
  for(const edit of [
    p=>p.flags[0].reasons=[],p=>p.flags[10].adjusted=true,p=>p.start++,p=>p.upstream.steps--,
    p=>p.upstream.bins[0].begin++,p=>p.upstream.bins[6].minimumMoved=0,p=>p.upstream.storage--,
    p=>p.cases[4].bins[3].measured++,p=>p.cases[2].bins[1].time++,p=>p.cases[0].bins[3].left--,
    p=>p.cases[1].bins[11].slotLead[0]++,p=>p.windows[3].upstream.maxArea++,
    p=>p.windows[2].upstream.minimumMoved++,p=>p.windows[2].floor--,p=>p.windows[5].n--,
    p=>p.windows[0].cases.ramp2.continuousLead[0]++,p=>p.windows.pop()
  ]){
    const clone=structuredClone(raw);edit(clone);
    assert.throws(()=>ui.adapt(clone,...rest),/Inconsistent/);
  }
  assert.equal(JSON.stringify(rest[1]),before);
});
test('all five physical cases keep their own data and only the timed case has Palm releases',{skip},()=>{
  const study=ui.adapt(...load());
  for(const k of Object.keys(cs.names))for(let i=0;i<=12;i++){
    const s=ui.render(study,k,i);
    assert.equal((s.match(/<tr class="current"/g)||[]).length,i?1:0);
    assert.equal((s.match(/<tr class=/g)||[]).length,12);
    assert.equal(s.includes('Optimistic ceiling'),k==='timed');
    assert.equal(s.includes('unavailable for this scenario'),k!=='timed');
    assert.ok(s.includes(cs.names[k]));
    assert.ok(s.includes('America/New_York'));
    assert.doesNotMatch(s,/NaN|undefined|Infinity/);
  }
  const early=ui.render(study,'timed',4);
  assert.match(early,/189.32 vehicle-seconds missing/);
  assert.match(early,/13:31:39–13:36:39 America\/New_York<\/b> · Scored for delay · adjusted time/);
  assert.match(early,/4.15 s earlier/);
  assert.match(early,/27.4–32.4 s earlier/);
  assert.match(ui.render(study,'timed',5),/23.4–28.4 s later/);
  assert.match(ui.render(study,'timed',10),/Excluded from delay · weak two-gate visibility/);
  assert.match(ui.render(study,'timed',0),/606.96 of 1416.92/);
});
test('download preserves each interval, clock flag and scenario without borrowing upstream flows',{skip},()=>{
  const study=ui.adapt(...load());
  const rows=ui.csv(study).trim().split('\r\n').map(s=>s.split(',').map(k=>k.replaceAll('"','')));
  const fields=rows.shift();
  assert.equal(rows.length,390);
  assert.equal(new Set(fields).size,fields.length);
  const ids=new Set();
  for(const row of rows){
    assert.equal(row.length,fields.length);
    const r=Object.fromEntries(fields.map((k,i)=>[k,row[i]]));
    const w=study.spans.get(r.first_bin+'-'+r.last_bin);
    const id=Object.keys(cs.names).find(k=>cs.names[k]===r.scenario);
    ids.add([w.first,w.last,id].join('/'));
    assert.equal(Number(r.ctm_vehicle_s),w.cases[id].area);
    assert.equal(Number(r.observed_min_vehicle_s),w.floor);
    assert.equal(Number(r.min_moved_fixed_exits),w.cases[id].minimumMoved);
    assert.equal(Number(r.delay_scored_intervals),w.scored);
    assert.equal(Number(r.flagged_intervals),w.flagged);
    assert.equal(r.max_area_with_palm_vehicle_s,id==='timed'?String(w.upstream.maxArea):'');
    assert.equal(r.palm_side!=='',id==='timed'&&w.first===w.last);
    assert.equal(r.time_zone,'America/New_York');
    assert.equal(Date.parse(r.end_utc_exclusive)-Date.parse(r.start_utc),(w.last-w.first+1)*300000);
  }
  assert.equal(ids.size,390);
});
