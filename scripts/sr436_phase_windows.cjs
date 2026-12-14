/* Verification from the two saved phase comparisons only. No simulation. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {network,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const {analyze,stocks}=require('../dashboard/static/florida-phase-windows.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const mapFile=path.join(root,'dashboard/static/florida-simulation-phase-study.local.json');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sum=(rows,f)=>rows.reduce((n,r)=>n+f(r),0);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6);

function approach(rows,side,local,capacity){
  const end=stocks(rows,side);
  assert.ok(end.every(n=>n<=capacity+1e-6));
  const flow=sum(rows,r=>r[side].count),trips=sum(rows,r=>r[side].trips);
  near(flow,local.volume);near(trips,local.eligibleTrips);
  if(trips>0)near(sum(rows,r=>r[side].delaySeconds)/trips,local.control);
  near(flow-trips,end.at(-1));
  return {flow,trips,end};
}

function ledger(run,side,mesh){
  const {audit:a,local}=run[side];
  near(a.initial+a.entered-a.exited,a.final);
  near(sum(Object.values(local),v=>v.backlog),a.originBacklog);
  assert.ok(a.massResidual<1e-5&&a.originBacklog>=0&&a.final>=a.originBacklog);
  const items=mesh.approaches.map(arm=>{
    const backlog=local[arm.key].backlog;
    assert.ok(backlog>=-1e-6);
    if(!arm.main)return {key:arm.key,direction:'side',backlog};
    const direction=arm.arm==='W'?'eastbound':'westbound';
    const rows=run.rows.filter(r=>r.i===arm.i&&r.direction===direction);
    const capacity=sum(arm.inside,id=>mesh.cells[id].storage);
    return {key:arm.key,direction,backlog,capacity,...approach(rows,side,local[arm.key],capacity)};
  });
  const parts={};
  for(const direction of ['eastbound','westbound','side']){
    const all=items.filter(r=>r.direction===direction);
    const v=parts[direction]={backlog:sum(all,r=>r.backlog)};
    if(direction==='side')continue;
    assert.equal(all.length,7);
    v.entered=sum(all,r=>r.flow);v.completed=sum(all,r=>r.trips);
    v.remaining=sum(all,r=>r.end.at(-1));
  }
  near(sum(Object.values(parts),r=>r.backlog),a.originBacklog);
  const tagged=parts.eastbound.remaining+parts.westbound.remaining;
  const onRoad=a.final-a.originBacklog;
  assert.ok(tagged<=onRoad+1e-6);
  return {initial:a.initial,arrived:a.entered,left:a.exited,onRoad,backlog:a.originBacklog,tagged,parts,items};
}

function review(run,mesh){
  const {rows,summary,start}=run;
  const keys=new Set();
  for(const r of rows){
    keys.add([r.i,r.direction,r.bin].join('|'));
    near(r.start,start+300*(r.bin-1));
    for(const side of ['before','after']){
      const x=r[side];
      if(x.trips<1)assert.equal(x.delay,null);
      else near(x.delay,x.delaySeconds/x.trips);
      for(const k of ['delay','count']){
        const e=r.errors[k],reasons=e[side+'Reasons'];
        assert.equal(reasons.includes('no simulated value'),!Number.isFinite(x[k]));
        if(reasons.length){assert.equal(e[side],null);continue;}
        if(k==='delay')assert.ok(r.observed.n>=15);
        else assert.equal(r.boundary,false);
        assert.ok(Number.isFinite(r.observed[k]));
        near(e[side],x[k]-r.observed[k]);
      }
    }
  }
  assert.equal(keys.size,168);assert.equal(rows.length,168);
  const result=analyze(rows);
  for(const [key,field] of [['delay','delay'],['eb','east'],['wb','west']]){
    for(const v of ['n','before','after','gain','loss','change'])near(result.hour[key][v],summary[field][v]);
    for(const v of ['n','gain','loss','totalChange'])near(sum(result.windows,t=>t[key][v]),result.hour[key][v]);
  }
  for(const v of ['n','totalChange'])near(result.sparse[v]+result.enough[v],result.hour.delay[v]);
  assert.equal(result.hour.passes,summary.passes);
  const before=ledger(run,'before',mesh),after=ledger(run,'after',mesh);
  near(before.initial,after.initial);near(before.arrived,after.arrived);
  return {...result,before,after};
}

function audit(){
  checkLock();
  assert.equal(warmup,600);
  const bytes=fs.readFileSync(mapFile),map=JSON.parse(bytes);
  const mesh=network({sites:map.geometry},map.physics);
  const output={version:1,mapHash:hash(bytes),days:{}};
  for(const day of ['nov','dec8']){
    const data=fs.readFileSync(path.join(folder,day+'-retained.json')),run=JSON.parse(data);
    assert.equal(run.day,day);assert.equal(run.start,map.periods[day].start);
    assert.deepEqual(run.rows,map.periods[day].rows);assert.deepEqual(run.summary,map.periods[day].summary);
    output.days[day]={sourceHash:hash(data),...review(run,mesh)};
  }
  return output;
}
if(require.main===module)console.log(JSON.stringify(audit()));
module.exports={audit,review,approach};
