/* Read-only summary of the two timed CTM replays. No identities or per-frame
 * sequences are sent to the dashboard. Never replace an existing packet. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {network}=require('../dashboard/static/florida-simulation-engine.js');
const root=path.resolve(__dirname,'..');
const web=path.join(root,'dashboard/static'),data=path.join(root,'data/mgctm');
const target=path.join(web,'florida-simulation-movements.local.json');
const inputs={
  model:path.join(web,'florida-simulation-westbound.local.json'),
  nov:path.join(data,'validation-20261124-20261208T200100/nov24-ctm.json'),
  dec:path.join(data,'accuracy-20261213/final-test-input.json'),
  novClock:path.join(data,'phase-study-20261214/nov-signals.json'),
  decClock:path.join(data,'westbound-replay/dec-arrivals.json')
};
function expand(runs){
  const result=[];
  for(const [n,states] of runs){
    assert.ok(Number.isInteger(n)&&n>0&&result.length+n<=3600);
    assert.match(states,/^[GYR?]{8}$/);
    for(let j=0;j<n;j++)result.push(states);
  }
  assert.equal(result.length,3600);
  return result;
}
const relationPairs=[[2,4],[2,6],[3,8]];
function countWindow(raw,used){
  assert.equal(raw.length,300);assert.equal(used.length,300);
  const phases=Array.from({length:8},()=>({G:0,Y:0,R:0,missing:0,addedG:0,addedY:0,addedR:0}));
  const joint=relationPairs.map(([a,b])=>({a,b,known:0,different:0,bothGreen:0}));
  for(let t=0;t<300;t++){
    const x=raw[t],y=used[t];
    assert.match(x,/^[GYR?]{8}$/);assert.match(y,/^[GYR?]{8}$/);
    for(let k=0;k<8;k++){
      const p=phases[k];
      assert.ok(x[k]==='?'||x[k]===y[k],'A reported phase changed');
      if(y[k]==='?')p.missing++;
      else if(x[k]==='?')p['added'+y[k]]++;
      else p[x[k]]++;
    }
    // Use only contemporaneous originally known pairs for relationship checks.
    for(const j of joint){
      const a=x[j.a-1],b=x[j.b-1];
      if(a==='?'||b==='?')continue;
      j.known++;
      if(a!==b)j.different++;
      if(a==='G'&&b==='G')j.bothGreen++;
    }
  }
  return {phases,joint};
}
function auditSite(original,used){
  const x=expand(original.replay),y=expand(used.replay);
  assert.equal(used.bins.length,96);
  return Array.from({length:12},(_,idx)=>{
    const start=idx*300;
    const row=countWindow(x.slice(start,start+300),y.slice(start,start+300));
    for(const [j,p] of row.phases.entries()){
      const matching=used.bins.filter(r=>r.bin===idx+1&&r.phase===j+1);
      assert.equal(matching.length,1);
      const b=matching[0];
      assert.deepEqual([p.G+p.Y+p.R,p.addedG,p.addedY,p.addedR,p.missing],
        [b.known,b.addedGreen,b.addedYellow,b.addedRed,b.unknown]);
    }
    return row;
  });
}
function build(){
  const source={},loaded={};
  for(const [key,f] of Object.entries(inputs)){
    const body=fs.readFileSync(f);
    source[key]=createHash('sha256').update(body).digest('hex');
    loaded[key]=JSON.parse(body);
  }
  const {model}=loaded;
  const mesh=network({sites:model.geometry},model.physics);
  const sites=model.geometry.map((s,i)=>{
    const arms={};
    for(const arm of 'WENS'){
      const a=s.approaches[arm],k=i+arm,actual=mesh.approaches.find(v=>v.key===k);
      const nov=loaded.nov.movementCounts[k],dec=loaded.dec.movementCounts[k];
      for(const counts of [nov,dec]){
        assert.equal(counts.length,3);
        assert.ok(counts.every(n=>Number.isSafeInteger(n)&&n>=0));
      }
      assert.deepEqual(nov,a.turnCounts);
      const total=nov.reduce((t,v)=>t+v,0);
      assert.equal(!!actual,total>0);
      if(actual){
        assert.deepEqual(actual.mix,nov.map(v=>v/total));
        for(let m=0;m<3;m++){
          const routes=mesh.edges.filter(e=>e.leave===actual.index&&e.m===m);
          assert.ok(routes.length&&routes.every(e=>e.phase===a.phases[m]&&e.from===actual.stop[m]));
          assert.ok(Math.abs(routes.reduce((t,e)=>t+e.weight,0)-1)<1e-10);
        }
      }
      arms[arm]={nov,dec,active:!!actual,phases:a.phases,assumed:a.assumed,
        groups:actual?actual.groupsByMove.map(ids=>mesh.cells[ids[0]].group):null};
    }
    return {name:s.name,arms};
  });
  const periods={};
  for(const day of ['nov','dec']){
    const r=loaded[day],c=day==='nov'?loaded.novClock:loaded.decClock.signals;
    const base=model.periods[day];
    assert.equal(r.clock,'receipt_debursted');
    assert.equal(r.start,base.start);assert.equal(c.start,r.start);
    assert.equal(r.end-r.start,3600);
    const bins=sites.map(({name},i)=>{
      const old=r.network.sites[i],current=c.sites[i];
      assert.equal(old.id,model.geometry[i].id);
      assert.equal(old.name,name);assert.equal(current.name,name);
      const rows=auditSite(old,current);
      assert.equal(rows.reduce((t,b)=>t+b.phases.reduce((n,p)=>n+p.addedG+p.addedY+p.addedR,0),0),base.recovered[i]);
      return rows;
    });
    periods[day]={start:base.start,bins};
  }
  return {version:1,source,sites,periods};
}
if(require.main===module){
  const result=build();
  if(process.argv.includes('--publish')){
    const content=JSON.stringify(result);
    if(fs.existsSync(target))assert.equal(fs.readFileSync(target,'utf8')===content,true,'Movement evidence differs. Existing packet preserved.');
    else fs.writeFileSync(target,content,{flag:'wx',mode:0o600});
  }
  const arms=result.sites.flatMap(s=>Object.values(s.arms));
  console.log(arms.filter(v=>v.active).length,'active approaches,',arms.flatMap(v=>v.nov).filter(n=>n>0).length,'positive movement shares.');
  for(const [d,p] of Object.entries(result.periods))for(const i of [2,4]){
    console.log(d,result.sites[i].name,'seconds without reports in timed CTM, phases 1–8:',
      p.bins[i][0].phases.map((_,k)=>p.bins[i].reduce((t,b)=>t+b.phases[k].missing,0)).join(' '));
  }
}
module.exports={expand,countWindow,auditSite,build,inputs};
