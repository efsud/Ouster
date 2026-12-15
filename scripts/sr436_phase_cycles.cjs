/* Check the sensitivity of the November interval audit to the source cycle.
 * Every reference is an actual reported onset. No phase or CTM inputs are written. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {compress,sequence}=require('./sr436_phase_budget.cjs');
const {slots,enumerate,summary}=require('./sr436_phase_slots.cjs');
const {inspect}=require('../dashboard/static/florida-phase-budget.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const digest=b=>createHash('sha256').update(b).digest('hex');
const expand=runs=>runs.flatMap(([n,s])=>Array(n).fill(s));
const overlap=(a,b)=>a.lo<b.hi&&b.lo<a.hi;

// Keep origins separate until after pairing consecutive rises on each channel.
function intervals(ticks){
  const all=new Map();
  for(const p of [2,6]){
    let lo;
    for(let hi=1;hi<ticks.length;hi++){
      if(ticks[hi][p-1]!=='G'||!'RY'.includes(ticks[hi-1][p-1]))continue;
      if(hi-lo>=40&&hi-lo<=360){
        const key=lo+'-'+hi;
        if(!all.has(key))all.set(key,{lo,hi,refs:[]});
        all.get(key).refs.push(p);
      }
      lo=hi;
    }
  }
  return [...all.values()].sort((a,b)=>a.lo-b.lo||a.hi-b.hi);
}

// Earliest finish first maximizes the number of disjoint half-open intervals.
// The final onset is context only. No extra transfer second belongs to it.
function disjoint(rows){
  const selected=[];
  for(const r of [...rows].sort((a,b)=>a.hi-b.hi||a.lo-b.lo)){
    if(!selected.length||r.lo>=selected.at(-1).hi)selected.push(r);
  }
  return selected;
}

function screen(states,next){
  assert.match(next,/^[RGY?]{8}$/);
  const info=inspect(states),invalid=sequence(states),first=states[0];
  const mismatch=[],unknown=[];
  for(let i=0;i<8;i++){
    if(next[i]==='?'||first[i]==='?')unknown.push(i+1);
    else if(next[i]!==first[i])mismatch.push(i+1);
  }
  const through=[1,5].every(j=>next[j]!=='?'&&states.every(s=>s[j]!=='?'));
  const single=through&&[1,5].every(j=>states.filter((s,t)=>
    s[j]==='G'&&states.at(t-1)[j]==='R').length===1);
  const clean=invalid.length===0&&!info.throughConflict;
  const complete=clean&&single&&!info.incomplete&&!mismatch.length&&!unknown.length;
  return {inside:invalid.filter(r=>!r.wrap).length,wrap:invalid.filter(r=>r.wrap).length,
    conflict:info.throughConflict,missing:info.incomplete,mismatch,unknown,through,single,clean,complete};
}

function audit(ticks,r,template,links=[]){
  const states=ticks.slice(r.lo,r.hi),quality=screen(states,ticks[r.hi]);
  const source={lo:template.anchor,hi:template.anchor+template.cycle};
  const selected=source.lo===r.lo&&source.hi===r.hi;
  const row={...r,selected,outside:!overlap(r,source),...quality};
  const runs=compress(states);
  if(selected)assert.deepEqual(runs,template.runs);
  const main=slots(runs,'main'),side=slots(runs,'side');
  // The zero-edit clock expects valid indices. enumerate tests every pair.
  let pairs=[];
  if(quality.clean&&main.length&&side.length){
    const clock=selected?template:{runs,anchor:r.lo,cycle:r.hi-r.lo,main:main[0].idx,side:side[0].idx};
    pairs=enumerate(clock,links);
  }
  const s=summary(pairs);
  return {...row,pairs:s.eligible.pairs,edits:s.eligible.edits,exact:s.exact.edits,
    both:s.both,linked:s.sensitive,pass:pairs.filter(p=>p.uniform&&p.red).map(p=>({
      main:p.main.idx,side:p.side.idx,lower:p.min,upper:p.max,equal:p.equalDelta}))};
}
function counts(rows){
  const n=fn=>disjoint(rows.filter(fn)).length;
  return {windows:rows.length,separate:disjoint(rows).length,
    toMain:n(r=>r.both.positive>0),toSide:n(r=>r.both.negative<0),
    either:n(r=>r.both.edits>0),bidirectional:n(r=>r.both.positive>0&&r.both.negative<0),
    linkedMain:n(r=>r.linked.positive>0),linkedSide:n(r=>r.linked.negative<0)};
}
function aggregate(rows){
  const levels={all:r=>true,clean:r=>r.clean,eligible:r=>r.pairs>0,
    continuous:r=>r.clean&&r.single&&!r.mismatch.length,complete:r=>r.complete};
  return Object.fromEntries(Object.entries(levels).map(([k,fn])=>{
    const group=rows.filter(fn);
    return [k,{...counts(group),outside:counts(group.filter(r=>r.outside))}];
  }));
}

function analyze(){
  checkLock();
  const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name+'.json')));
  const file=path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-net.json');
  const bytes=fs.readFileSync(file),net=JSON.parse(bytes),source=digest(bytes);
  const checks=read('nov-template-checks'),baseline=read('nov-green-slots'),retained=read('nov-retained');
  for(const f of [checks,baseline,retained])assert.equal(f.start,net.start);
  assert.equal(checks.source,source);assert.equal(baseline.source,source);assert.equal(net.sites.length,7);
  const rows=net.sites.map((site,i)=>{
    const b=baseline.rows[i],c=checks.rows[i];
    assert.equal(b.name,site.name);assert.equal(c.name,site.name);
    assert.deepEqual(site.replay,retained.originalSignals[i]);
    const ticks=expand(site.replay);assert.equal(ticks.length,3600);
    const windows=intervals(ticks).map(w=>audit(ticks,w,site.template,b.links));
    const selected=windows.filter(r=>r.selected);assert.equal(selected.length,1);
    const r=selected[0];
    assert.deepEqual(r.refs,c.refs);assert.deepEqual(r.both,b.totals.both);
    assert.deepEqual(r.linked,b.totals.sensitive);assert.equal(r.pairs,b.totals.eligible.pairs);
    assert.equal(r.edits,b.totals.eligible.edits);assert.equal(r.exact,b.totals.exact.edits);
    return {i,name:site.name,links:b.links,windows,totals:aggregate(windows)};
  });
  return {version:1,start:net.start,source,clockHash:digest(JSON.stringify(retained.originalSignals)),rows};
}
// Collapse repetitions of the same recorded intervals under different anchors.
// Bounds describe one pair at a time. They must never be added together.
function uniquePairs(windows,ticks){
  const pairs=new Map();
  for(const r of windows.filter(v=>v.pass.length)){
    const runs=compress(ticks.slice(r.lo,r.hi));
    const run=i=>[r.lo+runs.slice(0,i).reduce((s,[n])=>s+n,0),runs[i][0]];
    for(const p of r.pass){
      const main=run(p.main),side=run(p.side),key=[...main,...side].join('/');
      if(!pairs.has(key))pairs.set(key,{main,side,toMain:p.upper,toSide:-p.lower,origins:[]});
      const v=pairs.get(key);
      assert.equal(v.toMain,p.upper);assert.equal(v.toSide,-p.lower);
      v.origins.push({lo:r.lo,hi:r.hi,refs:r.refs,missing:r.missing,mismatch:r.mismatch,
        continuous:r.single&&!r.mismatch.length,outside:r.outside});
    }
  }
  return [...pairs.values()];
}
function compact(report,clocks){
  assert.equal(report.clockHash,digest(JSON.stringify(clocks)));
  const rows=report.rows.map(({name,i,totals,windows})=>({
    name,i,windows:totals.all.windows,separate:totals.eligible.separate,
    fullyKnown:totals.complete.separate,toMain:totals.eligible.toMain,toSide:totals.eligible.toSide,
    outsideMain:totals.continuous.outside.toMain,outsideSide:totals.continuous.outside.toSide,
    pairs:uniquePairs(windows,expand(clocks[i]))
  }));
  return {version:1,start:report.start,clockHash:report.clockHash,rows};
}
function publish(report){
  const dir=path.join(root,'dashboard/static');
  const local=k=>path.join(dir,'florida-simulation-phase-'+k+'.local.json');
  const map=JSON.parse(fs.readFileSync(local('study'))).periods.nov;
  const slots=JSON.parse(fs.readFileSync(local('slots')));
  assert.equal(map.start,report.start);assert.equal(slots.start,report.start);
  assert.equal(slots.clockHash,report.clockHash);
  save(local('cycles'),compact(report,map.evidence.map(s=>s.prior)));
}
function save(file,report){
  const bytes=JSON.stringify(report);
  if(fs.existsSync(file))assert.equal(digest(fs.readFileSync(file)),digest(bytes));
  else fs.writeFileSync(file,bytes,{mode:0o600,flag:'wx'});
}
if(require.main===module){
  const report=analyze();
  save(path.join(folder,'nov-source-cycles.json'),report);
  if(process.argv.includes('--publish'))publish(report);
  for(const r of report.rows){
    const rows=Object.entries(r.totals).map(([k,x])=>[k,x.windows,x.separate,x.toMain,x.toSide,
      x.bidirectional,x.outside.separate,x.outside.toMain,x.outside.toSide].join('/'));
    console.log(r.name,rows.join(' '));
  }
}
module.exports={intervals,disjoint,screen,audit,counts,aggregate,analyze,uniquePairs,compact};
