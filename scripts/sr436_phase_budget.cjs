/* Static checks of archived November timing templates. No model trials. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {checkLock,changes}=require('./sr436_phase_compare.cjs');
const engine=require('../dashboard/static/florida-simulation-engine.js');
const {inspect,compare}=require('../dashboard/static/florida-phase-budget.js');
const root=path.resolve(__dirname,'..'),data=path.join(root,'data/mgctm/phase-study-20261214');
const file=path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-net.json');
const digest=b=>createHash('sha256').update(b).digest('hex');
const expand=runs=>runs.flatMap(([n,state])=>Array(n).fill(state));
const ids=Array.from({length:8},(_,j)=>j+1);
const codes=(s,x)=>ids.filter(id=>s[id-1]===x);

function trace(site,offset,split){
  const clock=engine.clock(site,offset,split);
  return Array.from({length:site.template.cycle},(_,t)=>clock(t+site.template.anchor));
}
function compress(seq){
  const segments=[];
  for(const v of seq){
    if(segments.at(-1)?.[1]===v)segments.at(-1)[0]++;
    else segments.push([1,v]);
  }
  return segments;
}
function sequence(seq){
  const invalid=[];
  for(let t=0;t<seq.length;t++)for(const j of ids){
    const x=seq[t][j-1],y=seq[(t+1)%seq.length][j-1];
    if(x!==y&&x!=='?'&&y!=='?'&&({G:'Y',Y:'R',R:'G'})[x]!==y)
      invalid.push({id:j,from:x,to:y,wrap:t===seq.length-1});
  }
  return invalid;
}
function lengths(seq,select){
  let a=seq.map(select);
  const i=a.indexOf(false);
  if(i>=0)a=a.slice(i).concat(a.slice(0,i));
  return compress(a).filter(r=>r[1]).map(r=>r[0]);
}
function protections(states){
  return {yellow:ids.map(id=>lengths(states,s=>s[id-1]==='Y')),
    allRed:lengths(states,s=>s==='RRRRRRRR'),order:compress(states).map(r=>r[1]),
    invalid:sequence(states)};
}

function verifyEdit(original,edit,p,split,frozen){
  const delta=compare(original,edit),parts=compress(edit);
  assert.deepEqual(protections(edit),frozen);
  assert.equal(delta.edit.throughConflict,0);
  for(const [k,[n,s]] of p.runs.entries()){
    const change=k===p.main?split:k===p.side?-split:0;
    assert.deepEqual(parts[k],[n+change,s]);
    if(change<0)assert.ok(n+change>=engine.floorGreen);
  }
  const main=p.runs[p.main][1],side=p.runs[p.side][1];
  for(const r of delta.phases){
    const j=r.id-1;
    const diff=c=>split*(Number(main[j]===c)-Number(side[j]===c));
    assert.equal(r.delta,diff('G')||0);
    assert.equal(r.missingChange,diff('?')||0);
    if(r.before.green===0)assert.equal(r.after.green,0);
  }
  return delta;
}

function auditSite(site){
  const p=site.template,end=p.anchor+p.cycle,record=expand(site.replay),initial=trace(site,0,0);
  assert.equal(record.length,3600);assert.ok(p.anchor>0&&end<3600);
  const onset=(id,t)=>'RY'.includes(record[t-1][id-1])&&record[t][id-1]==='G';
  const refs=[2,6].filter(id=>onset(id,p.anchor)&&onset(id,end));
  assert.ok(refs.length);
  assert.deepEqual(record.slice(p.anchor,end),initial);
  assert.deepEqual(compress(initial),p.runs);
  const bounds=engine.limits(site),base=inspect(initial),frozen=protections(initial);
  assert.equal(base.throughConflict,0);assert.equal(frozen.invalid.length,0);
  const slots=[p.main,p.side].map(k=>{
    const [seconds,state]=p.runs[k];
    assert.ok(!state.includes('Y')&&state.includes('G'));
    return {seconds,green:codes(state,'G'),unknown:codes(state,'?')};
  });
  const seam=ids.filter(id=>record[end][id-1]!==record[p.anchor][id-1]);
  const seamConflicts=seam.filter(id=>![record[end][id-1],record[p.anchor][id-1]].includes('?'));
  const skip=base.phases.filter(r=>!r.green).map(r=>r.id);
  let splitChecks=0,changesUnknown=0,changesUnknownPosition=0,rotations=0;
  for(let s=bounds.min;s<=bounds.max;s++){
    const edited=trace(site,0,s);
    const v=verifyEdit(initial,edited,p,s,frozen);
    if(v.phases.some(r=>r.missingChange))changesUnknown++;
    if(edited.some((x,j)=>ids.some(id=>(x[id-1]==='?')!==(initial[j][id-1]==='?'))))changesUnknownPosition++;
    if(s!==0)splitChecks++;
  }
  for(let offset=-p.cycle;offset<=p.cycle;offset++){
    const rotated=trace(site,offset,0);
    for(let j=0;j<p.cycle;j++)assert.equal(rotated[j],initial[(j-offset+p.cycle)%p.cycle]);
    if(offset!==0)rotations++;
  }
  return {name:site.name,anchor:p.anchor,cycle:p.cycle,bounds,refs,slots,seam,seamConflicts,skip,
    base,splitChecks,changesUnknown,changesUnknownPosition,rotations};
}

function analyze(){
  checkLock();
  const raw=fs.readFileSync(file),network=JSON.parse(raw);
  const read=f=>JSON.parse(fs.readFileSync(f));
  const original=read(path.join(data,'nov-retained.json'));
  const recovered=read(path.join(data,'nov-signals.json'));
  const product=name=>read(path.join(root,'dashboard/static/florida-simulation-'+name+'.local.json'));
  const pages=[product('hour'),product('validation').train.timing];
  assert.equal(original.start,network.start);assert.equal(network.sites.length,7);
  const rows=network.sites.map((site,i)=>{
    for(const page of pages){
      assert.equal(page.start,network.start);
      const other=page.sites[i];
      assert.equal(other.id,site.id);assert.deepEqual(other.replay,site.replay);
      assert.deepEqual(other.template,site.template);
      for(const arm of Object.keys(site.approaches))assert.deepEqual(other.approaches[arm].phases,site.approaches[arm].phases);
    }
    assert.deepEqual(original.originalSignals[i],site.replay);
    const next=recovered.sites[i].replay;
    assert.deepEqual(changes(site.replay,next),original.clocks[i]);
    const stats=auditSite(site);
    const subset=expand(next).slice(stats.anchor,stats.anchor+stats.cycle);
    const fixed=expand(site.template.runs);
    stats.recoveredDifferences=subset.filter((s,j)=>s!==fixed[j]).length;
    return stats;
  });
  return {version:1,start:network.start,source:digest(raw),rows};
}
if(require.main===module){
  const result=analyze(),bytes=JSON.stringify(result),target=path.join(data,'nov-template-checks.json');
  if(fs.existsSync(target))assert.equal(digest(fs.readFileSync(target)),digest(bytes));
  else fs.writeFileSync(target,bytes,{flag:'wx',mode:0o600});
  console.log('Verified seven template slices, all nonzero transfers and all offsets.');
}
module.exports={auditSite,analyze,compress,sequence,protections,verifyEdit};
