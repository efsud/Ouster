/* Aggregate-only joint sensitivity test on saved paired rows. */
'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {analyze,pooled}=require('../dashboard/static/florida-phase-blocks.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const hash=b=>createHash('sha256').update(b).digest('hex');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8);

function audit(){
  checkLock();
  const bytes=fs.readFileSync(path.join(root,'dashboard/static/florida-simulation-phase-study.local.json'));
  const report=JSON.parse(bytes),days={};
  for(const key of ['nov','dec8']){
    const data=fs.readFileSync(path.join(folder,key+'-retained.json'));
    const d=JSON.parse(data);
    assert.equal(d.day,key);
    assert.equal(d.rows.length,168);
    assert.equal(new Set(d.rows.map(r=>[r.i,r.direction,r.bin].join('/'))).size,168);
    assert.deepEqual(report.periods[key].rows,d.rows);
    assert.deepEqual(report.periods[key].summary,d.summary);
    for(const row of d.rows){
      assert.ok(Number.isInteger(row.bin)&&row.bin>0&&row.bin<=12);
      near(row.start,d.start+(row.bin-1)*300);
      for(const side of ['before','after'])for(const metric of ['count','delay']){
        const e=row.errors[metric];
        if(e[side+'Reasons'].length)assert.equal(e[side],null);
        else{
          assert.ok(Number.isFinite(row[side][metric])&&Number.isFinite(row.observed[metric]));
          if(metric==='count')assert.ok(!row.boundary);
          near(e[side],row[side][metric]-row.observed[metric]);
        }
      }
    }
    const checks=analyze(d.rows);
    for(const {blocks} of checks)for(const [k,archived] of [['delay','delay'],['eb','east'],['wb','west']]){
      const out=pooled(blocks,k,blocks.map(()=>1)),ref=d.summary[archived];
      assert.equal(out.n,ref.n);assert.equal(out.lost,ref.loss);near(out.change,ref.change);
      assert.equal(blocks.reduce((n,b)=>n+b[k].gain,0),ref.gain);
    }
    days[key]={sourceHash:hash(data),checks};
  }
  return {version:1,mapHash:hash(bytes),days};
}
if(require.main===module)console.log(JSON.stringify(audit()));
module.exports={audit};
