'use strict';

// Offline replay. Only aggregate counters are written outside the private working directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const {processRun} = require('./check_florida_edge_ownership.cjs');

function identity(approach,id) { return JSON.stringify([approach,id]); }
function targetSite(r) { return r.block.split('|')[r.side==='departure'?0:1]; }
function referenceId(r) { return identity(targetSite(r)+'|'+r.direction,r.key.join('|')); }
function inc(obj,key) { obj[key]=(obj[key]||0)+1; }

class Trace {
  constructor(refs,snapshot) {
    this.byId = new Map();
    this.selectedTrips = new Map();
    this.edges = new WeakMap();
    this.changed = new WeakMap();
    this.start=snapshot.start;
    const sites=new Map(snapshot.sites.map(s=>[s.id,s]));
    for(const r of refs){
      const parent=sites.get(targetSite(r)).tracks[r.indices[r.side==='departure'?0:1]];
      assert.deepEqual(parent.source_key.slice(0,2),r.key);
      r.parent=parent;
      const k=referenceId(r);
      if(!this.byId.has(k))this.byId.set(k,[]);
      this.byId.get(k).push(r);
    }
  }
  indexNetwork(net) {
    for(const [a,edge] of net.next){
      this.edges.set(edge.path,{kind:edge.kind,block:edge.sites.join('|'),
        indices:[net.nodes[a].sourceIndex,net.nodes[edge.b].sourceIndex]});
    }
  }
  wants(approach,id) {return this.byId.has(identity(approach,id));}
  selected(approach,id,event,local,entry,stop) {
    this.selectedTrips.set(identity(approach,id),{event,local,entry,stop});
  }
  source(gate,r) {
    const p=gate.part.p;
    if(gate.part.obs)return p===r.parent?'observedParent':'otherObservedFragment';
    const edge=this.edges.get(p);
    assert(edge,'Every estimated segment must belong to an admitted edge');
    const same=edge.kind==='Adjacent hypotheses' && edge.block===r.block &&
      edge.indices.every((n,i)=>n===r.indices[i]);
    if(!same)return 'otherEstimate/'+edge.kind;

    const [u,v]=p.points.slice(gate.index-1,gate.index+1).map(point=>point[0]);
    const mid=(p.points[0][0]+p.points.at(-1)[0])/2;
    const half=v<=mid?'departure':u>=mid?'arrival':null;
    const edit=this.changed.get(p)?.[half];
    if(edit){
      const [lo,hi]=[p.points.at(half==='departure'?0:-1)[0],edit.fit[0]].sort((a,b)=>a-b);
      if(lo<=u && v<=hi)return 'sameLinkMeasuredExtension';
    }
    return half===null?'sameLinkMidpointSegment':half===r.side?'sameLinkNearHalfEstimate':'sameLinkFarHalfEstimate';
  }
  get(r) {
    const key=referenceId(r);
    if(this.byId.get(key).length!==1)return {reason:'multipleRawTripsForId'};
    const choice=this.selectedTrips.get(key);
    if(!choice)return {reason:'noSelectedArrival'};
    if(!choice.local.some(part=>part.p===r.parent))return {reason:'differentFragmentChain'};
    const {ent,arrival}=choice.event;
    if(ent===null||arrival===null||ent>arrival)return {reason:'incompleteOrReversed'};
    assert(choice.entry && choice.stop);
    return {entry:ent,stop:arrival,duration:arrival-ent,entrySource:this.source(choice.entry,r),
      stopSource:this.source(choice.stop,r)};
  }
}

// A signed residual is zero inside the two-frame interval, negative early, positive late.
function residual(t,[lo,hi]) {return t<lo?t-lo:t>hi?t-hi:0;}
function addTiming(group,name,prediction,bracket) {
  const out=group[name]??={n:0,early:0,inside:0,late:0,absoluteErrorSumS:0,signedErrorSumS:0};
  const value=residual(prediction,bracket);
  out.n++; out.absoluteErrorSumS+=Math.abs(value); out.signedErrorSumS+=value;
  inc(out,value<0?'early':value>0?'late':'inside');
  if(name==='duration'){
    out.predictedTravelTimeSumS=(out.predictedTravelTimeSumS||0)+prediction;
  }else{
    const bin=Math.floor(bracket[0]/300);
    inc(out,bin!==Math.floor(bracket[1]/300)?'observedBinUncertain':
      Math.floor(prediction/300)===bin?'sameFiveMinuteBin':'differentFiveMinuteBin');
  }
  return Math.abs(value);
}
function summarize(row,r,before,after){
  const duration=[r.stop[0]-r.entry[1],r.stop[1]-r.entry[0]];
  assert(duration[0]>=0 && duration[1]>=duration[0]);
  row.trips++;
  row.rawTravelTimeLowerSumS+=duration[0];
  row.rawTravelTimeUpperSumS+=duration[1];
  const errors=[];
  for(const [i,[label,p]] of [['baseline',before],['candidate',after]].entries()){
    const g=row[label];
    inc(g.coverage,p.reason||'completed');
    if(r.isolated[i]!==null)inc(g.coverage,'completedOnIsolatedHalf');
    if(p.reason)continue;
    if(r.isolated[i]===null)inc(g.coverage,'recoveredByFullChain');
    inc(g.sources,p.entrySource+' + '+p.stopSource);
    addTiming(g,'entry',p.entry,r.entry);
    addTiming(g,'stop',p.stop,r.stop);
    errors[i]=addTiming(g,'duration',p.duration,duration);
  }
  if(errors[0]!==undefined && errors[1]!==undefined){
    const g=row.paired;
    g.n++;g.originalErrorSumS+=errors[0];g.adjustedErrorSumS+=errors[1];
    const diff=errors[1]-errors[0];
    const outcome=Math.abs(diff)<1e-8?'same':diff<0?'improved':'worsened';
    inc(g,outcome);
    const measured=r.isolated.map(Number.isFinite);
    const cohort=measured[0]===measured[1]?(measured[0]?'alreadyScored':'newlyScored'):'mixedAvailability';
    const subset=g[cohort]??={n:0,originalErrorSumS:0,adjustedErrorSumS:0};
    subset.n++;subset.originalErrorSumS+=errors[0];subset.adjustedErrorSumS+=errors[1];
    inc(subset,outcome);
  }
}

function makeRows(holdout){
  const rows=new Map();
  for(const p of holdout.rows){
    const key=[p.period,p.block,p.direction].join('/');
    if(!rows.has(key))rows.set(key,{period:p.period,block:p.block,direction:p.direction,eligibleEnds:0,
      expectedTrips:0,trips:0,rawTravelTimeLowerSumS:0,rawTravelTimeUpperSumS:0,
      baseline:{coverage:{},sources:{}},candidate:{coverage:{},sources:{}},
      paired:{n:0,originalErrorSumS:0,adjustedErrorSumS:0}});
    rows.get(key).eligibleEnds+=p.coverage.eligibleEnds;
    rows.get(key).expectedTrips+=p.traversal?.references||0;
  }
  return rows;
}

function replay(root,folder,output){
  const validation=path.join(root,'docs/validation');
  const withheld=readVerified(path.join(validation,'florida-withheld-gates.json'));
  const ownership=readVerified(path.join(validation,'florida-edge-ownership.json'),withheld.data.ownershipReportSha256);
  const ids=['20261113T140000Z','20261113T230000Z','20261124T194525Z','20261210T203920Z'];
  const runs=[];
  for(const [i,id] of ids.entries()){
    const dir=path.join(root,i===3?'data/reconstruction/flank-reference':'data/frozen/florida',id);
    const previous=ownership.data.runs[i], holdout=withheld.data.runs[i];
    const s=readVerified(path.join(dir,'snapshot.json'),previous.snapshotSha256).data;
    const layers=readVerified(path.join(dir,'reconstruction.json'),previous.layersSha256).data;
    assert.equal(s.start,holdout.start);
    assert.equal(s.end,holdout.end);
    const records=JSON.parse(fs.readFileSync(path.join(folder,id+'.local.json')));
    const refs=JSON.parse(fs.readFileSync(path.join(folder,s.start+'.trips.local.json')));
    const traces={baseline:new Trace(refs,s),candidate:new Trace(refs,s)};
    const replayed=processRun(s,layers,records,traces);
    const {snapshotSha256,layersSha256,...expected}=previous;
    assert.deepEqual(replayed,expected,'Original sample ownership and production entry replay must reproduce');
    const rows=makeRows(holdout);
    for(const ref of refs){
      const row=rows.get([ref.period,ref.block,ref.direction].join('/'));
      summarize(row,ref,traces.baseline.get(ref),traces.candidate.get(ref));
    }
    assert.equal(new Set([...rows.values()].map(r=>r.block)).size,12);
    for(const row of rows.values())assert.equal(row.expectedTrips,row.trips);
    runs.push({start:s.start,end:s.end,clock:holdout.clock,snapshotSha256,layersSha256,rows:[...rows.values()]});
  }
  fs.writeFileSync(output,JSON.stringify({method:'full_kpi_chain_heldout_traversals_v1',
    withheldReportSha256:withheld.sha256,ownershipReportSha256:ownership.sha256,runs},null,2)+'\n',{flag:'wx'});
}
if(require.main===module)replay(...process.argv.slice(2));
module.exports={Trace,summarize,residual};
