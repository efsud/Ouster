'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {attachGroups,attachMix,groupTable,waitParts}=require('../static/florida-approach-review.js');
const root=path.join(__dirname,'../static');
const files=['local-approaches','hattaway-cohorts','hattaway-mix'].map(f=>path.join(root,'florida-simulation-'+f+'.local.json'));
const skip=files.some(f=>!fs.existsSync(f));
const privateFiles=['nov','dec'].every(d=>fs.existsSync(path.join(__dirname,'../../data/mgctm/ctm-followup-20261214',d+'-hattaway-mix.json')));
const load=()=>files.map(f=>JSON.parse(fs.readFileSync(f)));

test('insufficient through support leaves the total intact',()=>{
  const group={n:20,through:14,seconds:4,excess:1,slow:1,over10:1,throughSeconds:null};
  const h={mix:{30:[{long:group,added:{...group,seconds:2,excess:3}}]}};
  assert.equal(waitParts(h,1,30).through,null);
  assert.ok(Math.abs(waitParts(h,1,30).capped+.2)<1e-10);
  assert.equal(waitParts(h,0,70),null);
});
test('outdated supplemental data leave the original group display alone',{skip},()=>{
  const [study,cohorts,extra]=load();
  attachGroups(study,cohorts);
  extra.periods.dec.gates[50][11].added.through++;
  assert.throws(()=>attachMix(study,extra),/changed/);
  assert.equal(study.periods.nov.h.mix,undefined);
  assert.ok(!groupTable(study.periods.nov,0,30).includes('waitParts'));
});
test('both distances use the same five-minute mix with and without provisional movement filters',{skip:skip||!privateFiles},()=>{
  const [study,cohorts,extra]=load();
  attachGroups(study,cohorts);attachMix(study,extra);
  for(const [day,p] of Object.entries(study.periods)){
    const source=JSON.parse(fs.readFileSync(path.join(__dirname,'../../data/mgctm/ctm-followup-20261214',day+'-hattaway-mix.json')));
    for(const g of [30,50]){
      const x=waitParts(p.h,0,g),v=source.gates[g].results;
      for(const key of ['capped','excess'])assert.ok(Math.abs(x[key]-v.all.delta[key])<1e-8);
      assert.ok(Math.abs(x.through-v.sameWeights.delta.seconds)<1e-8);
      for(let j=1;j<=12;j++){
        const y=waitParts(p.h,j,g),a=p.h.groups.gates[g].bins[j-1];
        assert.ok(Math.abs(y.excess+y.capped-(a.added.mean-a.long.mean))<1e-8);
        assert.match(groupTable(p,j,g),/waitParts/);
      }
    }
  }
});
