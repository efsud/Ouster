'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const {attachGroups,groupTable,groupCsv}=require('../static/florida-approach-review.js');
const web=path.join(__dirname,'../static');
const file=path.join(web,'florida-simulation-hattaway-cohorts.local.json');
const archive=path.join(web,'florida-simulation-local-approaches.local.json');
const skip=![file,archive].every(f=>fs.existsSync(f));

test('the optional extension leaves the old view usable',()=>{
  assert.equal(groupTable({h:{}},0,30),'');
  assert.throws(()=>attachGroups({periods:{nov:{start:1}}},{nov:{version:1,start:2}}),/archive/);
});
test('stale sources never partially alter the comparison',{skip},()=>{
  const report=JSON.parse(fs.readFileSync(archive)),data=JSON.parse(fs.readFileSync(file));
  data.dec.gates[30].bins[1].long.n++;
  assert.throws(()=>attachGroups(report,data),/sample/);
  assert.ok(!report.periods.nov.h.groups);
});
test('all five-minute sections, segment lengths and the separate local export',{skip},()=>{
  const report=JSON.parse(fs.readFileSync(archive)),data=JSON.parse(fs.readFileSync(file));
  const original=report.csv;
  attachGroups(report,data);
  for(const [day,p] of Object.entries(report.periods)){
    assert.match(groupTable(p,0,70),/Choose 30/);
    for(const g of [30,50]){
      const report=p.h.groups.gates[g];
      const diff=day==='nov'?(g===30?'0.49':'1.75'):(g===30?'0.51':'1.27');
      assert.ok(groupTable(p,0,g).includes(diff+' s/vehicle more'));
      for(const bin of report.bins){
        const html=groupTable(p,bin.bin,g);
        assert.ok(html.includes('final '+(g-10)+' m'));
        assert.ok(html.includes('<td>'+bin.added.mean.toFixed(2)+'</td>'));
        assert.ok(html.includes('<td>'+bin.long.mean.toFixed(2)+'</td>'));
      }
    }
  }
  assert.equal(report.csv,original);
  const csv=groupCsv(report);
  assert.equal(csv.trim().split('\r\n').length,97);
  assert.match(csv,/2026-11-24, 13:16:39/);
  assert.match(csv,/2026-12-10, 14:39:20/);
});
