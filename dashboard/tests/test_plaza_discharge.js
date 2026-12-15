'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {dischargeRule,capOffers,throughQueue,experiment}=require('../../scripts/sr436_plaza_discharge.cjs');
const {replayBoston}=require('../../scripts/sr436_phase_flow.cjs');
const cell={capacity:3,dx:20,wave:5,speed:15};
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,[a,b].join(' / '));

test('require a bracketed transition, discard prehistory and distinguish an unqueued stop cell',()=>{
  const rule=dischargeRule(cell,1);
  assert.equal(rule.threshold,4);
  for(const color of 'RYGG?RYGGGY?GR?G')assert.equal(rule.step(color,8).limit,null);
  rule.step('Y',8);
  assert.equal(rule.step('G',4+5e-11).limit,null);
  assert.equal(rule.step('G',10).limit,null); // a queue arriving mid-green cannot start a ramp
  rule.step('R',8);
  assert.equal(rule.step('G',4+2e-10).age,0);
  assert.equal(rule.step('?',8).limit,null);
  assert.equal(rule.step('G',8).limit,null);
  assert.throws(()=>rule.step('Z',8));
  for(const n of [-1,.5,3,NaN])assert.throws(()=>dischargeRule(cell,n));
});
test('midpoint ramp uses the duration specified in wave travel times and stops on non-green',()=>{
  for(const periods of [0,1,2]){
    const rule=dischargeRule(cell,periods);
    for(const color of 'GYRR')assert.equal(rule.step(color,5).limit,null);
    for(let k=0;k<11;k++){
      const x=rule.step('G',k===0?9:1);
      assert.equal(x.onset,k===0);
      assert.equal(x.limit,k<4*periods?3*(k+.5)/(4*periods):null);
    }
    rule.step('Y',9);rule.step('G',9);
    assert.equal(rule.step('Y',9).limit,null);
    assert.equal(rule.step('G',9).age,periods===0?null:0);
  }
});
test('phase 2 routes scale together and unrelated movements are unchanged',()=>{
  const offers=[1,.125,.5,.5,.4,.25],active=[0,2,3,4];
  const cap=capOffers(offers,active,1.2);
  close(cap.request,2.4);close(cap.factor,.5);
  assert.deepEqual(offers,[.5,.125,.25,.25,.2,.25]);
  const held=[...offers];
  assert.equal(capOffers(offers,active,2).factor,1);
  assert.deepEqual(offers,held);
  assert.equal(capOffers(offers,active,null).factor,1);
  assert.equal(capOffers([0,0],[0,1],0).factor,1);
});
test('queue length stops at the first uncongested cell',()=>{
  const chain=[0,1,2].map(id=>({...cell,id}));
  assert.equal(throughQueue(chain,[5,0,5]),20);
  assert.equal(throughQueue(chain,[4,5,5]),40);
  assert.equal(throughQueue(chain,[5,5,4]),0);
});

// A synthetic 217-cell two-direction corridor. None of the input rates,
// clocks or crossing counts below come from a field recording.
function fixture(){
  const G='RGRRRGRR',R='RRRRRGRR',U='R?RRRGRR';
  const sites=Array.from({length:7},(_,i)=>{
    const approaches={};
    for(const d of ['E','W']){
      approaches[d]={groups:{shared:5},speed:17.8816,length:60+18*(d==='E'?13:12),
        rate:Array(12).fill(i===6&&d==='E' ? .55 : i===0&&d==='W' ? .25 : 0),
        turnCounts:[980,0,20],destinations:d==='E'?'WSN':'ENS',phases:d==='E'?[2,5,2]:[6,1,6]};
    }
    return {name:i===4?'Plaza Entrance':i===6?'Boston Ave':'Test '+i,approaches,
      template:{runs:[[30,G],[30,G]],main:0,side:1,anchor:0,cycle:60},
      replay:i!==4?[[3600,G]]:[[20,R],[30,G],[50,R],[60,G],[2,U],[58,R],[1500,G],[80,R],[1800,G]]};
  });
  return {net:{sites},profile:Array(3600).fill(.55)};
}
test('disabled synthetic replay matches independent flows and all densities',()=>{
  const {net,profile}=fixture();
  const expected=replayBoston(net,{arterialCapacityVph:2300},profile);
  const actual=experiment(net,profile,0).advance(12);
  assert.ok(actual.trace.every(x=>x.factor===1&&x.limit===null));
  for(const [arm,rows] of Object.entries(expected.fiveMinute))for(const [j,r] of rows.entries())
    for(const [k,v] of Object.entries(r))v===null?assert.equal(actual.bins[arm][j][k],null):close(actual.bins[arm][j][k],v);
  expected.cellDensity.forEach((row,j)=>row.forEach((v,i)=>close(v,actual.density[j][i])));
  for(const k of ['initial','entered','exited','final','originBacklog'])close(actual.audit[k],expected.audit[k]);
});
test('a constrained release retains stock, respects clocks and continues across the split',()=>{
  const {net,profile}=fixture(),source=structuredClone(net);
  const sim=experiment(net,profile,2);
  const first=sim.advance(6);
  assert.equal(first.trace.length,1800);
  assert.equal(first.bins['4E'].length,6);
  const earlier=structuredClone(first);
  assert.throws(()=>sim.advance(6));
  const full=sim.advance(12);
  assert.throws(()=>sim.advance(13));
  assert.deepEqual(first,earlier);
  assert.deepEqual(net,source);
  assert.deepEqual(full,experiment(net,profile,2).advance(12));
  assert.deepEqual(full.trace.filter(x=>x.activated).map(x=>x.t),[100,1800]);
  assert.ok(full.trace[100].factor<1&&full.trace[1800].factor<1);
  assert.equal(full.trace[20].onset,false); // warm-up must not qualify
  assert.equal(full.trace[220].onset,false); // unknown before red
  assert.equal(full.trace[1800].age,0);
  assert.equal(full.trace[1800].queue,60);
  for(const r of full.trace){
    assert.ok(r.phase==='G'||r.service===0);
    assert.ok(r.phase2<=r.allowed+1e-9);
    if(r.limit!==null)assert.ok(r.allowed<=r.limit+1e-9);
  }
  const plain=experiment(net,profile,0).advance(1);
  close(plain.trace[100].stock,full.trace[100].stock);
  close(full.trace[101].stock-plain.trace[101].stock,plain.trace[100].service-full.trace[100].service);
  assert.ok(full.audit.maxUtilization<=1+1e-8);
  close(full.audit.initial+full.audit.entered-full.audit.exited,full.audit.final);
  const clocks=net.sites.map(s=>s.replay.flatMap(([n,value])=>Array(n).fill(value)));
  const expanded=Array.from({length:3600},(_,i)=>clocks.map(c=>c[i]).join('')).join('');
  assert.equal(full.audit.phaseHash,createHash('sha256').update(expanded).digest('hex'));
});
test('a different future boundary cannot affect the early state',()=>{
  const {net,profile}=fixture();
  const before=experiment(net,profile,1).advance(6);
  profile.fill(.25,1800);
  net.sites[6].approaches.E.rate.fill(.25,6);
  net.sites[4].replay.at(-1)[1]='R?RRRGRR';
  assert.deepEqual(before,experiment(net,profile,1).advance(6));
  profile[0]++;
  assert.throws(()=>experiment(net,profile,1).advance(1),/Boston volume/);
});

const {coverage,control,verifyRun,hashes,files}=require('../../scripts/sr436_discharge_baseline.cjs');
const {load,root,paths,prepareNovember}=require('../../scripts/sr436_plaza_trace.cjs');
const path=require('node:path'),fs=require('node:fs');

test('coverage preserves the original scoring mask separately from the replay clock',()=>{
  const {net}=fixture();
  const recording={start:123,network:structuredClone(net)};
  const p={start:123,rows:[{bin:1,i:4,direction:'westbound',known:50}]};
  const old=recording.network.sites[4];
  old.replay=[[50,'RGRRRGRR'],[3550,'R?RRRGRR']];
  net.sites[4].replay=[[250,'RGRRRGRR'],[3350,'R?RRRGRR']];
  const bins={'4E':[{known:250}]};
  assert.deepEqual(coverage(net,recording,p,bins,1),[{arm:'4E',bin:1,phase:2,original:50,replay:250}]);
  p.rows[0].known=250;
  assert.throws(()=>coverage(net,recording,p,bins,1),/Frozen/);
  p.rows[0].known=50;
  net.sites[4].replay[0][1]='RRRRRGRR';
  assert.throws(()=>coverage(net,recording,p,bins,1),/Original signal/);
});

test('audit detects missing phase history, silent flux changes and an altered boundary balance',()=>{
  const {net,profile}=fixture();
  const {run,p}=(()=>{
    const run=experiment(net,profile,1).advance(1);
    const rows=Object.entries(run.bins).map(([k,[r]])=>({i:Number(k[0]),bin:1,known:r.known,
      direction:k[1]==='E'?'westbound':'eastbound'}));
    return {run,p:{start:0,audit:{timed:{initial:run.audit.initial}},rows}};
  })();
  const data={net,profile,p,recording:{start:0,network:structuredClone(net)}};
  const verified=verifyRun(run,data,1);
  assert.equal(verified.events.length,1);
  assert.ok(verified.events[0].limited.length>0);
  for(const change of [r=>r.audit.entered++,r=>r.trace[100].onset=false,r=>r.trace[100].allowed++,
    r=>r.bins['4E'][0].trips++,r=>r.audit.phaseHash='',r=>r.density[0][0]=148]){
    const copy=structuredClone(run);
    change(copy);
    assert.throws(()=>verifyRun(copy,data,1));
  }
});

test('private November control agrees with all stored rows and clock exceptions',
  {skip:!fs.existsSync(path.join(root,control))},()=>{
    const saved=load(control),data={...prepareNovember(),recording:load(paths.recording)};
    const {verifyNovemberControl}=require('../../scripts/sr436_discharge_baseline.cjs');
    assert.deepEqual(saved.source,hashes(files));
    assert.deepEqual(verifyNovemberControl(saved.run,data),saved.checks);
    assert.equal(saved.checks.approachRows,168);
    assert.equal(saved.checks.densities,2604);
    assert.equal(saved.checks.fiveSecondChecks,720);
    assert.deepEqual(saved.checks.recoveredCoverage.map(r=>[r.arm,r.bin,r.original,r.replay]),
      [['2W',1,0,70],['2W',2,0,274],['2W',3,280,296],['2E',1,0,78],['2E',2,0,300],['2E',3,280,296]]);
  });

const {chronological}=require('../../scripts/sr436_discharge_study.cjs');
const {reasons}=require('../static/florida-gate-metrics.js');

test('selection is durably acknowledged before either synthetic candidate advances past 30 min',()=>{
  const {net,profile}=fixture();
  const base=experiment(net,profile,0).advance(12);
  const rows=[];
  for(const [arm,series] of Object.entries(base.bins))for(const [idx,timed] of series.entries()){
    const r={bin:idx+1,i:Number(arm[0]),direction:arm[1]==='E'?'westbound':'eastbound',
      known:timed.known,boundary:['0W','6E'].includes(arm),timed,
      ref:{count:150,delay:3,covered:300,stop:100,n:95,countGate:{n:95,stop:100}}};
    r.reasons=Object.fromEntries(['count','delay'].map(k=>[k,reasons({...r,present:{[k]:0}},k,'ref','present')]));
    rows.push(r);
  }
  const data={net,profile,recording:{start:0,network:net},p:{start:0,rows,audit:{timed:base.audit}}};
  const log=[];
  function begin(net,profile,periods){
    const handle=experiment(net,profile,periods);
    return {advance(to){log.push([periods,to]);return handle.advance(to);}};
  }
  assert.throws(()=>chronological(data,begin,planned=>{
    planned.choice.display=7;
    return planned;
  }),/Selection was not locked/);
  assert.deepEqual(log,[[1,6],[2,6]]);
  log.length=0;
  const result=chronological(data,begin,planned=>{
    log.push('locked');
    return JSON.parse(JSON.stringify(planned));
  });
  assert.deepEqual(log,[[1,6],[2,6],'locked',[1,12],[2,12]]);
  assert.equal(result.late.length,2);
  assert.ok(result.late.every(s=>s.omissions.length===10));
});
