/* November only. An empty phase delta is checked tick by tick. Without
 * added reports, phase-only equals control, joint equals right-turn only. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {makeRun}=require('./sr436_right_solver.cjs');
const {experiment}=require('./sr436_plaza_discharge.cjs');
const {prepareNovember,root,paths}=require('./sr436_plaza_trace.cjs');
const {compare,verifyControl}=require('./sr436_shared_study.cjs');
const {tolerance}=require('../dashboard/static/florida-westbound-metrics.js');
const folder=path.join(root,'data/mgctm/ctm-delay-20261215');
const file=stage=>path.join(folder,'right-'+stage+'.json');
const bytes=p=>fs.readFileSync(p);
const read=p=>JSON.parse(bytes(p));
const sha=data=>createHash('sha256').update(data).digest('hex');
const digest=p=>sha(bytes(p));
const encode=r=>JSON.stringify(r,(_,v)=>{
  if(typeof v==='number')assert.ok(Number.isFinite(v));return v;
});
const signature=publish=>sha(encode(publish));
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function sources(){
  const all=new Set([...Object.values(paths),'docs/florida-right-phase-protocol.md',
    'dashboard/tests/test_right_solver.js',...['evidence','measure-freeze'].map(k=>path.relative(root,file(k)))]);
  function visit(mod){
    const k=path.relative(root,mod.filename);
    if(all.has(k))return;
    assert.ok(!k.startsWith('..'));
    all.add(k);mod.children.forEach(visit);
  }
  visit(module);
  return Object.fromEntries([...all].sort().map(k=>[k,digest(path.join(root,k))]));
}
function seal(stage,data){
  const dest=file(stage),part=dest+'.'+process.pid+'.part';
  if(fs.existsSync(dest))throw Error('Stage is sealed');
  const body=encode(data);
  fs.writeFileSync(part,body,{mode:0o600,flag:'wx'});
  try{fs.linkSync(part,dest);}finally{fs.unlinkSync(part);}
  assert.equal(digest(dest),sha(body));
}
function evidence(){
  assert.equal(digest(file('evidence')),'08189b64bc7c65d6a22864c6fa340e1fec3b26334ebe34814eda29a46bf36798');
  const v=read(file('evidence')).result;
  assert.equal(v.plan,digest(file('measure-freeze')));
  for(const [name,hash] of Object.entries(read(file('measure-freeze')).result))
    assert.equal(digest(path.join(root,name)),hash,name);
  return v;
}
function inputs(net,ev){
  const caps={},support=[];
  assert.equal(ev.sites.length,7);
  ev.sites.forEach((s,i)=>{
    const site=net.sites[i];
    assert.equal(s.name,site.name);
    assert.deepEqual(Object.keys(s.turns).sort(),['E','N','S','W']);
    for(const [arm,r] of Object.entries(s.turns)){
      const a=site.approaches[arm];
      assert.equal(r.classified,a.turnCounts[2]);
      const early=r.early;
      assert.equal(early.n,sum(early.bins));
      assert.equal(sum(early.bins.slice(6)),0);
      assert.equal(early.enough,early.n>=5&&early.bins.filter(v=>v>0).length>=2);
      assert.equal(early.cap,early.enough?Math.min(r.speed,early.sdk):null);
      if(early.cap!==null){
        assert.equal(a.speed,r.speed);assert.equal(a.phases[2],r.phase);
        assert.ok(early.cap>2.5&&early.cap<=a.speed);
        caps[i+arm]=early.cap;
      }
    }
    const seq=site.replay.flatMap(([n,color])=>Array(n).fill(color));
    assert.equal(seq.length,3600);
    const counts=[];
    for(let j=1;j<=8;j++){
      const channel=s.phases[j];
      // A nonempty delta needs its own signal comparison, not this shortcut.
      assert.deepEqual(channel.ticks,[],'Phase-only equivalence not established');
      assert.equal(channel.bins.length,12);
      channel.bins.forEach((bin,k)=>{
        const unknown=seq.slice(300*k,300*k+300).filter(x=>x[j-1]==='?').length;
        assert.equal(bin.unknown,unknown);
        assert.equal(bin.remaining,unknown);
        assert.equal(bin.green+bin.yellow+bin.red,0);
      });
      counts.push(sum(channel.bins.map(b=>b.unknown)));
    }
    support.push(counts);
  });
  return {caps,support};
}
function verifyResult(before,trial,caps,p,lo,hi){
  const result=compare(before,trial,p,lo,hi);
  for(const run of [before,trial]){
    assert.ok(run.audit.maxClass<1e-7);
    for(const [key,series] of Object.entries(run.bins)){
      for(let j=lo-1;j<hi;j++){
        const b=series[j];
        if(run===before||!Object.hasOwn(caps,key))assert.equal(b.withheldOffer,0);
        assert.ok(b.activeSeconds<=b.green&&b.withheldOffer>=0);
        b.moves.forEach((m,index)=>{
          const {start,end}=run.ledger[key][j][index];
          assert.ok(Math.abs(start+m.entered-m.trips-end)<1e-7);
          assert.ok(Math.abs(start-(j?run.ledger[key][j-1][index].end:0))<1e-7);
        });
      }
    }
  }
  return result;
}
function run(stage){
  assert.ok(['freeze','early','later'].includes(stage));
  const files=sources(),ev=evidence();
  if(fs.existsSync(file(stage))){
    assert.deepEqual(read(file('freeze')).source,files);
    const result=read(file(stage));
    if(stage!=='freeze')assert.equal(result.planHash,digest(file('freeze')));
    if(stage==='later')assert.equal(result.earlyHash,digest(file('early')));
    return result;
  }
  const {net,p,profile}=prepareNovember();
  assert.equal(ev.start,p.start);
  const {caps,support}=inputs(net,ev);
  const base=makeRun(net,profile),check=experiment(net,profile,0);
  const first=base.advance(6);
  verifyControl(first,check.advance(6),p,6);
  const plan={version:1,source:files,start:p.start,caps,support,tolerance,
    control:signature(first),phaseDelta:0,recording:'nov',rule:'stop-cell-right-p85'};
  let out=plan;
  if(stage!=='freeze'){
    assert.deepEqual(read(file('freeze')),plan);
    const planHash=digest(file('freeze')),trial=makeRun(net,profile,caps),head=trial.advance(6);
    const early={planHash,first:signature(head),result:verifyResult(first,head,caps,p,1,6)};
    out=early;
    if(stage==='later'){
      assert.deepEqual(early,read(file('early')),'Trial diverged from the original first half');
      const before=base.advance(12),after=trial.advance(12);
      verifyControl(before,check.advance(12),p,12);
      const later=verifyResult(before,after,caps,p,7,12),full=verifyResult(before,after,caps,p,1,12);
      const qualifies=[early.result,later,full].every(r=>r.metrics.pass);
      out={planHash,earlyHash:digest(file('early')),start:p.start,caps,phaseDelta:0,
        qualifies,retained:'timed',before,after,early:early.result,later,full};
    }
  }
  assert.deepEqual(sources(),files);
  seal(stage,out);
  return out;
}
if(require.main===module){
  const stage=process.argv[2],out=run(stage);
  console.log('Sealed',stage,digest(file(stage)));
  for(const k of ['result','early','later','full'])if(out[k]){
    const {metrics:m,side}=out[k];
    console.log(k,m.pass?'passed':m.fails.join(', '));
    for(const field of ['east','west','delay','plaza','renaissance']){
      const v=m[field];console.log(field,v.n,v.before,v.after,v.change,v.lost,v.gained);
    }
    console.log('Side delay, queue, outside',side.map(b=>[b.delayPerCompletion,b.meanThroughQueue,b.finalBacklog]));
  }
}
module.exports={inputs,evidence,run,sources,file,digest,verifyResult};
