'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const api=require('../static/florida-turn-terms.js');
const make=(trips,delaySeconds)=>({trips,delaySeconds});
const bin=(n,a)=>({...make(n,a),moves:[make(n,a),make(0,0),make(0,0)]});
test('symmetric split handles changes of sign and empty turns',()=>{
  for(const o of [0,1,2,3,4]){
    const a=bin(2,2),b=bin(3,9),f=api.split(a,b,o),r=api.split(b,a,o);
    assert.equal(f.change,Math.abs(3-o)-Math.abs(1-o));
    f.terms.flat().forEach((v,i)=>assert.ok(Math.abs(v+r.terms.flat()[i])<1e-9));
    assert.ok(f.terms.slice(1).flat().every(v=>v===0));
  }
  assert.throws(()=>api.split(bin(0,0),bin(1,2),1));
  assert.throws(()=>api.split(bin(1,1),bin(1,2),null));
  assert.throws(()=>api.rows({study:'shared'}));
});
const path=__dirname+'/../static/florida-simulation-';
test('preserve masks and distinguish propagated effects on the November map',{skip:!fs.existsSync(path+'right-turn.local.json')},()=>{
  const read=k=>JSON.parse(fs.readFileSync(path+k+'.local.json'));
  const p=require('../static/florida-right-turn.js').adapt(read('right-turn'),read('westbound'));
  const rows=api.rows(p),x=rows.filter(r=>r.terms);
  assert.equal(x.length,109);assert.equal(x.filter(r=>r.local).length,32);
  assert.ok(x.some(r=>!r.local&&Math.abs(r.change)>.001));
  assert.ok(rows.filter(r=>r.arm==='1E').every(r=>r.change===null));
  assert.match(api.render(p,4,'westbound',7),/0.000676/);
  const csv=api.csv(p).trim().split('\r\n');
  assert.equal(csv.length,169);
  assert.equal(csv.filter(r=>r.endsWith(',,,,,,,')).length,59);
  for(const [i,v] of [.005564395,-.001747435,-.003140953].entries()){
    const q=x.reduce((s,r)=>s+r.terms[i][0]+r.terms[i][1],0)/109;
    assert.ok(Math.abs(q-v)<1e-9);
  }
});
