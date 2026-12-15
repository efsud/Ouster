'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const {build}=require('../static/florida-ctm-gate-csv.js');

const geometry=[{name:'Example, "Main"'}];
const header='"recording","start_utc","start_ny","site","direction","entry_m","downstream_m","metric","observed","error_ctm","trips","downstream"';
const lines=(gate,k)=>'"nov","1970-01-01T00:00:00.000Z","1969-12-31, 19:00:00","Example, ""Main""","westbound","'+gate+'","10","'+k+'","0",,"7","21"';
function example(){
  const row={i:0,start:0,direction:'westbound',ref:{n:7,stop:21,countGate:{n:11,stop:20}}};
  const short={...row,ref:{...row.ref,countGate:{n:7,stop:21}}};
  const h={shorter:{50:{rows:[short]},30:{rows:[short]}}};
  const rows=[50,70,30].flatMap(m=>[lines(m,'count'),lines(m,'delay')]);
  return {version:1,periods:{nov:{rows:[row],h}},csv:[header,...rows,''].join('\r\n')};
}
test('entry coverage changes only on the matching gate, preserving zeros, empty errors and quoted commas',()=>{
  const report=example(),orig=structuredClone(report);
  assert.equal(build(report,geometry,true),report.csv.replace(lines(70,'count'),lines(70,'count').replace('"7","21"','"11","20"')));
  assert.deepEqual(report,orig);
});
test('rejects absent gates, impossible visibility, changed timestamps, duplicate or missing metric rows',()=>{
  for(const change of [
    d=>delete d.periods.nov.rows[0].ref.countGate,
    d=>d.periods.nov.rows[0].ref.countGate.stop=3,
    d=>d.csv=d.csv.replace('00:00:00','00:05:00'),
    d=>d.csv=d.csv.replace('"delay"','"count"'),
    d=>d.csv=d.csv.replace('"7","21"','"8","21"'),
    d=>d.csv=d.csv.replace(lines(70,'count')+'\r\n','')
  ]){
    const d=example();change(d);
    assert.throws(()=>build(d,geometry,true),/verify the gate coverage/);
  }
});

const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
for(const local of [true,false]){
  const name=local?'local-approaches':'westbound';
  test(name+' download preserves every archived field except metric-specific coverage',
    {skip:![file('westbound'),file(name)].every(f=>fs.existsSync(f))},()=>{
    const sites=JSON.parse(fs.readFileSync(file('westbound'))).geometry;
    const report=JSON.parse(fs.readFileSync(file(name)));
    const raw=report.csv.trimEnd().split('\r\n'),out=build(report,sites,local).trimEnd().split('\r\n');
    assert.equal(out.length,local?769:2689);
    assert.equal(out[0],raw[0]);
    let updated=0;
    for(let i=1;i<out.length;i++){
      if(raw[i]===out[i])continue;
      const a=raw[i].split(','),b=out[i].split(',');
      assert.ok(raw[i].includes(',"westbound",')&&raw[i].includes(',"count",'));
      assert.match(raw[i],/,"(Cranes Roost|Essex Ave)",/);
      const j=a.length-(local?4:2);
      assert.deepEqual([...a.slice(0,j),...a.slice(j+2)],[...b.slice(0,j),...b.slice(j+2)]);
      updated++;
    }
    const variants=local?1:4;
    const differing=Object.values(report.periods).flatMap(p=>p.rows).filter(({ref:r})=>
      r.n!==r.countGate.n||r.stop!==r.countGate.stop);
    assert.equal(updated,variants*differing.length);
    assert.equal(report.csv,raw.join('\r\n')+'\r\n');
  });
}
