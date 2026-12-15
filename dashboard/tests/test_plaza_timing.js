'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {attach,render,csv}=require('../static/florida-plaza-timing.js');
const inputs=['local-approaches','plaza-timing'].map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=inputs.some(file=>!fs.existsSync(file));
const load=()=>[JSON.parse(fs.readFileSync(inputs[0])).periods.nov,JSON.parse(fs.readFileSync(inputs[1]))];

test('missing or unrelated overlays leave the main map untouched',()=>{
  const p={start:1};
  assert.equal(render(p,0),'');
  assert.throws(()=>attach(p,{version:1,start:2}),/Incompatible/);
  assert.ok(!p.timing);
});
test('changed support, model entries or phase windows fail closed',{skip},()=>{
  for(const change of [s=>s.samples[75].observed++,s=>s.samples[555].t++,s=>s.samples[9].entry++,
    s=>s.samples[1].phase='GGGGG',s=>s.runs[1].first+=5,s=>s.runs[0].both=!s.runs[0].both,
    s=>s.runs[4].modelLead+=10,s=>s.runs[4].observedLead+=10]){
    const [p,s]=load();
    change(s);
    assert.throws(()=>attach(p,s),/Incompatible/);
    assert.ok(!p.timing);
  }
});
test('all five-minute panels and recorded time labels agree with the aggregate download',{skip},()=>{
  const [p,s]=load();
  attach(p,s);
  assert.equal(render(p,0).match(/data-cycle=/g).length,s.runs.filter(r=>r.full).length);
  const data=csv(p).trim().split('\r\n').slice(1);
  assert.equal(data.length,720);
  for(let j=1;j<=12;j++){
    const html=render(p,j);
    assert.equal(html.match(/fill="transparent"/g).length,120);
    assert.ok(html.includes(data[(j-1)*60].split(',')[1].slice(-8)));
  }
  for(const [i,line] of data.entries()){
    const [utc,local,bin,signal,...values]=line.split(',');
    assert.equal(bin,String(Math.floor(i/60)+1));
    assert.equal(Date.parse(utc),Math.trunc((s.start+i*5)*1000));
    assert.equal(Date.parse(local.replace(' ','T')+'-05:00'),Math.floor(s.start+i*5)*1000);
    const r=s.samples[i];
    assert.equal(signal,r.phase);
    assert.deepEqual(values.map(Number),[r.observed,r.entry,r.completed,r.trips]);
  }
});
