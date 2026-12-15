/* Offline scenario clocks. Nothing here can send commands, override a
 * single phase or turn a missing indication into a green observation. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {compress,protections,verifyEdit}=require('./sr436_phase_budget.cjs');
const {slots}=require('./sr436_phase_slots.cjs');
const {intervals,screen}=require('./sr436_phase_cycles.cjs');
const {inspect}=require('../dashboard/static/florida-phase-budget.js');
const {clock,floorGreen,warmup}=require('../dashboard/static/florida-simulation-engine.js');
const data=path.join(__dirname,'../data/mgctm');
const files={
  original:path.join(data,'validation-20261124-20261208T200100/nov24-net.json'),
  cycles:path.join(data,'phase-study-20261214/nov-source-cycles.json')
};
const sha=b=>createHash('sha256').update(b).digest('hex');
const expand=runs=>runs.flatMap(([n,s])=>Array(n).fill(s));
const duration=3600,step=5;
const array=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const ids=array(8,i=>i+1);
const mask=s=>s.replace(/[^?]/g,'.');
const at=(seq,anchor,t)=>seq[((t-anchor)%seq.length+seq.length)%seq.length];
const freeze=obj=>{
  if(obj!==null&&typeof obj==='object'){
    for(const v of Object.values(obj))freeze(v);
    Object.freeze(obj);
  }
  return obj;
};

// Report two different kinds of evidence. A matching green budget is
// weaker than coincident colors. Even perfect coincidence is not permission
// to fill a gap. Both constraints apply to the hypothetical green changes.
function relations(seq){
  const rises=[];
  for(let t=1;t<seq.length;t++)if(seq[t-1][1]==='R'&&seq[t][1]==='G')rises.push(t);
  const cycles=rises.slice(1).map((hi,k)=>seq.slice(rises[k],hi))
    .filter(s=>s.length>=40&&s.length<=360&&compress(s.map(x=>x[1])).map(x=>x[1]).join('')==='GYR');
  const equal=[],coincident=[];
  for(const p of ids)for(const q of ids.filter(x=>x>p)){
    const a=p-1,b=q-1;
    const both=seq.filter(s=>s[a]!=='?'&&s[b]!=='?');
    if(both.some(s=>s[a]==='G')&&both.every(s=>s[a]===s[b]))coincident.push([p,q]);
    const budgets=cycles.filter(c=>c.every(s=>s[a]!=='?'&&s[b]!=='?'))
      .map(c=>[a,b].map(j=>c.filter(s=>s[j]==='G').length)).filter(r=>r.every(Boolean));
    if(budgets.length&&budgets.every(([x,y])=>x===y))equal.push([p,q]);
  }
  return {equal,coincident};
}

// A pair must be safe throughout the intervening states, not just at
// the endpoints. Red must be explicit on every opposing channel.
function eligiblePairs(runs,links){
  const pairs=[];
  for(const m of slots(runs,'main'))for(const s of slots(runs,'side')){
    if(!m.allOpposingRed||!s.allOpposingRed)continue;
    const i=Math.min(m.idx,s.idx),j=Math.max(m.idx,s.idx);
    if(runs.slice(i,j+1).some(([,v])=>v.includes('?')))continue;
    if(!links.every(([p,q])=>[m,s].every(r=>r.green.includes(p)===r.green.includes(q))))continue;
    const signs=[-step,step].filter(k=>(k<0?m:s).length-step>=floorGreen);
    if(signs.length)pairs.push({main:m.idx,side:s.idx,signs});
  }
  return pairs;
}

// At t=0 clocks change from the common warm-up plan. Find any green
// spanning that join. Do not shorten one below its existing length or
// the floor, whichever is smaller. Check phase greens, not joint run IDs.
function joinGreens(seq,anchor,edit){
  const spans=[];
  for(const id of ids){
    const green=(s,t)=>at(s,anchor,t)[id-1]==='G';
    if(!green(seq,-1)||!green(seq,0))continue;
    let prior=0;
    while(prior<seq.length&&green(seq,-1-prior))prior++;
    const span=s=>{
      let n=0;
      while(n<seq.length&&green(s,n))n++;
      return prior+n;
    };
    if(prior<seq.length)spans.push({id,before:span(seq),after:span(edit)});
  }
  return spans;
}
function rotation(seq,anchor,offset){
  assert.ok(Math.abs(offset)===step);
  const f=t=>at(seq,anchor,t),edge=f(0);
  if(!edge.includes('G')||edge.includes('Y'))return null;
  // Keep the joint clock at the join and the cropped end. A rotation
  // can otherwise gain greens solely by moving gaps out of the hour.
  for(const boundary of [0,duration]){
    const start=boundary-Math.max(offset,0),end=boundary-Math.min(offset,0);
    for(let t=start-1;t<=end;t++)if(f(t)!==edge)return null;
  }
  const shifted=seq.map((_,t)=>at(seq,offset,t));
  const join=joinGreens(seq,anchor,shifted);
  if(join.some(r=>r.after<Math.min(r.before,floorGreen)))return null;
  return {code:offset>0?'later':'earlier',offset,split:0,join};
}

function transfer(seq,anchor,runs,pair,split){
  assert.ok(pair.signs.includes(split)&&Math.abs(split)===step);
  const template={runs,cycle:seq.length,anchor,main:pair.main,side:pair.side};
  const revised=clock({template},0,split);
  const edit=seq.map((_,j)=>revised(anchor+j));
  verifyEdit(seq,edit,template,split,protections(seq));
  assert.deepEqual(seq.map(mask),edit.map(mask));
  const changed=seq.map((s,j)=>s===edit[j]?-1:j).filter(j=>j>=0);
  assert.ok(changed.length);
  // A cropped first or last cycle can contribute a whole exchange or
  // none of it. A partial transfer would bias the signal budget.
  let exchanges=0;
  for(let lo=anchor+Math.floor(-anchor/seq.length)*seq.length;lo<duration;lo+=seq.length){
    const shown=changed.filter(j=>lo+j>=0&&lo+j<duration).length;
    if(shown===changed.length)exchanges++;
    else if(shown)return null;
  }
  if(!exchanges||[0,duration-1].some(t=>at(seq,anchor,t)!==revised(t)))return null;
  const join=joinGreens(seq,anchor,edit);
  if(join.some(r=>r.after<Math.min(r.before,floorGreen)))return null;
  return {code:split>0?'to-main':'to-side',offset:0,split,exchanges,join};
}

function candidate(seq,anchor,links){
  const runs=compress(seq),pairs=eligiblePairs(runs,links);
  const shifts=[-step,step].map(o=>rotation(seq,anchor,o)).filter(Boolean);
  let splits=[],main=0,side=0;
  for(const pair of pairs){
    const a=pair.signs.map(s=>transfer(seq,anchor,runs,pair,s)).filter(Boolean);
    if(a.length){splits=a;main=pair.main;side=pair.side;break;}
  }
  // The existing simulator reads both run indices even on an offset-only
  // site. Index 0 is inert when split=0. Only the whitelisted actions below
  // are exposed by the scenario API.
  const missing=seq.reduce((n,s)=>n+s.split('?').length-1,0);
  const template={anchor,runs,cycle:seq.length,main,side};
  return {template,missing,rate:missing/seq.length,shifts,splits};
}

function auditHour(template,action,links){
  const {anchor,runs,cycle,main,side}=template,base=expand(runs);
  const {offset,split}=action;
  const revised=clock({template},offset,split);
  const series=array(duration,revised),original=array(duration,t=>at(base,anchor,t));
  const budget=inspect(series),prior=inspect(original);
  const revisedCycle=array(cycle,t=>revised(t+anchor));
  assert.equal(budget.throughConflict,0);
  assert.equal(budget.allRed,prior.allRed);
  assert.equal(budget.incomplete,prior.incomplete);
  assert.equal(series[0],original[0]);
  assert.equal(series.at(-1),original.at(-1));
  let moved=0;
  for(let t=0;t<duration;t++){
    const expected=at(base,anchor+offset,t);
    if(!split)assert.equal(series[t],expected);
    assert.equal(mask(series[t]),mask(expected));
    if(mask(series[t])!==mask(original[t]))moved++;
  }
  assert.equal(protections(revisedCycle).invalid.length,0);
  // Include the warm-up seam in an independent order, yellow and all-red
  // check. Both plans have the same crops at the ends of the time axis.
  const prefix=array(warmup,t=>at(base,anchor,t-warmup));
  const actual=protections(prefix.concat(series)),control=protections(prefix.concat(original));
  assert.deepEqual(actual,control);
  assert.ok(actual.invalid.every(e=>e.wrap),'Illegal internal signal transition');
  const deltas=budget.phases.map((r,k)=>{
    const old=prior.phases[k];
    assert.equal(r.unknown,old.unknown);
    assert.equal(r.yellow,old.yellow);
    const change=split?(+(runs[main][1][k]==='G')-+(runs[side][1][k]==='G'))*split*action.exchanges:0;
    assert.equal(r.green-old.green,change||0);
    return r.green-old.green;
  });
  for(const [p,q] of links)assert.equal(deltas[p-1],deltas[q-1]);
  return {...action,deltas,moved,budget,replay:compress(series)};
}

function select(site,source){
  const seq=expand(site.replay),windows=intervals(seq),relationsSeen=relations(seq);
  assert.equal(seq.length,duration);
  assert.equal(site.name,source.name);
  assert.deepEqual(windows,source.windows.map(({lo,hi,refs})=>({lo,hi,refs})));
  assert.deepEqual(relationsSeen.equal,source.links);
  const links=[...relationsSeen.equal,...relationsSeen.coincident];
  const usable=[];
  for(const [i,{lo,hi}] of windows.entries()){
    const ticks=seq.slice(lo,hi),quality=screen(ticks,seq[hi]),record=source.windows[i];
    for(const [k,v] of Object.entries(quality))assert.deepEqual(v,record[k]);
    if(!quality.clean||!quality.single||quality.mismatch.length)continue;
    usable.push({...candidate(ticks,lo,links),quality});
  }
  assert.ok(usable.length,'No repeatable arterial clock at '+site.name);
  usable.sort((a,b)=>Number(!!b.splits.length)-Number(!!a.splits.length)||
    b.shifts.length-a.shifts.length||a.rate-b.rate||a.template.anchor-b.template.anchor);
  const {template,quality,splits,shifts,missing}=usable[0];
  const actions=[{code:'hold',offset:0,split:0,join:[]},...shifts,...splits]
    .map(a=>auditHour(template,a,links));
  return {name:site.name,examined:windows.length,eligible:usable.length,relations:relationsSeen,
    missing,quality,template,actions};
}

function library(){
  const raw=fs.readFileSync(files.original),audit=fs.readFileSync(files.cycles);
  const original=JSON.parse(raw),record=JSON.parse(audit);
  assert.equal(record.source,sha(raw));
  assert.equal(record.clockHash,sha(JSON.stringify(original.sites.map(s=>s.replay))));
  assert.equal(record.start,original.start);
  assert.equal(new Date(record.start*1000).toISOString().slice(0,10),'2026-11-24');
  assert.equal(original.sites.length,7);
  assert.equal(record.rows.length,7);
  const rows=original.sites.map((s,i)=>select(s,record.rows[i]));
  const plans=rows.reduce((n,r)=>n*r.actions.length,1);
  const info=freeze({start:record.start,source:record.source,windows:sha(audit),rows,plans});
  function compile(net,actions){
    assert.ok(Array.isArray(actions)&&actions.length===7,'One action per intersection');
    assert.equal(net.sites.length,7);
    const copy=structuredClone(net);
    for(const [i,r] of rows.entries()){
      const site=copy.sites[i];
      assert.equal(site.name,r.name);
      assert.deepEqual(site.template,original.sites[i].template);
      for(const arm of 'EWNS')assert.deepEqual(site.approaches[arm].phases,original.sites[i].approaches[arm].phases);
      const action=r.actions.find(a=>a.code===actions[i]);
      assert.ok(action,'Unsupported action at '+r.name);
      site.template=structuredClone(r.template);  // unedited warm-up
      site.replay=structuredClone(action.replay); // simulated hour only
    }
    return copy;
  }
  return {info,compile};
}
if(require.main===module){
  const {info}=library();
  for(const s of info.rows)console.log(s.name,s.template.anchor,s.template.cycle,s.eligible+'/'+s.examined,
    s.missing,s.actions.map(a=>a.code+'('+a.moved+')').join(' '));
  console.log(info.plans,'schedule combinations, no traffic simulation');
}
module.exports={files,relations,eligiblePairs,rotation,transfer,select,library};
