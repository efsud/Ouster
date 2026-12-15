'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const os=require('node:os'),path=require('node:path'),fs=require('node:fs');
const {makeRun}=require('../../scripts/sr436_graph_solver.cjs');
const {audit,seal,read,validateChain,baseline,prefix,evaluate,snapshot,identical,provenance}=require('../../scripts/sr436_graph_study.cjs');
const {prepareNovember,paths,root}=require('../../scripts/sr436_plaza_trace.cjs');
const control=require('../../scripts/sr436_shared_turn.cjs');
const weights=[.2,.25,-.25,-.25,.25,.4];
const zero=Array(6).fill(0);

// Artificial boundary waves, phases, lane groups, splits and references.
// Only the dimensions, names required by the legacy checks and timestep
// correspond to the field model.
function fixture(){
  const sites=[];
  for(let i=0;i<7;i++){
    const approaches={};
    for(const arm of 'EWNS'){
      if(i===2&&arm==='S')continue;
      const main='EW'.includes(arm),rate=main?(arm==='W'&&i===0||arm==='E'&&i===6 ? .68 : 0):.055;
      approaches[arm]={groups:{shared:i===4&&arm==='E'?5:main?3:1},speed:17.8816,
        length:60+(main?18*(i<5?10:9):0),turnCounts:[70,20,10],rate:Array(12).fill(rate),
        destinations:{N:'SEW',E:'WSN',S:'NWE',W:'ENS'}[arm],
        phases:{N:[8,3,8],S:[4,7,4],E:[2,5,2],W:[6,1,6]}[arm]};
    }
    const runs=[[38,'RGRRRGRR'],[3,'RYRRRYRR'],[2,'RRRRRRRR'],[16,'GRRRGRRR'],[3,'YRRRYRRR'],
      [2,'????????'],[28,'RRRGRRRG'],[3,'RRRYRRRY'],[5,'RRRRRRRR']];
    sites.push({name:i===4?'Plaza Entrance':i===6?'Boston Ave':'Synthetic '+i,
      approaches,template:{runs,main:0,side:6,cycle:100,anchor:0},
      replay:Array.from({length:36},()=>structuredClone(runs)).flat()});
  }
  return {net:{sites},profile:Array(3600).fill(.68)};
}
function simulatedPeriod(state){
  const rows=[];
  for(let i=0;i<7;i++)for(const direction of ['eastbound','westbound']){
    const name=i+(direction==='eastbound'?'W':'E');
    for(const [j,b] of state.bins[name].entries()){
      const boundary=name==='6E'||name==='0W';
      rows.push({i,direction,bin:j+1,start:j*300,known:b.known,boundary,
        reasons:{count:boundary?['demand input']:[],delay:[]},
        ref:{covered:300,stop:120,n:95,countGate:{n:95,stop:120},count:100+j,delay:9},
        timed:{count:b.count,trips:b.trips,delaySeconds:b.delaySeconds,delay:b.delay}});
    }
  }
  return {start:0,rows,density:{timed:state.density}};
}
test('the graph preserves capacity, masked phases, class totals and travel-time tags through a continuous split',()=>{
  const {net,profile}=fixture(),source=structuredClone(net);
  const model=makeRun(net,profile,weights),first=model.advance(1),saved=structuredClone(first);
  const end=model.advance(2);
  assert.throws(()=>model.advance(2));assert.throws(()=>model.advance(13));
  assert.deepEqual(net,source);assert.deepEqual(saved,first);
  assert.deepEqual(end,makeRun(source,profile,weights).advance(2));
  for(const [state,n] of [[first,1],[end,2]]){
    audit(state,n);
    const q=state.audit.ordering;
    assert.equal(q.links,28);assert.ok(q.changed>0&&q.mass>0);
    assert.ok(q.masked>0&&q.opportunities>0&&q.maxFraction<=.25);
    assert.ok(state.audit.maxClass<1e-6&&state.audit.maxLink<1e-8);
    assert.ok(state.audit.maxMass<1e-6&&state.audit.maxTags<1e-6&&state.audit.maxAge<1e-5);
    assert.ok(state.audit.maxStock<=1+1e-7);
    assert.deepEqual(Object.keys(state.bins),Object.keys(state.ledger));
    for(const k of ['0N','3S']){
      // Side left is always red or unknown on this artificial clock.
      for(const b of state.bins[k])assert.equal(b.moves[1].served,0);
    }
  }
  const zeroRun=control.makeRun(net,profile).advance(2);
  const p=simulatedPeriod(zeroRun);
  const before=baseline(net,profile)(p,2);
  const decision=evaluate(before,end,p,2,2);
  assert.equal(decision.side[1].approaches,13);assert.equal(decision.main[1].approaches,14);
  assert.equal(decision.metrics.east.n,6);assert.equal(decision.metrics.west.n,6);
  assert.equal(decision.common.east.n,6);
  assert.equal(before.audit.phaseHash,end.audit.phaseHash);
  assert.equal(before.audit.initial,end.audit.initial);
  assert.deepEqual(before.audit.originInitial,end.audit.originInitial);
  assert.equal(before.audit.entered,end.audit.entered);
  assert.notEqual(before.audit.stateHash,end.audit.stateHash);
  const a=snapshot(before,end,p,1,2);
  identical(a,JSON.parse(JSON.stringify(a)));
  assert.throws(()=>identical(a,{...a,trial:'different'}));
  const bad=structuredClone(end);bad.ledger['1W'][1][0].initial+=.01;
  assert.throws(()=>audit(bad,2));
});
test('future phase, demand and boundary profile changes cannot affect an earlier model state',()=>{
  const {net,profile}=fixture();
  const first=makeRun(net,profile,weights).advance(1);
  profile.fill(.12,300);
  net.sites[6].approaches.E.rate.fill(.12,1);
  net.sites[0].approaches.W.rate.fill(1.2,1);
  net.sites[3].replay=net.sites[3].replay.slice(0,3*net.sites[3].template.runs.length).concat([[3300,'????????']]);
  assert.deepEqual(makeRun(net,profile,weights).advance(1),first);
  profile[0]+=.2;
  assert.throws(()=>makeRun(net,profile,weights).advance(1));
  const invalid=structuredClone(net);invalid.sites[0].replay.pop();
  assert.throws(()=>makeRun(invalid,profile,weights));
});
test('chain refuses missing parents, repeated publications, broken ancestry and source changes',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'graph-study-'));
  const files=['freeze','train','validate'].map(key=>path.join(dir,'graph-'+key+'.json'));
  t.after(()=>{for(const f of files)if(fs.existsSync(f))fs.unlinkSync(f);fs.rmdirSync(dir);});
  const source={sample:'control'};
  assert.throws(()=>validateChain(dir,source,'train'));
  assert.throws(()=>seal(files[0],{number:NaN}));
  const f=seal(files[0],{stage:'freeze',parents:{},source});
  assert.throws(()=>seal(files[0],{stage:'freeze',parents:{},source}));
  assert.throws(()=>validateChain(dir,{sample:'changed'},'train'));
  assert.deepEqual(read(files[0]),f);
  const x=seal(files[1],{stage:'train',parents:{freeze:f.hash}});
  assert.deepEqual(validateChain(dir,source,'validate').parents,{freeze:f.hash,train:x.hash});
  seal(files[2],{stage:'validate',parents:{train:x.hash}});
  assert.throws(()=>validateChain(dir,source,'diagnostic'));
  fs.writeFileSync(files[1],JSON.stringify({...x,hash:'corrupt'}));
  assert.throws(()=>read(files[1]));
});
test('zero coefficients exactly match the sealed timed solver on the training prefix',{
  skip:!Object.values(paths).every(f=>fs.existsSync(path.join(root,f)))
},()=>{
  const {net,profile,p}=prepareNovember(),first=prefix(p,4);
  assert.equal(first.rows.length,56);
  assert.equal(first.density.timed.length,4);
  const a=baseline(net,profile)(first,4);
  const b=makeRun(net,profile,zero).advance(4);
  audit(b,4);identical(a,b);
  assert.equal(a.audit.ordering.links,16);
  assert.equal(a.audit.ordering.mass,0);
  assert.equal(a.audit.ordering.changed,0);
  const m=evaluate(a,b,first,1,4).metrics;
  assert.deepEqual([m.east.n,m.west.n,m.delay.n],[12,15,35]);
  assert.deepEqual(m.fails,['corridor delay did not fall']);
  assert.throws(()=>evaluate(a,b,p,1,4));
  const src=provenance();
  for(const k of ['graph_sort','graph_study','graph_fit','graph_solver','shared_study'])
    assert.ok(src.files['scripts/sr436_'+k+'.cjs']);
});
