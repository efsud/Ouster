/* Compare the implied westbound Essex through flow with observed stop passages.
 * Only saved aggregates are used. Never run a simulation or reassign trajectories. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {labels}=require('./sr436_phase_passage.cjs');
const {verify}=require('./sr436_phase_contrast.cjs');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const {layout}=require('../dashboard/static/florida-phase-supply.js');
const {signature}=require('../dashboard/static/florida-phase-essex.js');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'data/mgctm/phase-study-20261214');
const web=path.join(root,'dashboard/static');
const digest=b=>createHash('sha256').update(b).digest('hex');
const sum=(list,f=x=>x)=>list.reduce((s,v)=>s+f(v),0);
const finite=n=>Number.isFinite(n)&&n>=0;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);
const row=r=>r.i===3&&r.direction==='westbound';

// Accepted flow into the first link cell is the through flow plus side turns.
// The stable portion can be smaller by at most the capacity of green edges.
function interval(feed,service,stable,edge,side){
  assert.ok([feed,service,stable,edge,side].every(finite));
  const low=Math.max(0,feed-side),high=Math.min(feed,service,stable+edge);
  assert.ok(low<=high+1e-7,'Inconsistent Essex feed and green capacity');
  return {all:[Math.min(low,high),high],stable:[Math.max(0,Math.min(low,high)-edge),Math.min(high,stable)]};
}
function observed(source,contrast){
  const {lo,hi,pass,continued,seconds}=source;
  assert.equal(hi-lo,300);assert.equal(contrast.lo,lo);assert.equal(contrast.hi,hi);
  assert.equal(sum(Object.values(seconds)),300);
  assert.equal(seconds.delivery+seconds.incomplete,0);
  verify(contrast,source);
  for(const key of ['pass','continued']){
    const v=source[key];
    for(const [a,axis] of ['observed','receipt'].entries())for(const [color,count] of Object.entries(v[axis])){
      const pairs=Object.entries(v.switches).filter(([k])=>k.split('-')[a]===color);
      assert.equal(sum(pairs,([,n])=>n),count);
      assert.ok(count>=continued[axis][color]);
    }
    for(const [k,n] of Object.entries(continued.switches))assert.ok(n<=pass.switches[k]);
    assert.equal((v.switches['G-G']||0)+(v.switches['R-R']||0),v.same);
  }
  return {stable:seconds.G,redSeconds:seconds.R,shared:contrast.groups.GG.seconds,
    all:sum(Object.values(pass.observed)),debursted:pass.observed.G,receipt:pass.receipt.G,
    both:pass.switches['G-G']||0,continued:continued.switches['G-G']||0,red:pass.switches['R-R']||0};
}
function movementCaps(mesh,model){
  const incoming=mesh.edges.filter(e=>e.to===model.head.id);
  const out={};
  for(const e of incoming){
    assert.equal(e.weight,1);assert.equal(e.site,3);
    assert.equal(mesh.cells[e.from].approach,({2:'3E',4:'3S',8:'3N'})[e.phase]);
    assert.ok(!out[e.phase]);out[e.phase]=mesh.cells[e.from].capacity;
  }
  assert.deepEqual(Object.keys(out),['2','4','8']);
  return out;
}

function combine(blocks){
  const out={};
  for(const k of ['all','stable'])out[k]=[0,1].map(i=>sum(blocks,s=>s[k][i]));
  return out;
}

function analyze(){
  checkLock();
  const read=(dir,key,hash)=>{
    const bytes=fs.readFileSync(path.join(dir,key+'.json'));
    if(hash)assert.equal(hash,digest(bytes));
    return JSON.parse(bytes);
  };
  const passage=read(folder,'nov-phase-passage'),contrast=read(folder,'nov-phase-contrast');
  const old=read(folder,'nov-retained',passage.savedHash);
  const signals=read(folder,'nov-signals',passage.signalHash);
  const sim=read(folder,'nov-boston-phase'),base=read(web,'florida-simulation-phase-study.local');
  const archive=read(web,'florida-simulation-phase-boston.local');
  assert.equal(sim.recordHash,old.recordHash);assert.equal(contrast.signalHash,passage.signalHash);
  for(const obj of [passage,contrast,old,signals,base.periods.nov,archive])assert.equal(obj.start,sim.start);
  assert.deepEqual(archive.trace,sim.trace);assert.deepEqual(archive.rows,sim.rows);
  assert.equal(passage.cut,620);assert.equal(contrast.cut,620);
  const prior=old.originalSignals[3];
  assert.deepEqual(signals.sites[3].replay,prior);
  for(const k of ['prior','trial'])assert.deepEqual(base.periods.nov.evidence[3][k],prior);
  const observedRow=passage.rows.find(row),other=contrast.rows.find(row);
  for(const src of [observedRow,other]){
    assert.equal(src.name,'Essex Ave');assert.equal(src.phase,2);assert.equal(src.assumed,false);
  }
  const mesh=network({sites:base.geometry},base.physics),model=layout(mesh,base.physics);
  const caps=movementCaps(mesh,model);
  const ticks=prior.flatMap(([n,s])=>Array(n).fill(s));
  assert.equal(ticks.length,3600);
  const colors=ticks.map(s=>s[1]).join(''),mask=Array(3600).fill(null);
  const stable=[...labels(colors,mask,0,620),...labels(colors,mask,620,3600)];
  const bins=[];
  for(let j=0;j<4;j++){
    const lo=300*j,hi=lo+300;
    const v=observedRow.detail[j];
    assert.equal(v.lo,lo);
    const obs=observed(v,other.bins[j]);
    // Masking can only remove stable positions. Matching cardinality proves
    // that the same green seconds survived the saved passage screen.
    assert.equal(obs.stable,stable.slice(lo,hi).filter(s=>s==='G').length);
    const source=sim.rows.find(s=>row(s)&&s.bin===j+1);
    assert.equal(source.start,sim.start+lo);assert.equal(source.phase,2);
    const rec={bin:j+1,green:colors.slice(lo,hi).split('G').length-1,obs};
    for(const k of ['before','after']){
      const u=sim.trace[k]['3E'].timeline,d=sim.trace[k]['2E'].timeline;
      const blocks=u.slice(30*j,30*(j+1)).map((entry,i)=>{
        const dest=d[j*30+i],t=lo+10*i;
        for(const part of [entry,dest]){
          assert.equal(part.lo,t);assert.equal(part.hi,t+10);
          near(part.initial+part.feed-part.service,part.final);
        }
        let green=0,inside=0,side=0;
        for(let m=t;m<t+10;m++){
          const s=ticks[m],primary=s[1]==='G';
          if(primary)green++;
          if(stable[m]==='G')inside++;
          for(const p of [4,8])if(s[p-1]==='G'){
            assert.ok(!primary);side+=caps[p];
          }
        }
        assert.equal(green,entry.green);
        const b=interval(dest.feed,entry.service,inside*caps[2],(green-inside)*caps[2],side);
        return {...b,mixed:!!green&&side>0,service:entry.service};
      });
      assert.equal(blocks.length,30);
      near(sum(blocks,z=>z.service),source[k].exits);
      rec[k]={...combine(blocks),mixed:blocks.filter(z=>z.mixed).length};
    }
    bins.push(rec);
  }
  return {version:1,start:sim.start,key:digest(signature(base,archive)),bins};
}
function write(file,report){
  const b=JSON.stringify(report);
  if(fs.existsSync(file))assert.equal(digest(fs.readFileSync(file)),digest(b));
  else fs.writeFileSync(file,b,{flag:'wx',mode:0o600});
}
if(require.main===module){
  const report=analyze();
  write(path.join(folder,'nov-essex-through.json'),report);
  if(process.argv.includes('--publish'))write(path.join(web,'florida-simulation-phase-essex.local.json'),report);
  console.log(JSON.stringify(report.bins));
}
module.exports={interval,observed,movementCaps,combine,analyze};
