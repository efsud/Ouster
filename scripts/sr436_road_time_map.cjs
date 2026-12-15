/* Send only the checked numerical summaries to the optional local map.
 * Do not publish source paths, hashes, movements or second-by-second data.
 * The map verifies the cell integrals against the selected replay again. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {load,root}=require('./sr436_plaza_trace.cjs');
const {hashes}=require('./sr436_discharge_baseline.cjs');
const {filename,files,build:account}=require('./sr436_plaza_vehicle_time.cjs');
const published=path.join(root,'dashboard/static/florida-simulation-road-time.local.json');
function build(){
  const saved=load(filename);
  assert.deepEqual(saved.source,hashes(files),'The time comparison is stale');
  // account() checks both saved November studies and never advances a solver.
  assert.deepEqual(saved,JSON.parse(JSON.stringify(account())),'Time results changed');
  assert.equal(saved.version,1);
  assert.equal(saved.retained,'timed');
  const {steps,closes,certainEnd,resumes,minToPhase2,discharged}=saved.window;
  return {version:1,start:saved.start,retained:saved.retained,
    window:{steps,closes,certainEnd,resumes,minToPhase2,discharged},
    cases:saved.cases.map(({id,rows})=>({id,rows:rows.map(({key,bins})=>({key,
      bins:bins.map(({bin,gate,upstream,delay,pairs,queueBefore,queueAfter})=>
        ({bin,gate,upstream,delay,pairs,queueBefore,queueAfter}))}))}))};
}
if(require.main===module){
  const packet=build(),body=JSON.stringify(packet);
  if(fs.existsSync(published)){
    assert.ok(fs.readFileSync(published,'utf8')===body,'Different local time summary exists');
  }else{
    const tmp=published+'.part';
    fs.writeFileSync(tmp,body,{mode:0o600,flag:'wx'});
    fs.renameSync(tmp,published);
  }
  console.log('Verified local comparisons',packet.cases.map(c=>[c.id,c.rows.length]));
}
module.exports={build,published};
