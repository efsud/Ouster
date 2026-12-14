/* Enumerate timing-only alternatives, never altering an active template.
 * Use fixed November 24 source cycles and retain unknown indications. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {verifyEdit,protections}=require('./sr436_phase_budget.cjs');
const {clock,limits}=require('../dashboard/static/florida-simulation-engine.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const digest=data=>createHash('sha256').update(data).digest('hex');
const opposing={main:[3,4,7,8],side:[1,2,5,6]};
const bits=s=>s.replace(/[^?]/g,'.');
const ids=(s,c)=>Array.from(s,(x,i)=>x===c?i+1:0).filter(Boolean);
const colors=(t,split)=>{
  const fn=clock({template:t},0,split);
  return Array.from({length:t.cycle},(_,j)=>fn(t.anchor+j));
};

function slots(runs,role){
  assert.ok(['main','side'].includes(role));
  const out=[];
  for(const [idx,[length,state]] of runs.entries()){
    assert.match(state,/^[RGY?]{8}$/);
    assert.ok(Number.isInteger(length)&&length>0);
    const opposed=opposing[role].map(p=>state[p-1]);
    if(state.includes('Y')||opposed.includes('G'))continue;
    if(role==='main'?(state[1]!=='G'||state[5]!=='G'):(state[3]!=='G'&&state[7]!=='G'))continue;
    out.push({idx,length,green:ids(state,'G'),unknown:ids(state,'?'),allOpposingRed:opposed.every(c=>c==='R')});
  }
  return out;
}

function enumerate(t,links=[]){
  const original=colors(t,0),frozen=protections(original);
  assert.equal(frozen.invalid.length,0);
  const pairs=[];
  for(const a of slots(t.runs,'main'))for(const b of slots(t.runs,'side')){
    const plan={...t,main:a.idx,side:b.idx};
    const range=limits({template:plan});
    if(range.min===0&&range.max===0)continue;
    const first=Math.min(a.idx,b.idx),last=Math.max(a.idx,b.idx);
    const masks=t.runs.slice(first,last+1).map(([_,s])=>bits(s));
    const uniform=masks.every(m=>m===masks[0]);
    const same=masks[0]===masks.at(-1);
    const red=a.allOpposingRed&&b.allOpposingRed;
    const equalDelta=links.every(([p,q])=>[a,b].every(slot=>slot.green.includes(p)===slot.green.includes(q)));
    let minShift=Infinity,maxShift=0;
    for(let split=range.min;split<=range.max;split++){
      if(!split)continue;
      const revised=colors(plan,split);
      const outcome=verifyEdit(original,revised,plan,split,frozen);
      const moved=revised.reduce((acc,s,i)=>acc+Array.from(s).filter((c,j)=>
        (c==='?')!==(original[i][j]==='?')).length,0);
      minShift=Math.min(minShift,moved);maxShift=Math.max(maxShift,moved);
      assert.equal(same,outcome.phases.every(r=>r.missingChange===0));
      assert.equal(uniform,moved===0);
      assert.equal(equalDelta,links.every(([p,q])=>outcome.phases[p-1].delta===outcome.phases[q-1].delta));
      assert.equal(outcome.phases[1].delta,split);
      assert.equal(outcome.phases[5].delta,split);
    }
    pairs.push({main:a,side:b,selected:a.idx===t.main&&b.idx===t.side,
      same,uniform,red,equalDelta,minShift,maxShift,min:range.min||0,max:range.max});
  }
  return pairs;
}

function stats(pairs){
  const positive=Math.max(0,...pairs.map(p=>p.max));
  const negative=Math.min(0,...pairs.map(p=>p.min));
  return {pairs:pairs.length,edits:pairs.reduce((n,p)=>n+p.max-p.min,0),
    positive,negative,plusFive:pairs.filter(p=>p.max>=5).length};
}
function summary(rows){
  const out={};
  for(const [name,condition] of Object.entries({
    eligible:p=>true,selected:p=>p.selected,alternate:p=>!p.selected,duration:p=>p.same,
    exact:p=>p.uniform,alternateExact:p=>!p.selected&&p.uniform,red:p=>p.red,
    both:p=>p.uniform&&p.red,sensitive:p=>p.uniform&&p.red&&p.equalDelta})){
    out[name]=stats(rows.filter(condition));
  }
  return out;
}

function analyze(){
  checkLock();
  const file=path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-net.json');
  const bytes=fs.readFileSync(file);
  const saved=JSON.parse(fs.readFileSync(path.join(folder,'nov-template-checks.json')));
  assert.equal(saved.source,digest(bytes));
  const signals=JSON.parse(fs.readFileSync(path.join(folder,'nov-signals.json')));
  const net=JSON.parse(bytes);
  assert.equal(net.start,signals.start);assert.equal(net.sites.length,7);
  const rows=net.sites.map((site,i)=>{
    const src=saved.rows[i],s=signals.sites[i];
    assert.equal(s.name,site.name);assert.equal(src.name,site.name);
    assert.equal(site.template.cycle,src.cycle);assert.equal(site.template.anchor,src.anchor);
    // Retrospective sensitivity only. Even one jointly observed equal
    // budget is screened here. It cannot prove a controller constraint.
    const links=Object.entries(s.observed.pairs).filter(([,v])=>v.both>0&&v.equalGreen===v.both)
      .map(([pair])=>pair.split('-').map(Number));
    const pairs=enumerate(site.template,links),totals=summary(pairs);
    assert.equal(totals.selected.pairs,1);assert.equal(totals.selected.edits,src.splitChecks);
    const selected=pairs.find(v=>v.selected);
    assert.equal(selected.same,src.changesUnknown===0);
    assert.equal(selected.uniform,src.changesUnknownPosition===0);
    assert.deepEqual(selected.main.green,src.slots[0].green);
    assert.deepEqual(selected.side.green,src.slots[1].green);
    return {i,name:site.name,cycle:site.template.cycle,links,pairs,totals};
  });
  return {version:1,start:net.start,source:saved.source,rows};
}
function compact(report,clocks){
  return {version:1,start:report.start,clockHash:digest(JSON.stringify(clocks)),
    rows:report.rows.map(({i,name,cycle,pairs})=>({
      i,name,cycle,options:pairs.map(p=>({same:p.same,exact:p.uniform,red:p.red,
        selected:p.selected,plus:p.max>0,minus:p.min<0}))
    }))};
}
function publish(report){
  const dir=path.join(root,'dashboard/static');
  const net=JSON.parse(fs.readFileSync(path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-net.json')));
  const map=JSON.parse(fs.readFileSync(path.join(dir,'florida-simulation-phase-study.local.json'))).periods.nov;
  assert.equal(report.start,map.start);
  const clocks=net.sites.map((s,i)=>{
    assert.deepEqual(s.replay,map.evidence[i].prior);
    return s.replay;
  });
  const filename=path.join(dir,'florida-simulation-phase-slots.local.json');
  const payload=JSON.stringify(compact(report,clocks));
  if(fs.existsSync(filename))assert.equal(digest(fs.readFileSync(filename)),digest(payload));
  else fs.writeFileSync(filename,payload,{flag:'wx',mode:0o600});
}

if(require.main===module){
  const out=analyze();
  const target=path.join(folder,'nov-green-slots.json'),bytes=JSON.stringify(out);
  if(fs.existsSync(target))assert.equal(digest(fs.readFileSync(target)),digest(bytes));
  else fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600});
  if(process.argv.includes('--publish'))publish(out);
  for(const s of out.rows)console.log(s.name,...Object.values(s.totals).map(r=>r.pairs+'/'+r.edits));
}
module.exports={slots,enumerate,stats,summary,analyze,compact};
