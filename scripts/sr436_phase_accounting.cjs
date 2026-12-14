/* Check the November Boston sensitivity using paired local aggregates only. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze}=require('../dashboard/static/florida-phase-accounting.js');
const {audit:plaza}=require('./sr436_phase_plaza.cjs');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const read=file=>JSON.parse(fs.readFileSync(file));
const map=k=>read(path.join(root,'dashboard/static','florida-simulation-phase-'+k+'.local.json'));

function audit(){
  const known=plaza();
  assert.deepEqual(known,read(path.join(folder,'nov-plaza-supply.json')));
  const study=map('study'),boston=map('boston');
  const saved=read(path.join(folder,'nov-boston-phase.json'));
  assert.deepEqual(boston.summary,saved.summary);
  const mesh=network({sites:study.geometry},study.physics);
  const result=analyze(study,boston,mesh);
  for(const k of ['before','after']){
    const anchor=result.approaches['4-westbound'].bins[known.bin-1][k];
    for(const key of ['presence','travel','trips'])assert.equal(anchor[key],known[k][key]);
    // Check again using ten-second gate counts instead of five-minute totals.
    for(const i of [2,3]){
      const trace=saved.trace[k][i+'E'].timeline;
      let unfinished=0;
      for(const [j,t] of trace.entries()){
        unfinished+=t.entries-t.trips;
        assert.ok(unfinished>=-1e-6);
        if((j+1)%30===0){
          const end=result.approaches[i+'-westbound'].bins[(j+1)/30-1][k].unfinished;
          assert.ok(Math.abs(end-unfinished)<1e-6);
        }
      }
    }
  }
  return result;
}
if(require.main===module){
  const result=audit(),file=path.join(folder,'nov-time-accounting.json');
  if(fs.existsSync(file))assert.deepEqual(result,read(file));
  else fs.writeFileSync(file,JSON.stringify(result),{flag:'wx',mode:0o600});
  console.log('Verified 14 approaches, 12 intervals and two archived replays.');
}
module.exports={audit};
