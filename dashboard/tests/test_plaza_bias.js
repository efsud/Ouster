'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {fit,compare,inspect,render,csv}=require('../static/florida-plaza-bias.js');
const files=['local-approaches','westbound'].map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=files.some(f=>!fs.existsSync(f));
const read=()=>files.map(f=>JSON.parse(fs.readFileSync(f)));
function row(bin,obs,known=300){
  return {i:4,direction:'westbound',start:bin*300,bin,known,ref:{count:12,delay:obs},
    phase:{count:10,delay:4},timed:{count:10,delay:4},reasons:{delay:[],count:[]}};
}

test('eligible incomplete reports enter the fit, but adjustment requires a full report',()=>{
  const rows=[row(1,1,265),row(2,8),row(3,30),row(4,10,288),row(5,2),row(6,5)];
  rows[2].reasons.delay=['weak two-gate visibility'];
  assert.deepEqual(fit(rows.slice(0,3)),{training:[1,2],shift:.5});
  const s=compare(rows,'forward',4,6);
  assert.equal(s.shift,.5);
  assert.deepEqual(s.detail.map(r=>r.status),['Incomplete signal','Higher error','Lower error']);
  assert.deepEqual(s.scores.west,{n:3,before:2,after:2});
  assert.equal(s.scores.plaza.before,s.scores.plaza.after);
  assert.throws(()=>fit([rows[2]]),/Inconsistent/);
});

test('later measurements cannot alter an earlier coefficient or another prediction',()=>{
  const rows=[row(1,0),row(2,0),row(3,2),row(4,5),row(5,8),row(6,3)];
  const s=compare(rows,'half',4,6);
  assert.equal(s.shift,-4);
  rows[4].ref.delay=1000;
  const changed=compare(rows,'half',4,6);
  assert.equal(changed.shift,s.shift);
  assert.deepEqual(changed.detail.map(x=>x.estimate),[0,0,0]);
  assert.notEqual(changed.scores.plaza.after,s.scores.plaza.after);
  assert.equal(compare(rows,'omission',4,6).shift,s.shift);
});

test('published and chronological comparisons have distinct masks and preserve the input files',{skip},()=>{
  const [local,base]=read(),before=JSON.stringify([local,base]);
  const s=inspect(local,base);
  assert.equal(JSON.stringify([local,base]),before);
  assert.deepEqual(s.published.training,[3,4,5,6,7,8,9,11]);
  assert.deepEqual(s.fixed.training,[3,4,5,6]);
  assert.equal(s.fixed.scores.delay.n,57);
  assert.equal(s.fixed.scores.plaza.n,4);
  assert.equal(s.pooled.delay.n,84);
  assert.equal(s.pooled.plaza.n,7);
  assert.deepEqual(s.forward.map(r=>r.training.length),[1,4,7]);
  for(const q of [s.fixed,...s.forward]){
    assert.ok(q.training.every(j=>j<q.first));
    assert.ok(q.scores.plaza.after<q.scores.plaza.before);
    assert.equal(q.scores.east.after,q.scores.east.before);
    assert.equal(q.scores.west.after,q.scores.west.before);
  }
  assert.equal(s.omissions.length,10);
  assert.ok(s.omissions.every(q=>q.training.every(j=>j<q.first||j>q.last)));
  assert.equal(csv(s).trim().split('\r\n').length,58);
  const html=render(s,8);
  assert.equal(html.match(/data-bias-bin=/g).length,12);
  assert.equal(html.match(/aria-pressed="true"/g).length,1);
  assert.match(html,/2\.844 to 1\.448/);
  assert.match(html,/13:51:39/);
  assert.doesNotMatch(html,/undefined|NaN/);
});

test('refuse a shifted clock, changed phase coverage, eligibility, forecast or coefficients',{skip},()=>{
  const [l,b]=read();
  for(const fn of [x=>x.periods.nov.start++,x=>x.periods.nov.rows[0].known--,
    x=>x.periods.nov.rows[0].timed.count++,x=>x.periods.nov.rows[2].reasons.delay.push('changed'),
    x=>x.periods.nov.rows[80].ref.delay++,x=>x.fit.shift++,x=>x.fit.folds[0].shift++,
    x=>x.periods.nov.scores.plaza.n--,x=>x.periods.nov.scores.delay.lost++]){
    const copy=structuredClone(l);
    fn(copy);
    assert.throws(()=>inspect(copy,b),/Inconsistent/);
  }
});
