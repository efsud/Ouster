'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {errors,reach,compatible,partition}=require('../static/florida-gate-checks.js');
const {summarize,modes}=require('../static/florida-gate-metrics.js');

test('one strip per traversal, entries counted by arrival and visibility by exit',()=>{
 const legacy={rows:[{count:50,stop:5,n:1},{count:8,stop:3,n:2}]};
 const road={rows:[{count:12,stop:6,n:3},{count:17,stop:14,n:4}]};
 const a={legacy,road,flags:{entry:false,stop:true}};
 assert.deepEqual(reach(a),{mapped:true,entries:29,exits:20,complete:7,pct:'35.0%',pass:false,split:true});
 assert.equal(reach(a,0).pass,true);
 a.flags.stop=false;
 assert.equal(reach(a).entries,58);
 assert.equal(reach(a).pct,'37.5%');
 legacy.rows[1]={count:0,stop:0,n:0};
 assert.equal(reach(a,1).pass,null);
 assert.equal(reach(a,1).pct,'—');
});

test('paired signed error does not hide absolute error or give credit for supplied counts',()=>{
 const entry=(i,x,y)=>({i,known:300,revised:{count:20,n:20,stop:20,covered:300,countGate:{n:20,stop:20}},
  baseline:{count:20+x},boston:{count:20+y}});
 const rows=[entry(0,10,-5),entry(0,-10,5),entry(1,1,1),{...entry(2,50,50),boundary:true},entry(3,200,0)];
 rows[4].boston.count=null;
 assert.deepEqual(errors(rows,'count','demand'),{count:3,sites:2,before:7,after:11/3,biasBefore:1/3,biasAfter:1/3});
 assert.deepEqual(errors(rows,'count','demand',true),{count:3,sites:2,before:5.5,after:3,biasBefore:.5,biasAfter:.5});
 assert.equal(errors(rows.slice(3),'count','demand',true).after,null);
});

const data=name=>path.resolve(__dirname,'../static/florida-simulation-gate-'+name+'.local.json');
const available=['audit','checks'].every(k=>fs.existsSync(data(k)));
test('local aggregate supplement matches the exact dashboard and every archived approach', {skip:!available},async()=>{
 const g=JSON.parse(fs.readFileSync(data('audit'))),extra=JSON.parse(fs.readFileSync(data('checks')));
 assert.ok(await compatible(extra,g));
 assert.equal(await compatible(extra,{...g,csv:g.csv+'different'}),false);
 for(const p of Object.values(g.periods)){
  for(const k of Object.keys(modes))for(const metric of ['count','delay']){
   const original=summarize(p.rows,metric,k),v=errors(p.rows,metric,k);
   assert.equal(original.n,v.count);
   for(const field of ['before','after'])assert.ok(Math.abs(v[field]-original[field])<1e-8);
  }
  for(const [i,site] of p.sites.entries())for(const dir of ['eastbound','westbound']){
   const a=site.directions[dir];
   for(const r of p.rows.filter(r=>r.direction===dir&&r.i===i)){
    const sample=reach(a,r.bin-1);
    assert.equal(sample.complete,r.revised.n);
    assert.equal(sample.exits,r.revised.stop);
    if(!sample.split)assert.equal(sample.entries,r.revised.count);
   }
  }
 }
 assert.equal(extra.trace.reduce((s,v)=>s+v.unknown,0),620);
 assert.equal(extra.approaches['6-westbound'].gates[70].peaks.am.clean_clipped,1617);
 assert.equal(extra.approaches['1-westbound'].missing.no_upstream,1366);
 assert.equal(extra.approaches['6-eastbound'].missing.no_upstream,1178);
});

test('case notes do not leak across gates and never connect local IDs',()=>{
 const {localCase}=require('../static/florida-gate-checks.js');
 const note={gate:70,repeats:[3,3]};
 assert.equal(localCase(note,10),'');
 assert.equal(localCase(undefined,70),'');
 assert.match(localCase(note,70),/Vehicle identity remains uncertain/);
});

test('raw crossing subsets do not count one key twice',()=>{
 const sample={no_upstream:509,beyond:5,pair:307,continuous:219,shared:171};
 const values=partition(sample).map(item=>item[1]);
 assert.deepEqual(values,[509,5,88,219]);
 assert.equal(values.reduce((a,b)=>a+b),821);
});
test('November reach diagnostics match the intact-traversal denominator in every bin',{skip:!available},()=>{
 const g=JSON.parse(fs.readFileSync(data('audit'))),extra=JSON.parse(fs.readFileSync(data('checks')));
 for(const [i,s] of g.periods.nov.sites.entries())for(const d of ['eastbound','westbound']){
   const m=extra.approaches[i+'-'+d].missing;
   if(!m?.bins)continue;
   assert.equal(m.bins.length,12);
   for(const [j,r] of m.bins.entries()){
     const item=reach(s.directions[d],j);
     assert.equal(item.exits-item.complete,r.incomplete);
     if(r.pair!==undefined)assert.equal(partition(r).reduce((sum,v)=>sum+v[1],0),r.incomplete);
   }
   for(const [name,total] of Object.entries(m))if(Number.isInteger(total))
     assert.equal(m.bins.reduce((s,r)=>s+r[name],0),total);
 }
});

test('bounds show the complement of the absent IDs and handle singletons',()=>{
 const {overlapText}=require('../static/florida-gate-checks.js');
 assert.match(overlapText({continuous:219,unlisted:[77,126]}),/93–142 local IDs.*77–126/);
 assert.match(overlapText({continuous:22,unlisted:[6,6]}),/16 local IDs.*is 6\./);
 assert.match(overlapText({continuous:1,unlisted:[0,0]}),/1 local ID\./);
 assert.match(overlapText({continuous:0,unlisted:[0,0]}),/no continuous/);
});
