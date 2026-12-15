/* Fit on one dated recording, then evaluate the locked physics on a second. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {simulate}=require('../dashboard/static/florida-simulation-engine.js');
const {summary:errors,csv}=require('../dashboard/static/florida-ctm-errors.js');
const sum=a=>a.reduce((x,y)=>x+y,0);
const arms={W:'Eastbound',E:'Westbound'};
const datestring=t=>new Date(t*1000).toLocaleDateString('en-CA',{timeZone:'America/New_York'});
const read=p=>JSON.parse(fs.readFileSync(p));
const fingerprint=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const write=(p,x)=>fs.writeFileSync(p,JSON.stringify(x)+'\n',{mode:0o600,flag:'wx'});

function trainingGeometry(train){
  // Only the November geometry, classified movements and phase assignments
  // are allowed to set the network and turning proportions.
  return train.network.sites.map((s,i)=>{
    const approaches={};
    for(const [arm,a] of Object.entries(s.approaches)){
      const {rate,reference,coverage,turnCounts,...fixed}=a;
      const counts=train.movementCounts[i+arm];
      if(arm in arms)assert.ok(sum(counts)>0,'Missing training arterial turning evidence');
      approaches[arm]={...fixed,turnCounts:[...counts]};
    }
    return {id:s.id,name:s.name,station:s.station,origin:s.origin,approaches};
  });
}

function replayInputs(geometry,recording){
  const sites=geometry.map((s,i)=>{
    const current=recording.network.sites[i];
    assert.equal(s.id,current.id,'Network order changed');
    assert.ok(Math.abs(s.station-current.station)<.05,'Stations differ between dates');
    const approaches={};
    for(const [arm,a] of Object.entries(s.approaches)){
      const boundary=i===0&&arm==='W'||i===geometry.length-1&&arm==='E';
      let rate=Array(12).fill(0); // Internal arterial entries only arrive from connected CTM cells.
      if(boundary){
        rate=recording.targets[i+arm].map(b=>{
          assert.ok(Number.isFinite(b.observed.count),'Missing external entry demand');
          return b.observed.count/300;
        });
      }else if(!(arm in arms)){
        // A dated side-street arrival total is exogenous. Its turn split is frozen.
        rate.fill(sum(recording.movementCounts[i+arm])/3600);
      }
      if(arm in arms){
        assert.equal(a.speed,current.approaches[arm].speed,'Free-flow reference changed');
      }
      approaches[arm]={...a,rate};
    }
    return {...s,replay:current.replay,template:current.template,approaches};
  });
  return {sites};
}

function phaseCoverage(runs,phase){
  const samples=runs.flatMap(([n,state])=>Array(n).fill(state[phase-1]));
  assert.equal(samples.length,3600,'Replay does not cover the hour');
  return Array.from({length:12},(_,j)=>samples.slice(j*300,j*300+300).filter(x=>x!=='?').length);
}

function scoreRows(recording,net,result){
  const rows=[];
  for(const [i,site] of net.sites.entries()){
    for(const [arm,direction] of Object.entries(arms)){
      const key=i+arm,boundary=i===0&&arm==='W'||i===net.sites.length-1&&arm==='E';
      const phase=site.approaches[arm].phases[0],known=phaseCoverage(site.replay,phase);
      for(const [j,b] of recording.targets[key].entries()){
        const sim=result.fiveMinute[key][j],o=b.observed;
        const common=[];
        if(o.coveredSeconds<240 || o.count===null)common.push('insufficient frame coverage');
        if(known[j]<240)common.push('insufficient known through signal');
        if(!b.stopCrossings || b.completed/b.stopCrossings<.5)common.push('weak two-gate visibility');
        const countReasons=[...common],delayReasons=[...common];
        if(o.count===0)countReasons.push('zero without independent gate visibility');
        if(o.n<15||o.delay===null)delayReasons.push('fewer than 15 observed traversals');
        const differences={};
        for(const name of ['observed','inclusive']){
          const ref=b[name];
          differences[name]={
            count:ref.count===null?null:sim.count-ref.count,
            delay:!Number.isFinite(sim.delay)||!Number.isFinite(ref.delay)?null:sim.delay-ref.delay
          };
        }
        rows.push({site:site.name,id:site.id,direction,boundary,bin:j+1,start:recording.start+300*j,
          end:recording.start+300*(j+1),model:sim,observed:o,inclusive:b.inclusive,differences,
          knownSeconds:known[j],phase,assumed:site.approaches[arm].assumed,stopCrossings:b.stopCrossings,
          completed:b.completed,countReasons,delayReasons});
      }
    }
  }
  return rows;
}

function evaluate(recording,net,physics){
  const result=simulate(net,{},'replay',{physics,fiveMinute:true});
  const rows=scoreRows(recording,net,result);
  return {start:recording.start,end:recording.end,clock:recording.clock,rows,audit:result.audit,
    count:errors(rows,'count'),delay:errors(rows,'delay'),
    sensitivity:{count:errors(rows,'count','inclusive'),delay:errors(rows,'delay','inclusive')}};
}

function fit(train){
  const geometry=trainingGeometry(train);
  const net=replayInputs(geometry,train);
  const base=evaluate(train,net,{});
  for(const k of ['count','delay'])assert.ok(base[k].mae>0&&base[k].n===base[k].eligible,'Insufficient baseline scoring support');
  const candidates=[{capacity:null,count:base.count,delay:base.delay,loss:1}];
  let best=candidates[0];
  // One shared capacity; geometry, jam density, free speed and side-street
  // fundamental diagrams stay fixed. This grid is set before opening test labels.
  for(let capacity=1300;capacity<=2300;capacity+=50){
    const {count,delay}=evaluate(train,net,{arterialCapacityVph:capacity});
    const full=count.n===base.count.n && delay.n===base.delay.n;
    const loss=full ? 0.5*(count.mae/base.count.mae+delay.mae/base.delay.mae) : null;
    const row={capacity,loss,count,delay};candidates.push(row);
    if(loss!==null && loss<best.loss)best=row;
  }
  return {version:1,trainHash:fingerprint(train),trainStart:train.start,trainEnd:train.end,geometry,
    physics:best.capacity===null?{}:{arterialCapacityVph:best.capacity},candidates};
}

function compare(model,train,check){
  assert.equal(fingerprint(train),model.trainHash,'Training artifact changed after fit');
  assert.ok(train.end<=check.start && datestring(train.start)!==datestring(check.start),'Check must be on a later separate date');
  function run(recording){
    const inputs=replayInputs(model.geometry,recording);
    const baseline=evaluate(recording,inputs,{});
    const fitted=evaluate(recording,inputs,model.physics);
    // Make the exact calibrated replay inputs available to the timing editor.
    const timing={...recording.network,physics:model.physics,fitStart:model.trainStart,
      sites:inputs.sites.map((site,i)=>{
        const local=recording.network.sites[i];
        const approaches=Object.fromEntries(Object.entries(site.approaches).map(([arm,a])=>[arm,{...a,
          reference:local.approaches[arm].reference,
          coverage:sum(phaseCoverage(site.replay,a.phases[0]))/3600}]));
        return {...local,...site,approaches};
      })};
    return {...fitted,timing,sourceHash:fingerprint(recording),baseline:{count:baseline.count,delay:baseline.delay},
      rows:fitted.rows.map((r,i)=>({...r,uncalibrated:baseline.rows[i].model}))};
  }
  return {version:1,capacity:model.physics.arterialCapacityVph??null,candidates:model.candidates,
    train:run(train),check:run(check)};
}

if(require.main===module){
  const [action,...args]=process.argv.slice(2);
  if(action==='fit'&&args.length===2)write(args[1],fit(read(args[0])));
  else if(action==='check'&&args.length===4)write(args[3],compare(read(args[0]),read(args[1]),read(args[2])));
  else if(action==='csv'&&args.length===2)fs.writeFileSync(args[1],csv(read(args[0])),{mode:0o600,flag:'wx'});
  else throw Error('Usage: fit TRAIN MODEL | check MODEL TRAIN HOLDOUT REPORT | csv REPORT OUTPUT');
}
module.exports={trainingGeometry,replayInputs,phaseCoverage,scoreRows,errors,fit,compare};
