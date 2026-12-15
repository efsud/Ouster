/* Audit exogenous phase coverage in existing clocks. No fit, signal
 * editing, schedule search or simulation. All observations stay local. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {root,prepareNovember,paths,load}=require('./sr436_plaza_trace.cjs');
const graph=require('./sr436_graph_study.cjs');
const sandbox=require('./sr436_sandbox_study.cjs');
const {files}=require('./sr436_sandbox_clock.cjs');
const {intervals,screen,disjoint}=require('./sr436_phase_cycles.cjs');
const {checkRun}=require('./sr436_sandbox_env.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {inspect}=require('../dashboard/static/florida-phase-budget.js');
const view=require('../dashboard/static/florida-service-coverage.js');
const target=path.join(root,'dashboard/static/florida-simulation-service-coverage.local.json');
const expand=r=>r.flatMap(([n,s])=>Array(n).fill(s));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
const unique=xs=>[...new Set(xs)].sort((a,b)=>a-b);
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-6);
const armCodes=['W','E','N','S'];

function activePhases(arms){
  const used=arms.filter(a=>a.modeled).flatMap(a=>a.counts.flatMap((n,i)=>n>0?[a.phases[i]]:[]));
  assert.ok(used.length&&used.every(x=>Number.isInteger(x)&&x>=1&&x<=8));
  return unique(used);
}
function coverage(states,active){
  const p=inspect(states).phases;
  return {noGreen:active.filter(id=>p[id-1].green===0),
    incomplete:active.filter(id=>p[id-1].unknown>0),
    incompleteSeconds:states.filter(s=>active.some(id=>s[id-1]==='?')).length};
}
function summarize(windows){
  const results={};
  for(const [id,condition] of Object.entries({
    all:()=>true,eligible:w=>w.eligible,green:w=>w.eligible&&!w.noGreen.length,
    complete:w=>w.eligible&&!w.noGreen.length&&!w.incomplete.length,
    seam:w=>w.eligible&&!w.noGreen.length&&!w.incomplete.length&&!w.unknownAtEnd.length
  })){
    const rows=windows.filter(condition);
    results[id]={count:rows.length,disjoint:disjoint(rows).length};
  }
  return results;
}
function analyze(ticks,active,template,expected){
  const windows=intervals(ticks).map(({lo,hi,refs},i)=>{
    const segment=ticks.slice(lo,hi),next=ticks[hi],quality=screen(segment,next);
    if(expected){
      const original=expected[i];
      for(const [name,v] of Object.entries({lo,hi,refs,...quality}))assert.deepEqual(v,original[name]);
    }
    const eligible=quality.clean&&quality.single&&!quality.mismatch.length;
    return {lo,hi,eligible,unknownAtEnd:active.filter(p=>next[p-1]==='?'),...coverage(segment,active)};
  });
  if(expected)assert.equal(windows.length,expected.length);
  const chosen=windows.filter(w=>w.lo===template.anchor&&w.hi-w.lo===template.cycle);
  assert.equal(chosen.length,1);
  assert.ok(chosen[0].eligible);
  const selected=chosen[0];
  const blocks={train:[],validation:[],later:[],straddling:[]};
  for(const row of windows){
    const key=row.hi<=1200?'train':row.lo>=1200&&row.hi<=1800?'validation':row.lo>=1800?'later':'straddling';
    blocks[key].push(row);
  }
  const counts=summarize(windows),parts=Object.fromEntries(Object.entries(blocks).map(([k,w])=>[k,summarize(w)]));
  for(const k of Object.keys(counts))assert.equal(counts[k].count,sum(Object.values(parts).map(x=>x[k].count)));
  return {counts,parts,selected:{cycle:template.cycle,noGreen:selected.noGreen,incomplete:selected.incomplete,
    unknownAtEnd:selected.unknownAtEnd,incompleteSeconds:selected.incompleteSeconds}};
}
function fromRun(run,arm,cells){
  const bins=run.bins[arm.key];
  assert.equal(bins.length,12);
  const groups=cells.filter(c=>c.approach===arm.key);
  assert.ok(groups.length);
  const capacity=sum(groups.map(c=>c.storage));
  const meanStock=sum(groups.map(c=>sum(run.density.map(b=>b[c.id]*c.lanes*c.dx/1000))))/12;
  near(meanStock,sum(bins.map(b=>b.vehicleSeconds))/3600);
  const measures={};
  for(const field of ['arrivals','served','entered','trips','delaySeconds','offered','heldBySupply','outsideS'])
    measures[field]=[0,1,2].map(i=>sum(bins.map(b=>b.moves[i][field])));
  measures.backlog=bins.at(-1).moves.map(m=>m.backlog);
  const trips=sum(measures.trips),backlog=sum(measures.backlog);
  const initial=run.audit.originInitial[arm.key];
  if(arm.external){
    assert.equal(arm.direct,true);
    near(initial+sum(measures.arrivals)-sum(measures.entered),backlog);
  }else near(initial+sum(measures.arrivals)+backlog,0);
  for(let i=0;i<3;i++)near(measures.offered[i],measures.served[i]+measures.heldBySupply[i]);
  return {measures,initial,capacity,meanStock,delay:trips>1e-6?sum(measures.delaySeconds)/trips:null,
    queue:sum(bins.map(b=>b.queueMean))/12};
}
function create(){
  const {prior:p}=sandbox.history(sandbox.folder,sandbox.provenance(),'diagnostic');
  const g=graph.validateChain(graph.folder,graph.provenance(),'diagnostic').chain.diagnostic;
  const {net}=prepareNovember(),{info}=p.freeze;
  const source=JSON.parse(fs.readFileSync(files.original));
  const record=load(paths.recording);
  assert.deepEqual(record.network,source);
  const calendar=JSON.parse(fs.readFileSync(files.cycles));
  const retained=g.before,report=p.diagnostic.timed,reference=report.rows[report.refs.reference];
  assert.ok(reference.plan.every(k=>k==='hold'));
  assert.equal(g.retained,'timed');
  assert.equal(retained.audit.ordering.mass,0);
  const repeat=reference.run;
  for(const x of [source,calendar,g])assert.equal(x.start,info.start);
  const nets=structuredClone(net);
  nets.sites.forEach((s,i)=>{
    const v=info.rows[i];s.template=v.template;s.replay=v.actions.find(a=>a.code==='hold').replay;
  });
  checkRun(net,retained);checkRun(nets,repeat);
  const {cells,approaches}=network(net,{arterialCapacityVph:2300});
  const sites=net.sites.map((s,i)=>{
    assert.equal(s.name,info.rows[i].name);
    const recorded=expand(source.sites[i].replay),replay=expand(s.replay),repeated=expand(nets.sites[i].replay);
    for(const [t,x] of recorded.entries())for(let p=0;p<8;p++){
      if(x[p]!=='?')assert.equal(x[p],replay[t][p],'Retained replay rewrites an observed indication');
    }
    const arms=armCodes.map(code=>{
      const original=source.sites[i].approaches[code],spec=s.approaches[code];
      assert.deepEqual(spec.phases,original.phases);
      // Only the clock comes from the original editor network. The calibrated
      // model uses the full classified movement sample on all four arms.
      assert.deepEqual(spec.turnCounts,record.movementCounts[i+code]);
      const match=approaches.find(a=>a.key===i+code);
      if(!match){
        assert.equal(sum(spec.turnCounts),0);
        return {code,counts:spec.turnCounts,modeled:false};
      }
      const before=fromRun(retained,match,cells),after=fromRun(repeat,match,cells);
      for(let m=0;m<3;m++)near(before.measures.arrivals[m],after.measures.arrivals[m]);
      return {code,modeled:true,external:match.external,phases:spec.phases,counts:spec.turnCounts,
        destinations:spec.destinations,shared:new Set(match.stop).size===1,retained:before,repeated:after};
    });
    const active=activePhases(arms),review=analyze(recorded,active,info.rows[i].template,calendar.rows[i].windows);
    assert.equal(review.counts.eligible.count,info.rows[i].eligible);
    const clocks={};
    for(const [k,seq] of Object.entries({recorded,retained:replay,repeated})){
      assert.equal(seq.length,3600);clocks[k]=inspect(seq).phases;
    }
    assert.deepEqual(coverage(repeated,active).noGreen,review.selected.noGreen);
    return {name:s.name,arms,active,clocks,review};
  });
  return view.verify({version:1,start:info.start,sites});
}
if(require.main===module){
  const out=create();
  for(const s of out.sites){
    console.log(s.name,'active',s.active.length,'unserved phases',s.review.selected.noGreen.length,
      ...Object.values(s.review.counts).map(n=>n.count+'/'+n.disjoint));
  }
  if(process.argv.includes('--publish')){
    const raw=JSON.stringify(out);
    if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===raw,'A different coverage file already exists');
    else{
      const part=target+'.'+process.pid+'.part';
      fs.writeFileSync(part,raw,{flag:'wx',mode:0o600});
      try{fs.linkSync(part,target);}finally{fs.unlinkSync(part);}
    }
  }
}
module.exports={coverage,summarize,analyze,activePhases,create,target};
