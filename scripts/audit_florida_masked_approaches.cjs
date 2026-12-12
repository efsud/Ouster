'use strict';
// Only the aggregate comparison leaves the local recording directory.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {endpoint,motion,curve} = require('../dashboard/static/uncertain-connections.js');
const {mouthRanges,gapAccess} = require('../dashboard/static/florida-access.js');
const {crossing} = require('./florida_hour_kpis.cjs');
const {readVerified} = require('./audit_florida_shape_controls.cjs');
const inventory = require('../dashboard/static/sr436-access.json');
const vehicle = new Set(['1','2','3','4','5','6','7','8','9','15']);
const gates = [-85,-70,-10,5];
const tick = 0.005; // Stored plot times are rounded to the nearest centisecond.

function crossingIndex(x,g){
  let found=-1;
  for(let i=1;i<x.length;i++){
    if(x[i]<g && x[i-1]>=g)return -1;
    if(x[i-1]<g && x[i]>=g){
      if(found!==-1)return -1;
      found=i-1;
    }
  }
  return found;
}
function times(points,station,sign){
  const local=points.map(([t,x])=>[t,sign*(x-station)]);
  return [-70,-10].map(g=>{
    const i=crossingIndex(local.map(p=>p[1]),g);
    assert(i>=0,'Expected one forward model crossing');
    return crossing(local[i],local[i+1],g);
  });
}
function trial(track,station,sign,ranges,receiptGaps=[]){
  const points=track.points;
  const x=points.map(p=>sign*(p[1]-station));
  const [left,entry,stop,last]=gates.map(g=>crossingIndex(x,g));
  if(entry<0 || stop<=entry)return {reason:'noUniqueGatePair'};
  if(receiptGaps.some(([a,b])=>track.original_receipt_start<b && a<track.original_receipt_end))
    return {reason:'originalReceiptGap'};
  const right=last+1;
  if(left<0 || last<0 || !(left<entry && stop+1<right))return {reason:'insufficientMaskCoverage'};
  if(gapAccess(ranges,points[left][1],points[right][1])!=='clear')return {reason:'mappedAccessOrUnknown'};
  // Check continuity of the hidden reference independently of what the predictors see.
  for(let i=left+1;i<=right;i++){
    const dt=points[i][0]-points[i-1][0];
    if(!(dt>0 && dt<=1.5))return {reason:'discontinuousReference'};
  }
  const a=endpoint({points:points.slice(0,left+1)},true,false);
  const b=endpoint({points:points.slice(right)},false,false);
  if(!a||!b)return {reason:'insufficientVisibleFlanks'};
  if(b.t-a.t>180)return {reason:'durationLimit'};
  const m=motion(a,b,sign);
  if(!m)return {reason:'infeasibleCubic'};
  const predicted=times(curve(a,b,sign,m),station,sign);
  const constant=times([[a.t,a.x],[b.t,b.x]],station,sign);
  const bracket=i=>[points[i][0]-tick,points[i+1][0]+tick];
  return {reason:'scored',reference:[bracket(entry),bracket(stop)],predicted,constant};
}
function error(t,[lo,hi]){return Math.max(0,lo-t,t-hi);}
function add(row,name,reference,baseline,control){
  const g=row[name]??={n:0,referenceWidthSumS:0,cubicErrorSumS:0,constantErrorSumS:0,cubicInside:0,constantInside:0,
    cubicCloser:0,constantCloser:0,tie:0};
  const b=error(baseline,reference),c=error(control,reference);
  g.n++;g.referenceWidthSumS+=reference[1]-reference[0];g.cubicErrorSumS+=b;g.constantErrorSumS+=c;g.cubicInside+=Number(b===0);g.constantInside+=Number(c===0);
  g[Math.abs(b-c)<1e-8?'tie':b<c?'cubicCloser':'constantCloser']++;
}
function evaluateSite(station,sign,tracks,ranges,receiptGaps=[]){
  const row={straightFragments:0,decisions:{}};
  const count=reason=>{row.decisions[reason]=(row.decisions[reason]||0)+1;};
  const groups=new Map();
  for(const tr of tracks){
    const dir=sign===1?'eastbound':'westbound';
    if(tr.method||tr.stationary_context||tr.direction!==dir||!vehicle.has(String(tr.class_type)))continue;
    const m=tr.movement;
    if(m?.turn!=='straight'||m.incoming_direction!==dir||m.outgoing_direction!==dir||
       m.can_match_previous!==true||m.can_match_next!==true)continue;
    row.straightFragments++;
    if(!tr.source_key||tr.source_key.length<2){count('missingIdentity');continue;}
    const result=trial(tr,station,sign,ranges,receiptGaps);
    if(result.reason==='noUniqueGatePair'){count(result.reason);continue;}
    // If an ID supplies more than one apparent passage, choosing the easier one biases the comparison.
    const k=JSON.stringify(tr.source_key.slice(0,2));
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(result);
  }
  for(const group of groups.values()){
    if(group.length>1){for(const item of group)count('repeatedPassageId');continue;}
    const [r]=group;
    count(r.reason);
    if(r.reason!=='scored')continue;
    const [en,st]=r.reference;
    const [be,bs]=r.predicted,[ce,cs]=r.constant;
    add(row,'entry',en,be,ce);add(row,'stop',st,bs,cs);
    add(row,'duration',[st[0]-en[1],st[1]-en[0]],bs-be,cs-ce);
  }
  assert.equal(Object.values(row.decisions).reduce((a,b)=>a+b,0),row.straightFragments);
  return row;
}
function replay(root){
  const dirs=['data/frozen/florida/20261113T140000Z','data/frozen/florida/20261113T230000Z',
    'data/reconstruction/approach-reference/20261210T205000Z'];
  const peaks=readVerified(path.join(root,'docs/validation/florida-raw-flanks.json')).data.runs;
  const runs=dirs.map((dir,i)=>{
    const archive=readVerified(path.join(root,dir,'manifest.json'));
    const info=archive.data;
    const expected=i<2?peaks[i].hashes.snapshot:'3aaa233b1a2f53a87e7ae9d407edb30ae7a5a600ac5d1970c3a06590512390ea';
    assert.equal(info.checksums['snapshot.json'],expected);
    const {data:s,sha256}=readVerified(path.join(root,dir,'snapshot.json'),expected);
    if(i<2){assert.equal(s.start,peaks[i].start);assert.equal(s.end,peaks[i].end);}
    else {
      assert.equal(info.checksums['raw.sqlite3'],'19f26e834b59a493a8a445d104d4ceb1ee9580b07f4482a0d3a5c77ae8febf5d');
      assert(info.previousEnd<s.start);assert.equal(s.end-s.start,600);
    }
    assert.equal(s.sites.length,7);
    const byId=new Map(s.sites.map(a=>[a.id,a]));
    const rows=[];
    for(let j=1;j<inventory.sites.length;j++)for(const sign of [1,-1]){
      const [west,east]=inventory.sites.slice(j-1,j+1).map(id=>byId.get(id));
      const [up,down]=sign===1?[west,east]:[east,west], direction=sign===1?'eastbound':'westbound';
      const ranges=mouthRanges(s,inventory,up,down,direction);
      const gaps=down.receipt_gaps.map(([a,b])=>[s.start+a,s.start+b]);
      rows.push({from:up.id,to:down.id,direction,...evaluateSite(down.station_m,sign,down.tracks,ranges,gaps)});
    }
    assert.equal(rows.length,12);
    return {start:s.start,end:s.end,clock:s.time_basis,manifestSha256:archive.sha256,snapshotSha256:sha256,
      ...(i===2?{rawSha256:info.checksums['raw.sqlite3'],reception:info.sites}:{}),rows};
  });
  assert(runs.every((r,i)=>!i||runs[i-1].end<=r.start));
  return {method:'masked_local_60m_approach_timing_v1',runs};
}
if(require.main===module){
  const result=replay(path.resolve(__dirname,'..'));
  fs.writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
}
module.exports={trial,evaluateSite,crossingIndex,error};
