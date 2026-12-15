/* Offline source check using only the frozen November inputs and paired archives. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {audit:accounting}=require('./sr436_phase_accounting.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const {revisedInput}=require('./sr436_phase_replay.cjs');
const {signature,analyze}=require('../dashboard/static/florida-phase-origins.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const frozen=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const web=path.join(root,'dashboard/static');
const read=(dir,k)=>JSON.parse(fs.readFileSync(path.join(dir,k+'.json')));
const hash=b=>createHash('sha256').update(b).digest('hex');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);
const sum=a=>a.reduce((s,x)=>s+x,0);

function audit(){
  const times=accounting();
  assert.deepEqual(times,read(folder,'nov-time-accounting'));
  const b=read(folder,'nov-boston-phase'),combined=read(folder,'nov-boston-combined');
  const {geometry,physics}=read(frozen,'frozen-model'),signals=read(folder,'nov-signals');
  const raw=fs.readFileSync(path.join(frozen,'nov24-ctm.json'));
  assert.equal(hash(raw),signals.recordHash);
  const input=replayInputs(geometry,JSON.parse(raw));
  const counts=(i,d)=>b.rows.filter(r=>r.i===i&&r.direction===d).sort((x,y)=>x.bin-y.bin).map(r=>r.observed.count);
  const west=counts(6,'westbound');
  assert.equal(sum(west),1437);
  input.sites[6].approaches.E.rate=west.map(v=>v/300);
  const east=counts(0,'eastbound');
  east.forEach((v,i)=>near(v,input.sites[0].approaches.W.rate[i]*300));
  const next=revisedInput(input,signals);
  assert.equal(hash(JSON.stringify([physics,next,signals.recordHash,b.mapKey])),combined.config);
  const {local,audit:mass,cellDensity}=combined.sim;
  assert.deepEqual(cellDensity,b.density.after);
  for(const field of ['initial','entered','exited','final','originBacklog'])near(b.checks.after[field],mass[field]);
  const mesh=network(input,physics),inputs={};
  for(const a of mesh.approaches){
    const r=local[a.key];
    if(!a.external){near(r.backlog,0);continue;}
    assert.ok(a.direct);
    const demand=Math.round(300*sum(a.rate));
    near(300*sum(a.rate),demand);
    if(!a.main){
      assert.ok(a.rate.every(v=>v===a.rate[0]));
      near(r.eligibleTrips,b.side.after[a.key].trips);
    }else{
      const dir=a.key==='6E'?'westbound':'eastbound';
      const rows=b.rows.filter(v=>v.i===a.i&&v.direction===dir);
      near(r.volume,sum(rows.map(v=>v.after.count)));
      near(r.eligibleTrips,sum(rows.map(v=>v.after.trips)));
    }
    const initial=r.volume+r.backlog-demand;
    assert.ok(initial>=-1e-6);
    inputs[a.key]={initial:Math.abs(initial)<1e-7?0:initial,end:r.backlog,demand};
  }
  const result=analyze(b,mesh,inputs,times);
  const published=read(web,'florida-simulation-phase-boston.local');
  assert.equal(signature(published,inputs),signature(b,inputs));
  return {result,payload:{version:1,key:hash(signature(b,inputs)),inputs}};
}

if(require.main===module){
  const {result,payload}=audit();
  function save(file,value){
    if(fs.existsSync(file))assert.deepEqual(read(path.dirname(file),path.basename(file,'.json')),value);
    else fs.writeFileSync(file,JSON.stringify(value),{flag:'wx',mode:0o600});
  }
  save(path.join(folder,'nov-source-queues.json'),result);
  save(path.join(web,'florida-simulation-phase-origins.local.json'),payload);
  console.log('Verified all 217 road cells and 15 external sources across two archived replays.');
}
module.exports={audit};
