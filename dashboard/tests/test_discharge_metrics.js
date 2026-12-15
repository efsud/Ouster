'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {pairRows,score,choose,validate,disposition}=require('../../scripts/sr436_discharge_metrics.cjs');
const {tolerance}=require('../static/florida-westbound-metrics.js');

function fixture(){
  const rows=[],bins={};
  for(let i=0;i<7;i++)for(const d of ['E','W']){
    const arm=i+d;
    bins[arm]=[];
    for(let bin=1;bin<=12;bin++){
      const before={count:20,delay:6,known:300};
      const boundary=arm==='6E'||arm==='0W';
      rows.push({i,bin,direction:d==='E'?'westbound':'eastbound',boundary,known:300,
        ref:{count:19,delay:5,covered:300,n:18,stop:20,countGate:{n:18,stop:20}},
        reasons:{count:boundary?['demand input']:[],delay:[]},timed:before});
      bins[arm].push({...before,delay:arm==='4E'?5:6});
    }
  }
  return {rows,bins};
}
const pairs=({rows,bins},lo=1,hi=12)=>pairRows(rows,{bins},lo,hi);
const trial=(periods,f=fixture())=>({periods,endBin:6,scores:score(pairs(f,1,6))});

test('score both directions separately, all eligible delays and the four-way decision',()=>{
  const rows=pairs(fixture());
  const s=score(rows);
  assert.ok(s.pass);
  assert.deepEqual([s.west.n,s.east.n,s.delay.n,s.plaza.n],[72,72,168,12]);
  assert.equal(s.plaza.before,1);assert.equal(s.plaza.after,0);
  assert.equal(s.delay.change,-1/14);
  assert.equal(s.east.signedAfter,1);
  assert.ok(!s.west.mask.includes('6E/1')&&s.delay.mask.includes('6E/1'));
  rows.find(r=>r.i===2&&r.direction==='eastbound').timed.count=21;
  rows.find(r=>r.i===2&&r.direction==='westbound').timed.count=19;
  assert.deepEqual(score(rows).fails,['east error rose']);
});

test('guard against hiding a missing metric or changing original masks',()=>{
  const f=fixture();
  f.bins['1W'][0].delay=null;
  f.rows.find(r=>r.i===2&&r.direction==='eastbound'&&r.bin===4).timed.delay=null;
  const s=score(pairs(f));
  assert.ok(!s.pass);
  assert.deepEqual(s.delay.lostIds,['1W/1']);
  assert.deepEqual(s.delay.gainedIds,['2W/4']);
  f.rows[0].reasons.delay.push('weak two-gate visibility');
  assert.throws(()=>pairs(f),/exclusions/);
  const g=fixture();
  g.rows.push(g.rows[0]);assert.throws(()=>pairs(g),/Duplicate/);
  g.rows.shift();g.rows.shift();assert.throws(()=>pairs(g),/Incomplete/);
});
test('strict Plaza improvement and small roundoff tolerance',()=>{
  const f=fixture();
  for(const row of f.bins['4E'])row.delay=6-.5*tolerance;
  assert.deepEqual(score(pairs(f)).fails,['Plaza delay did not fall']);
  for(const row of f.bins['4E'])row.delay=6-2*tolerance;
  assert.ok(score(pairs(f)).pass);
});
test('eligible corridor delay outranks local gain, then local gain and duration break ties',()=>{
  const a=fixture(),b=fixture();
  b.bins['4E'][0].delay=5.75;b.bins['1W'][0].delay=5;
  assert.deepEqual(choose([trial(1,a),trial(2,b)]),{selected:2,display:2});
  b.bins['1W'][0].delay=5.25;
  assert.equal(choose([trial(2,a),trial(1,b)]).selected,2);
  assert.equal(choose([trial(2,a),trial(1,a)]).selected,1);
  const invalid=trial(1);
  invalid.scores.east.mask[0]='4W/7';
  assert.throws(()=>choose([invalid,trial(2)]));
});
test('no fallback selection when both early trials fail or when the chosen setting fails later',()=>{
  const a=fixture(),b=fixture();
  a.bins['1E'][0].count=21;b.bins['3W'][0].count=21;
  assert.deepEqual(choose([trial(1,a),trial(2,b)]),{selected:null,display:1});
  const early=[trial(1),trial(2)],choice=choose(early);
  const changed=fixture();changed.bins['2W'][7].delay=20;
  const results=[validate(early[0],pairs(changed)),validate(early[1],pairs(fixture()))];
  assert.equal(choice.selected,1);
  assert.ok(!results[0].later.pass&&results[1].later.pass);
  assert.equal(disposition(choice,results).eligible,null);
  assert.equal(disposition({selected:null},results).eligible,null);
  assert.equal(results[0].omissions.length,10);
  assert.deepEqual(results[0].omissions.map(r=>r.scores.delay.n),Array(10).fill(126));
  assert.throws(()=>validate(early[0],pairs(a)),/First-half/);
});
