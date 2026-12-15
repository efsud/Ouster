'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const coverage=require('../static/florida-plaza-coverage.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['westbound','plaza-cells','plaza-arrival-limits','plaza-coverage'].every(k=>fs.existsSync(file(k)));
function load(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const west=read('westbound');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:west.geometry},west.physics);
  const cells=require('../static/florida-plaza-cells.js').adapt(read('plaza-cells'),west,mesh);
  const study=require('../static/florida-plaza-arrivals.js').adapt(read('plaza-arrival-limits'),cells,west,mesh);
  return [read('plaza-coverage'),study,cells];
}
test('rejects missing version',()=>{
  assert.throws(()=>coverage.adapt({}),/Inconsistent/);
});
test('requires original masks, time bases, counts, bounds, and example arithmetic',{skip},()=>{
  const [p,...context]=load();
  for(const edit of [
    c=>c.start++,c=>c.flags[4].gap=false,c=>c.stats.hour.bins.pop(),c=>c.stats.early.entries++,
    c=>c.tolerances[4]++,c=>c.stats.later.completions--,c=>c.stats.unflagged.bins.push(5),
    c=>c.stats[4].example.plaza.G--,c=>c.stats[4].example.palm.R++,c=>c.stats[4].example.allowedEnd++,
    c=>c.stats[8].example.ceiling++,c=>c.stats[8].example.observed--,c=>c.stats[8].example.upper--,
    c=>c.stats[11].missing.service[3]=-1,c=>c.stats[1].missing.palm[2]=NaN,
    c=>c.stats.scored.missing.both[0]++,c=>c.stats.hour.missing.greenCapacity[3]=300,
    c=>c.green.unflagged.completions=999,c=>c.green.hour.missing=999
  ]){
    const bad=structuredClone(p);
    edit(bad);
    assert.throws(()=>coverage.adapt(bad,...context),/Inconsistent/);
  }
});
test('each interval, gate, and tolerance keeps its own results',{skip},()=>{
  const p=coverage.adapt(...load()),prior=JSON.stringify(p);
  assert.throws(()=>coverage.render(p,0,12),/Inconsistent/);
  for(let n=0;n<=12;n++)for(const [i,t] of p.tolerances.entries()){
    const r=p.stats[n||'hour'],html=coverage.render(p,n,t);
    assert.equal(html.includes('class="coverageCase"'),t===5&&!!r.example);
    assert.match(html,/America\/New_York/);
    assert.doesNotMatch(html,/Infinity|NaN|undefined/);
    assert.ok(html.includes(r.entries+' entries at 70 m'));
    assert.ok(html.includes(r.completions+' completions at 10 m'));
    for(const k of ['fixed','both','service','greenCapacity'])assert.ok(html.includes('>'+r.missing[k][i].toFixed(2)+'</b>'));
  }
  assert.equal(JSON.stringify(p),prior);
  assert.match(coverage.render(p,8,5),/13:53:59–13:54:14 · 12 recorded completions/);
  assert.match(coverage.render(p,4,5),/clock or delivery flag/);
  assert.match(coverage.render(p,0,5),/40.17 of 157/);
});
test('all CSV rows use separate recorded samples and mark exclusions',{skip},()=>{
  const p=coverage.adapt(...load());
  const rows=coverage.csv(p).trim().split('\r\n').map(s=>s.split(',').map(k=>k.replaceAll('"','')));
  const head=rows.shift();
  assert.equal(rows.length,144);
  const ids=new Set();
  for(const row of rows){
    assert.equal(row.length,head.length);
    const r=Object.fromEntries(head.map((k,i)=>[k,row[i]]));
    const src=p.stats[r.selection],s=Number(r.extra_seconds_each_side),i=p.tolerances.indexOf(s);
    ids.add([r.selection,s].join('/'));
    assert.equal(r.zone,'America/New_York');
    assert.equal(r.observation_bins,src.bins.join('|'));
    assert.equal(Number(r.entries_observed),src.entries);
    assert.equal(Number(r.completions_observed),src.completions);
    assert.equal(Number(r.entry_shortfall_both),src.missing.both[i]);
    assert.equal(Number(r.completion_shortfall_timed),src.missing.service[i]);
    assert.equal(r.example_completions,s===5&&src.example?String(src.example.observed):'');
    assert.equal(r.full_green_completions,s===5&&p.green[r.selection]?String(p.green[r.selection].completions):'');
    if(r.selection==='hour'){
      assert.equal(r.delay_excluded_bins,'1|2|10|12');
      assert.equal(r.timing_flag_bins,'3|4|5|6|7|12');
    }
  }
  assert.equal(ids.size,144);
});
