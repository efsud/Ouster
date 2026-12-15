'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),test=require('node:test');
const {configure,speed}=require('../../scripts/sr436_local_solver.cjs');
const {fitBias,calibrate,score,median,shortRows,candidates,csv}=require('../../scripts/sr436_local_study.cjs');
const {adapt,reach}=require('../static/florida-approach-review.js');
function sample(bin,diff,i=4,direction='westbound',known=300){
  return {i,bin,direction,known,ref:{count:40,delay:10+diff},timed:{delay:10,count:38},reasons:{count:[],delay:[]}};
}
test('the location correction is a training median and holds out entire quarters',()=>{
  const rows=Array.from({length:12},(_,i)=>sample(i+1,i+1));
  rows[0].reasons.delay=['weak two-gate visibility'];
  rows.push(sample(1,100,4,'eastbound'),sample(1,100,1));
  const fit=fitBias(rows);
  assert.equal(fit.shift,7);assert.equal(fit.n,11);
  assert.equal(fit.folds[0].n,2);assert.equal(fit.folds[0].shift,8);
  assert.equal(fit.folds[3].shift,5.5);
  assert.equal(median([-1,4,0,8]),2);
});
test('the calibrated layer leaves all counts, signal gaps and other approaches unchanged',()=>{
  const rows=[sample(1,3),sample(2,5,4,'westbound',299),sample(3,4,4,'eastbound'),sample(4,1,1),sample(5,3)];
  rows[4].timed.delay=null;
  const before=structuredClone(rows),out=calibrate(rows,2.5);
  assert.deepEqual(before,rows);
  assert.deepEqual(out.map(r=>r.timed.delay),[12.5,10,10,10,null]);
  assert.ok(out.every(r=>r.timed.count===r.phase.count));
  assert.ok(score(out).pass);
  out[0].timed.count-=.001;assert.equal(score(out).pass,false);
  out[0].timed.count+=.001;out[2].timed.count--;assert.equal(score(out).pass,false);
  out[2].timed.count++;out[1].timed.delay=null;assert.equal(score(out).pass,false);
});
test('corridor protection rejects a local gain that increases delay elsewhere',()=>{
  const rows=calibrate([sample(1,3),sample(2,1,1),sample(3,2,1,'eastbound')],2);
  rows[1].timed.delay=20;
  assert.ok(score(rows).plaza.change<0);
  assert.equal(score(rows).pass,false);
});
test('all physical trials stay local and obey one-second wave and speed limits',()=>{
  const trials=candidates({speed:{25:14.8,50:16.5}});
  assert.equal(trials.length,44);
  const other={approach:'4W',id:45,lanes:2};
  for(const t of trials){
    const cells=Array.from({length:10},(_,i)=>({approach:'4E',id:i,inside:i>=7,dx:20,start:-210+20*i,end:-190+20*i}));
    configure([...cells,other],t);
    assert.deepEqual(other,{approach:'4W',id:45,lanes:2});
    assert.ok(cells.every(c=>c.speed<=speed&&c.wave<=c.dx&&c.storage>0));
  }
});
test('a short gate uses its own reference and CTM, never the full-length delay',()=>{
  const x=sample(1,12,1);
  const set={p:{rows:[x]},before:{short:{30:[{count:29,delay:3}]}},
    evidence:{h:{gates:{30:[{count:30,n:18,stop:20,delay:2,covered:300}]}}}};
  const got=shortRows(set,30)[0];
  assert.equal(got.phase.delay,3);assert.equal(got.ref.delay,2);
  assert.equal(got.ref.count,30);assert.deepEqual(got.reasons.delay,[]);
  assert.equal(x.ref.delay,22);
});
const web=path.join(__dirname,'../static'),source=path.join(web,'florida-simulation-local-approaches.local.json');
test('local export and coverage match the gate archives and frozen counts',{skip:!fs.existsSync(source)},()=>{
  const report=JSON.parse(fs.readFileSync(source));
  const prior=JSON.parse(fs.readFileSync(path.join(web,'florida-simulation-westbound.local.json')));
  assert.equal(csv(report),report.csv);
  assert.equal(report.csv.trim().split('\r\n').length,769);
  for(const [day,p] of Object.entries(report.periods)){
    assert.ok(p.scores.pass);
    for(const metric of ['west','east','delay']){
      const s=p.scores[metric];
      assert.equal(s.n,prior.periods[day].scores.full[metric].n);assert.equal(s.lost,0);
      if(metric!=='delay')assert.equal(s.before,s.after);
    }
    assert.deepEqual(score(p.rows),p.scores);
    const old=reach(p.h,70),short=reach(p.h,30);
    assert.equal(old.stop,short.stop);
    assert.equal(old.stop-old.n,p.h.missing);
    assert.equal(short.bins,12);assert.equal(old.bins,0);
    for(const r of p.p.byBin)for(const k of ['phase','flat','timed']){
      const sum=Object.values(r[k].split).reduce((s,v)=>s+v.contribution,0);
      assert.ok(Math.abs(sum-r[k].delay)<1e-6);
    }
  }
  adapt(report,prior);
  report.periods.dec.rows[0].timed.count++;
  assert.throws(()=>adapt(report,prior),/changed/);
});
