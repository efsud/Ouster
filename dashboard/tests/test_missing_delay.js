'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const ui=require('../static/florida-missing-delay.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['westbound','plaza-clock','missing-delay'].every(k=>fs.existsSync(file(k)));
function setup(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const west=read('westbound');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:west.geometry},west.physics);
  const clock=require('../static/florida-plaza-clock.js').adapt(read('plaza-clock'),west);
  return {raw:read('missing-delay'),clock,mesh};
}
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' != '+y);
function synthetic(a,b,obs,scored=false){
  return {r:{phase:{delay:a},timed:{delay:b},ref:{delay:obs},reasons:{delay:scored?[]:['excluded']}}};
}
test('an identical reference for both predictions limits any change in absolute error',()=>{
  for(const a of [-2,0,5,70])for(const b of [-1,0,10,70]){
    const rows=[synthetic(a,b,200),synthetic(5,7,6,true),synthetic(5,8,4,true)];
    const s=ui.bounds(rows,'delay');
    near(s.paired,1.5);assert.equal(s.n,2);assert.equal(s.total,3);
    const evaluate=v=>(Math.abs(b-v)-Math.abs(a-v)+3)/3;
    near(evaluate(b),s.low);near(evaluate(a),s.high);
    for(const v of [-400,-1,0,3,5,15,10**5])assert.ok(evaluate(v)>=s.low-1e-9&&evaluate(v)<=s.high+1e-9);
    assert.equal(ui.bounds([rows[0]],'delay').paired,null);
    assert.deepEqual(ui.bounds([synthetic(a,b,-20),...rows.slice(1)],'delay'),s);
  }
  assert.equal(ui.bounds([{r:{boundary:true}}],'count'),null);
});
test('missing and stale packets never change either simulation',{skip},()=>{
  const {raw,clock,mesh}=setup(),saved=JSON.stringify(clock);
  const i=raw.rows.findIndex(r=>r.i===3&&r.direction==='westbound'&&r.bin===6);
  for(const edit of [
    r=>r.start++,r=>r.complete--,r=>r.exits++,r=>r.reasons=[],r=>r.mean++,r=>r.storage++,
    r=>r.pairEntries++,r=>r.entries++,r=>r.gap=1,r=>r.receiptSeconds=340,
    r=>r.continuous.before++,r=>r.continuous.cases.sampled.baseline++,r=>r.continuous.cases.pairs.outside--,
    r=>r.continuous.cases.all.tie++,r=>r.continuous.cases.all.closer='below',r=>r.yellow.cases.pairs.tie=2
  ]){
    const copy=structuredClone(raw);edit(copy.rows[i]);
    assert.throws(()=>ui.adapt(copy,clock,mesh),/Inconsistent/);
  }
  const e=mesh.cells.find(c=>c.approach==='3E'&&c.inside);e.storage++;
  assert.throws(()=>ui.adapt(raw,clock,mesh),/Inconsistent/);
  assert.equal(JSON.stringify(clock),saved);
});
test('Essex conditional mean and error limits respect both physical simulations',{skip},()=>{
  const {raw,clock,mesh}=setup(),saved=JSON.stringify(clock);
  const studies=ui.adapt(raw,clock,mesh),control=studies.get(clock.trials[0]),t=studies.get(clock.trials[1]);
  const html=ui.render(t,3,'westbound',6,true);
  assert.match(html,/86 of 184/);assert.match(html,/above 38\.73/);
  assert.match(html,/56\.51/);assert.match(html,/50\.99/);assert.match(html,/40\.2 downstream/);
  assert.match(html,/68 of 162/);
  assert.equal((html.match(/data-missing-site=/g)||[]).length,16);
  assert.match(ui.render(t,1,'westbound',7),/below 0\.78/);
  assert.match(ui.render(t,6,'eastbound',6),/below 29\.82/);
  assert.match(ui.render(t,4,'westbound',4),/original delay comparison is scored/);
  assert.match(ui.render(control,3,'westbound',6),/no threshold/);
  const scopes=ui.scopes(t),s=scopes[0].parts;
  assert.deepEqual(s.map(v=>v.n),[109,52,57]);assert.deepEqual(s.map(v=>v.total),[168,84,84]);
  assert.ok(s.every(p=>p.high<0));
  assert.ok(scopes[1].parts[2].low>0);
  assert.ok(scopes.slice(3,5).every(x=>x.parts[0].low<0&&x.parts[0].high>0&&x.parts[0].total===72));
  assert.ok(ui.scopes(control).every(x=>x.parts.every(p=>Math.abs(p.low)<1e-8&&Math.abs(p.high)<1e-8)));
  assert.equal(ui.csv(studies).trim().split('\r\n').length,337);
  assert.equal(ui.ranges(studies).trim().split('\r\n').length,187);
  assert.equal(JSON.stringify(clock),saved);
});
