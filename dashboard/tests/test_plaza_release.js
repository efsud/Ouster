'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {attach,render,csv}=require('../static/florida-plaza-release.js');
const timing=require('../static/florida-plaza-timing.js');
const sources=['local-approaches','plaza-timing','plaza-release'].map(k=>
  path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=sources.some(file=>!fs.existsSync(file));
function load(){
  const [r,arrival,release]=sources.map(file=>JSON.parse(fs.readFileSync(file)));
  const p=r.periods.nov;
  timing.attach(p,arrival);
  return [p,release];
}
test('a missing release overlay cannot block the timing display',()=>{
  assert.equal(render({},0),'');
  assert.throws(()=>attach({start:1},{version:1,start:1}),/Incompatible/);
});
test('fail closed for changed support, signal periods or gate totals',{skip},()=>{
  for(const modify of [s=>s.rows.pop(),s=>s.rows[0].reason=null,s=>s.rows[4].release++,
    s=>s.rows.find(r=>r.full).full=false,s=>s.rows.find(r=>r.full).modeled.share[1]=2,
    s=>s.rows.find(r=>r.full).observed.mass[0]++,
    s=>s.rows.find(r=>r.full).observed.mean.reverse()]){
    const [p,s]=load();
    modify(s);
    assert.throws(()=>attach(p,s),/Incompatible/);
    assert.equal(p.release,undefined);
  }
});
test('coinciding bounds stay visible and partial intervals stay out of the primary view',{skip},()=>{
  const [p,s]=load();
  attach(p,s);
  for(let bin=0;bin<=12;bin++){
    const rows=s.rows.filter(r=>bin?r.bin===bin:r.full),pairs=rows.filter(r=>!r.reason);
    const html=render(p,bin,true);
    assert.ok(html.includes('id="plazaRelease" open'));
    assert.equal((html.match(/class="releaseTrack"/g)||[]).length,pairs.length);
    for(const row of rows)if(row.reason)assert.ok(html.includes(row.reason));
    const n=pairs.filter(r=>r.modeled.share[0]>r.observed.share[1]+1e-8).length;
    if(pairs.length)assert.ok(html.includes(n+' of '+pairs.length+' window'));
  }
});
test('one row per phase run, including blank fields for unsupported green periods',{skip},()=>{
  const [p,s]=load();
  attach(p,s);
  const [header,...data]=csv(p).trimEnd().split('\r\n').map(x=>x.split(','));
  assert.equal(data.length,s.rows.length);
  for(const [i,row] of data.entries()){
    const r=s.rows[i];
    assert.equal(row.length,header.length);
    assert.equal(Date.parse(row[0]),Math.trunc((p.start+r.release)*1000));
    assert.equal(row[4],r.reason||'');
    if(r.reason){
      assert.ok(row.slice(6).every(x=>x===''));
      continue;
    }
    assert.deepEqual(row.slice(9,21).map(Number),[r.observed,r.modeled].flatMap(v=>[...v.mass,...v.share,...v.mean]));
    assert.equal(row.at(-1),String(r.allSeparated));
  }
});
