/* Compare the unchanged phase trial against the retained CTM, separately from
 * the original unrepaired simulation. No fitting, new masks or test-date access. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const engine=require('../dashboard/static/florida-simulation-engine.js');
const {replayInputs}=require('./calibrate_florida_ctm.cjs');
const {decision,evaluate,p95}=require('./sr436_phase_replay.cjs');
const root=path.resolve(__dirname,'..'), data=path.join(root,'data/mgctm');
const experiment=path.join(data,'phase-study-20261214');
const retained=path.join(data,'accuracy-20261213');
const inputs=path.join(data,'validation-20261124-20261208T200100');
const read=(dir,name)=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json')));
const hash=value=>createHash('sha256').update(value).digest('hex');
const sum=a=>a.reduce((x,y)=>x+y,0);
const expand=runs=>runs.flatMap(([n,x])=>Array(n).fill(x));

function checkLock(){
  const lock=read(experiment,'candidate-lock');
  for(const [file,digest] of Object.entries(lock.files)){
    assert.equal(hash(fs.readFileSync(path.join(root,file))),digest,'Changed candidate dependency '+file);
  }
}

function changes(before,after){
  const a=expand(before),b=expand(after);
  assert.equal(a.length,3600);assert.equal(b.length,3600);
  const bins=Array.from({length:12},()=>Array.from({length:8},()=>({known:0,added:0,green:0,unknown:0})));
  for(let t=0;t<3600;t++){
    assert.match(b[t],/^[GYR?]{8}$/);
    for(let j=0;j<8;j++){
      const z=bins[Math.floor(t/300)][j];
      if(a[t][j]!=='?'){
        assert.equal(b[t][j],a[t][j],'The candidate must retain prior recovered colors');
        z.known++;
      }else if(b[t][j]==='?')z.unknown++;
      else{z.added++;if(b[t][j]==='G')z.green++;}
    }
  }
  return bins;
}

function paired(day){
  assert.ok(['nov','dec8'].includes(day));
  const train=day==='nov',prefix=train?'nov24':'check';
  const old=read(retained,train?'final-train-result':'final-valid-result');
  const trial=read(experiment,day+'-replay'),signals=read(experiment,day+'-signals');
  const fixed=read(inputs,'frozen-model'),rec=read(inputs,prefix+'-ctm');
  assert.deepEqual(fixed.physics,trial.physics);
  assert.equal(old.start,trial.start);assert.equal(signals.recordHash,trial.networkHash);
  const net=replayInputs(fixed.geometry,rec);
  if(!train)for(const u of read(retained,'clock-updates')){
    assert.equal(u.start,trial.start);assert.equal(u.sourceHash,hash(JSON.stringify(rec)));
    net.sites.find(s=>s.id===u.site).replay=u.replay;
  }
  const clocks=net.sites.map((s,i)=>changes(s.replay,signals.sites[i].replay));
  // Only the retained Dec 8 clock differs from the earlier baseline. Recreate
  // its queue series and verify all cell means and predictions before use.
  const prior=train?null:engine.simulate(net,{},'replay',{physics:fixed.physics,
    fiveMinute:true,cellDensity:true,queueSeries:true});
  const mesh=engine.network(net,fixed.physics);
  if(prior){
    assert.ok(Math.abs(prior.audit.massResidual)<1e-6);
    assert.deepEqual(prior.cellDensity,old.density[0]);
  }else assert.deepEqual(trial.before.density,old.density[0]);
  const rows=old.rows.map((r,z)=>{
    const v=trial.rows[z],d=r.direction.toLowerCase(),i=v.i;
    const arm=i+(d==='eastbound'?'W':'E'),j=r.bin-1;
    assert.equal(r.site,v.site);assert.equal(d,v.direction);assert.equal(r.start,v.start);
    const info=clocks[i][j][r.phase-1];
    assert.equal(info.known,r.knownSeconds);
    const q=prior?p95(prior.queueSeries[arm].slice(j*300,j*300+300)):v.before.queue;
    const link=mesh.cells.filter(c=>c.approach===arm&&!c.inside);
    const density=old.density[0][j],cap=sum(link.map(c=>c.storage));
    const occupied=sum(link.map(c=>density[c.id]*c.dx*c.lanes/1000));
    const before={...(prior?prior.fiveMinute[arm][j]:v.before),queue:q,linkPct:cap?100*occupied/cap:null};
    for(const k of ['count','delay','trips','delaySeconds'])assert.equal(before[k],r.model[k]);
    // November's Palm WB reference was separately remapped. A queue from
    // the old strip cannot be used against that measurement.
    const queue=i===5&&d==='westbound'?null:v.observed.queue;
    const errors=evaluate(r,before,v.after,queue);
    return {...v,known:info.known,addedGreen:info.green,added:info.added,remaining:info.unknown,
      observed:{...r.observed,queue},completed:r.completed,exits:r.stopCrossings,before,errors};
  });
  const summary=decision(rows);
  for(const [key,archived] of [['delay','delay'],['east','eb'],['west','wb']]){
    const ref=old.scores[archived],out=summary[key];
    assert.equal(out.n+out.loss,ref.n);
    if(!out.loss)assert.ok(Math.abs(ref.base-out.before)<1e-8);
  }
  const baseline=prior?{audit:prior.audit,local:prior.local,density:prior.cellDensity}:trial.before;
  return {version:1,day,start:old.start,end:old.end,rows,summary,clocks,before:baseline,after:trial.after,
    originalSignals:net.sites.map(s=>s.replay),recordHash:trial.networkHash};
}

if(require.main===module){
  checkLock();
  for(const day of ['nov','dec8']){
    const file=path.join(experiment,day+'-retained.json');
    if(fs.existsSync(file)){console.log(day,'retained existing comparison');continue;}
    const res=paired(day);
    fs.writeFileSync(file+'.part',JSON.stringify(res),{flag:'wx',mode:0o600});
    fs.renameSync(file+'.part',file);
    console.log(day,JSON.stringify(res.summary));
  }
}
module.exports={paired,changes,checkLock};
