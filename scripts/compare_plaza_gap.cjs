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

function compare(check, evidence) {
  const {replay, ...audit} = evidence;
  const input = check.timing, index = input.sites.findIndex(s => s.id === evidence.site);
  assert.ok(index >= 0);
  assert.equal(input.start, evidence.start);
  assert.equal(check.sourceHash, evidence.sourceHash);
  const results = [];
  for (const siteReplay of [input.sites[index].replay, replay]) {
    const sites = input.sites.map((site,i) => i === index ? {...site, replay:siteReplay} : site);
    const run = simulate({...input,sites}, {}, 'replay', {fiveMinute:true, cellDensity:true});
    assert.ok(run.audit.massResidual < 1e-6);
    results.push(run);
  }
  const [original,revised] = results;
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
  const key = check.timing.sites.findIndex(s=>s.id===evidence.site)+'E';
  const study = compare(check, evidence);
  study.rows.forEach((r,i)=>assert.deepEqual(r.recorded, recording.targets[key][i].observed));
  fs.writeFileSync(output,JSON.stringify(study)+'\n',{flag:'wx',mode:0o600});
}
module.exports = {compare, errors};
