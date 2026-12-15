'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const ui=require('../static/florida-hattaway-bounds.js');
const study=require('../static/florida-approach-review.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['local-approaches','westbound','hattaway-cohorts','hattaway-bounds'].every(k=>fs.existsSync(file(k)));
function load(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const local=study.adapt(read('local-approaches'),read('westbound'));
  study.attachGroups(local,read('hattaway-cohorts'));
  return [read('hattaway-bounds'),local];
}
test('unsupported time diagnostic is rejected',()=>{
  assert.throws(()=>ui.adapt({version:2},{}),/Inconsistent/);
});
test('an invalid Hattaway record cannot partially change either hour',{skip},()=>{
  const [data,local]=load(),before=JSON.stringify(local);
  for(const change of [
    x=>x.start++,x=>x.speed++,x=>x.scored=true,x=>x.rows.pop(),x=>x.rows.reverse(),
    x=>x.rows[3].model++,x=>x.rows[3].complete++,x=>x.rows[1].prefix40.seen++,
    x=>x.rows[3].reasons=[],x=>x.rows[1].last20.n++,x=>x.rows[4].downstream.below=false,
    x=>x.rows[6].downstream.referenceFloor++,x=>x.rows[5].movementFloor=-100,
    x=>x.rows[1].last40.budget++,x=>x.rows[0].prefix20.required++
  ]){
    const copy=structuredClone(data);change(copy.periods.dec);
    assert.throws(()=>ui.adapt(copy,local),/Inconsistent/);
  }
  assert.equal(JSON.stringify(local),before);
});
test('three conditional samples are separate from the original 60 m score',{skip},()=>{
  const [data,local]=load(),before=JSON.stringify(local),result=ui.adapt(data,local);
  for(const [day,expected] of [['nov',[4,2,0]],['dec',[6,3,3]]]){
    const study=result.get(local.periods[day]);
    for(let j=0;j<=12;j++){
      const html=ui.render(study,j,j===7);
      assert.equal((html.match(/data-bound-bin=/g)||[]).length,13);
      assert.equal((html.match(/aria-pressed="true"/g)||[]).length,+!!j);
      assert.deepEqual([...html.matchAll(/<strong>(\d+) of 12/g)].map(m=>+m[1]),expected);
      assert.match(html,/60 m comparison stays unscored/);
      assert.equal(html.includes('<details open>'),j===7);
      if(j)assert.ok(html.includes('<tr class="current"><td><button data-bound-bin="'+j+'"'));
    }
  }
  const dec=result.get(local.periods.dec);
  assert.match(ui.render(dec,3),/14:49:20 · All 170/);
  assert.match(ui.render(dec,3),/314\.93 fewer vehicle-seconds/);
  assert.match(ui.render(dec,3),/Negative travel time is impossible/);
  assert.match(ui.render(dec,9),/3\.426 s\/vehicle.+3\.444.+Pooling all movement labels.+3\.289/);
  assert.match(ui.render(dec,0),/739 of 2260/);
  assert.equal(ui.csv(result).trim().split('\r\n').length,73);
  assert.equal(JSON.stringify(local),before);
});
