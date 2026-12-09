'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {simulate} = require('../dashboard/static/florida-simulation-engine.js');

function errors(rows, metric) {
  const paired = rows.filter(r => [r.recorded[metric], r.before[metric], r.after[metric]].every(Number.isFinite));
  const mae = version => paired.length ? paired.reduce((s,r) => s + Math.abs(r[version][metric]-r.recorded[metric]), 0)/paired.length : null;
  return {bins:paired.length, before:mae('before'), after:mae('after')};
}

function run(input, changes) {
  const clocks = new Map(changes.map(e => [e.site, e.replay]));
  const sites = input.sites.map(s => clocks.has(s.id) ? {...s,replay:clocks.get(s.id)} : s);
  const result = simulate({...input,sites}, {}, 'replay', {fiveMinute:true,cellDensity:true});
  assert.ok(result.audit.massResidual < 1e-6);
  return result;
}

function compare(check, evidence) {
  const {replay, ...audit} = evidence;
  const input = check.timing, index = input.sites.findIndex(s => s.id === evidence.site);
  assert.ok(index >= 0);
  assert.equal(input.start, evidence.start);
  assert.equal(check.sourceHash, evidence.sourceHash);
  const original = run(input, []), revised = run(input, [evidence]);
  const target = check.rows.filter(r => r.id === evidence.site && r.direction === 'Westbound');
  assert.equal(target.length, 12);
  const approach = index+'E';
  const rows = target.map((r,i) => {
    const before = original.fiveMinute[approach][i], after = revised.fiveMinute[approach][i];
    for(const key of ['count','trips','delaySeconds','delay']){
      if (r.model[key] === null) assert.equal(before[key], null);
      else assert.ok(Math.abs(r.model[key]-before[key]) < 1e-7);
    }
    assert.equal(r.knownSeconds, audit.evidence[r.phase][i].strict);
    return {start:r.start, recorded:r.observed, before, after, countReasons:r.countReasons, delayReasons:r.delayReasons};
  });
  const scores = {};
  for(const metric of ['count','delay']){
    const reason = metric+'Reasons';
    const supported = rows.filter(r => r[reason].every(v=>v==='insufficient known through signal'));
    scores[metric] = {paired:errors(supported, metric), strict:errors(rows.filter(r=>!r[reason].length),metric)};
  }
  return {schema:1,...audit, rows, scores, density:revised.cellDensity, cells:revised.audit.cells,
    massResidual:{before:original.audit.massResidual, after:revised.audit.massResidual}};
}

// The two runs differ only in Boston's signal clock. Boston is the supplied WB boundary.
function compareBoston(check, recording, plaza, boston) {
  const input = check.timing;
  assert.equal(plaza.site, 'OBC-AG-SA-C257227');
  assert.equal(boston.site, 'OBC-AG-SA-C257206');
  const stations = new Map(input.sites.map((s,i)=>[s.id,{site:s,key:i+'E'}]));
  for(const change of [plaza,boston]){
    assert.equal(change.start, input.start);
    assert.equal(change.sourceHash, check.sourceHash);
    const site = stations.get(change.site).site;
    const expand = runs=>runs.flatMap(([n,s])=>Array(n).fill(s));
    const strict = expand(site.replay), revised = expand(change.replay);
    assert.equal(revised.length, 3600);
    for(const [j,previous] of strict.entries()){
      for(let p=0;p<8;p++){
        if(previous[p]!=='?' || !site.approaches.E.phases.includes(p+1))assert.equal(revised[j][p],previous[p]);
      }
    }
  }
  const before = run(input,[plaza]), after = run(input,[plaza,boston]);
  const sites = [boston.site,'OBC-AG-SA-C257225',plaza.site].map(id=>{
    const {site,key} = stations.get(id);
    const refs = check.rows.filter(r=>r.id===id && r.direction==='Westbound');
    assert.equal(refs.length,12);
    const rows = refs.map((r,i)=>{
      assert.equal(r.start,check.start+300*i);
      assert.deepEqual(recording.targets[key][i].observed,r.observed);
      return {start:r.start,recorded:r.observed,before:before.fiveMinute[key][i],after:after.fiveMinute[key][i],
        strict:r.model,countReasons:r.countReasons,delayReasons:r.delayReasons};
    });
    return {id,name:site.name,boundary:refs[0].boundary,rows};
  });
  const {replay,...signal} = boston;
  return {schema:1,sourceHash:check.sourceHash,start:input.start,cells:before.audit.cells,signal,sites,
    density:{before:before.cellDensity,after:after.cellDensity},
    massResidual:{before:before.audit.massResidual,after:after.audit.massResidual}};
}

if(require.main === module){
  const [dir,phaseFile,output] = process.argv.slice(2);
  const read = file => JSON.parse(fs.readFileSync(file,'utf8'));
  const check = read(path.join(dir,'validation-report.json')).check;
  const recording = read(path.join(dir,'check-ctm.json'));
  const frozen = read(path.join(dir,'frozen-model.json'));
  assert.equal(createHash('sha256').update(JSON.stringify(recording)).digest('hex'), check.sourceHash);
  assert.deepEqual(check.timing.physics, frozen.physics);
  assert.equal(check.timing.fitStart, frozen.trainStart);
  assert.ok(frozen.trainEnd <= check.start);
  const evidence = read(phaseFile);
  let study;
  if(Array.isArray(evidence)){
    study = compareBoston(check,recording,...evidence);
  }else{
    const key = check.timing.sites.findIndex(s=>s.id===evidence.site)+'E';
    study = compare(check, evidence);
    study.rows.forEach((r,i)=>assert.deepEqual(r.recorded, recording.targets[key][i].observed));
  }
  fs.writeFileSync(output,JSON.stringify(study)+'\n',{flag:'wx',mode:0o600});
}
module.exports = {compare, errors};
