'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {hold}=require('../../scripts/sr436_sandbox_env.cjs');
const {file,stages,read,seal,history,digest,training,produce}=require('../../scripts/sr436_sandbox_study.cjs');

const options=hold().map((_,i)=>i===1?['hold','to-side']:i===3?['hold','to-side','to-main']:['hold','earlier','later']);
// Predictably different synthetic outcomes across blocks. No private files.
function fake(){
  const calls=[],info={plans:1458,options};
  function simulate(plan,end,mode='timed'){
    calls.push({end,mode,plan});
    const states={};
    for(const h of [4,6,12])if(h<=end){
      const audit={initial:10,initialOutside:2,originInitial:{},entered:h*100,seconds:h*300,
        phaseHash:digest(plan),final:30,originBacklog:0};
      const bins={},exposure={};
      for(const k of ['0W','6W','0E','6E','0N']){
        audit.originInitial[k]=0;
        const n=plan.filter(x=>x!=='hold').length;
        const cost=j=>k==='0N'?20:20+(j<4?-1:j<6?1:-.25)*n+(mode==='flat'?1:0);
        bins[k]=Array.from({length:h},(_,j)=>({count:15,trips:10,service:12,
          backlog:0,queueMax:30,queueMean:10,delaySeconds:10*cost(j),vehicleSeconds:300,outsideS:0,
          moves:[{arrivals:20,served:9},{arrivals:0,served:2},{arrivals:0,served:1}]
            .map(x=>({...x,heldBySupply:0,unknownStockS:0}))}));
        exposure[k]=Array(h).fill([{phase:2,green:140,unknown:0,active:true}]);
      }
      states[h]={audit,bins,exposure,density:Array(h).fill([])};
    }
    return states;
  }
  return {calls,info,options,simulate};
}
const roundtrip=x=>JSON.parse(JSON.stringify(x));
test('write-once ancestry checks enforce stage order, source consistency and packet integrity',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ctm-sandbox-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const source={files:{clock:'frozen'}};
  assert.throws(()=>history(dir,source,'all'));
  assert.throws(()=>history(dir,source,'train'));
  const name=file(dir,'freeze'),frozen={stage:'freeze',parents:{},source};
  const first=seal(name,frozen);
  assert.throws(()=>seal(name,{...frozen,update:true}));
  assert.throws(()=>seal(file(dir,'train'),{score:NaN}));
  assert.throws(()=>history(dir,{files:{}},'freeze'));
  assert.deepEqual(read(name),first);
  seal(file(dir,'train'),{stage:'train',parents:{freeze:first.hash}});
  const valid=history(dir,source,'grid');
  assert.equal(Object.keys(valid.prior).length,2);
  seal(file(dir,'grid'),{stage:'grid',parents:{}});
  assert.throws(()=>history(dir,source,'grid'));
  fs.writeFileSync(name,JSON.stringify({...first,result:{...frozen,change:true}}));
  assert.throws(()=>history(dir,source,'freeze'));
});

test('the complete protocol scores each training plan once and cannot replace sealed plans from later data',()=>{
  const sim=fake(),prior={},source={test:true};
  for(const stage of stages){
    const at=sim.calls.length;
    prior[stage]=roundtrip(produce(stage,sim,prior,source));
    if(['freeze','train','grid'].includes(stage)){
      assert.ok(sim.calls.slice(at).every(x=>x.end===4&&x.mode==='timed'));
      if(stage==='grid'){
        assert.equal(sim.calls.length,1458);
        assert.equal(new Set(sim.calls.map(x=>JSON.stringify(x.plan))).size,1458);
        assert.equal(prior.grid.total,1458);
        assert.equal(prior.grid.feasible,1458);
        assert.equal(prior.grid.qualifies,1457);
      }
    }else{
      const tested=sim.calls.slice(at);
      assert.ok(tested.every(x=>x.end===(stage==='validate'?6:12)));
      for(const call of tested)assert.ok(Object.values(prior.train.plans).some(p=>digest(call.plan)===digest(p)));
    }
  }
  const {timed,flat}=prior.diagnostic;
  assert.equal(Object.keys(flat.refs).length,4);
  for(const [name,id] of Object.entries(timed.refs))assert.deepEqual(timed.rows[id].plan,prior.train.plans[name]);
  const result=timed.rows[timed.refs.learned];
  assert.ok(result.changes.train.qualifies);
  assert.ok(!result.changes.validation.qualifies);
  assert.ok(result.changes.later.qualifies);
  assert.equal(result.consistent,false);
  assert.equal(timed.rows[timed.refs.reference].changes.full.value,0);
  assert.equal(prior.train.agent.n,prior.train.random.n);
  prior.validate.timed.rows[timed.refs.reference].hash='changed';
  assert.throws(()=>produce('diagnostic',sim,prior,source),/Validation prefix/);
  prior.freeze.control.hash='changed';
  assert.throws(()=>produce('validate',sim,prior,source),/Training prefix/);
});

test('training refuses to see later checkpoints, unequal initialization, shifted input or unsupported stage',()=>{
  const sim=fake(),base=training(sim,hold());
  assert.throws(()=>training({simulate:p=>sim.simulate(p,6)},hold()),/Later data/);
  for(const k of ['initial','entered','initialOutside','seconds']){
    const broken=structuredClone(base);broken.audit[k]++;
    assert.throws(()=>training(sim,hold(),broken));
  }
  assert.throws(()=>produce('validate',sim,{freeze:{info:{}}},{}));
  assert.throws(()=>produce('unregistered',sim,{freeze:{info:sim.info}},{}));
});
