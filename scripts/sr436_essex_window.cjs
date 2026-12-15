/* Bound how much simulated mass from the Plaza sensitivity could clear
 * Essex WB in the same green. No assumption of vehicle identity, exact
 * turning paths, observed speeds or constant-speed progression. */
'use strict';
const assert=require('node:assert/strict');
const sum=(xs,f)=>xs.reduce((s,x)=>s+f(x),0);
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-8,'Different movement allocation');

// Check the ratio argument against the actual CTM graph. Each Plaza inflow
// splits by the same proportions at one receiving cell. Through and right
// share every cell and every send/receive multiplier until the last cell.
// The through exit alone can be limited by a downstream receiving cell.
// Thus right / (through + right) at the stop cannot exceed its inflow share.
function routes({cells,edges,approaches}){
  const plaza=approaches.find(a=>a.key==='4E'),essex=approaches.find(a=>a.key==='3E');
  const path=a=>{
    const ids=cells.filter(c=>c.approach===a.key).map(c=>c.id);
    assert.ok(!a.external&&ids.length>0);
    assert.deepEqual(a.phases,[2,5,2]);
    assert.equal(a.destinations,'WSN');
    assert.deepEqual(a.head,Array(3).fill(ids[0]));
    assert.deepEqual(a.stop,Array(3).fill(ids.at(-1)));
    near(sum(ids,i=>cells[i].dx),a.length);
    near(sum(a.mix,v=>v),1);
    assert.ok(a.mix.every(x=>Number.isFinite(x)&&x>=0));
    for(const [j,id] of ids.entries()){
      const incoming=edges.filter(e=>e.to===id);
      if(j===0){
        const groups=new Map();
        for(const arc of incoming){
          const k=arc.from+'/'+arc.m;
          if(!groups.has(k))groups.set(k,[]);
          groups.get(k).push(arc);
        }
        assert.ok(groups.size>0);
        for(const items of groups.values()){
          const first=items[0];
          assert.ok(first.from>=0&&!ids.includes(first.from));
          for(const m of [0,1,2]){
            near(sum(items.filter(e=>e.newMove===m),e=>e.weight),a.mix[m]);
          }
          near(sum(items,e=>e.weight),1);
          assert.ok(items.every(e=>e.phase===first.phase&&e.weight>0&&[0,1,2].includes(e.newMove)));
        }
      }else assert.ok(incoming.every(e=>e.from===ids[j-1]));
      if(j+1<ids.length){
        const forward=edges.filter(e=>e.from===id);
        assert.deepEqual(forward.map(e=>e.m).sort(),[0,1,2]);
        assert.ok(forward.every(e=>e.to===ids[j+1]&&e.newMove===undefined&&e.weight===1&&!e.phase));
      }
    }
    const exit=edges.filter(e=>e.from===ids.at(-1));
    assert.ok(exit.every(e=>e.site===a.i&&e.phase===a.phases[e.m]&&e.leave===a.index&&e.weight>0));
    for(const m of [0,1,2])near(sum(exit.filter(e=>e.m===m),e=>e.weight),1);
    return {ids,exit};
  };
  const p=path(plaza),e=path(essex);
  for(const arc of p.exit)assert.equal(arc.to,arc.m===0?e.ids[0]:-1);
  assert.ok(plaza.mix[0]>0);
  return {steps:e.ids.length,length:essex.length,rightMax:plaza.mix[2]/(plaza.mix[0]+plaza.mix[2]),
    nextShare:essex.mix[0]+essex.mix[2]};
}

function bound(seconds,colors,spec){
  const {steps,rightMax,nextShare}=spec;
  assert.ok(Number.isInteger(steps)&&steps>0&&[rightMax,nextShare].every(x=>x>=0&&x<=1));
  assert.ok(seconds.length&&seconds.every((v,j)=>v.t===seconds[0].t+j));
  const start=seconds[0].t,end=seconds.at(-1).t+1;
  assert.ok(colors[start]==='G');
  const closes=colors.indexOf('Y',start);
  const resumes=colors.indexOf('G',closes);
  assert.ok(closes>start&&resumes>=end+steps&&colors.slice(closes,resumes).every(c=>'YR?'.includes(c)));
  const firstUnknown=colors.indexOf('?',closes);
  const certainEnd=firstUnknown<0?resumes:Math.min(resumes,firstUnknown);
  assert.ok(colors.slice(start,closes).every(c=>c==='G'));
  assert.ok(colors.slice(closes,certainEnd).every(c=>c==='Y'||c==='R'));
  const out={...spec,start,end,closes,resumes,certainEnd,discharged:0,possibleEarly:0,
    tooLate:0,minToEssex:0,minToPhase2:0,minTimeBeforeUnknown:0,minTimeInModel:0};
  for(const r of seconds){
    assert.ok(r.phase==='G'&&r.phase2>=0&&r.allowed>=r.phase2-1e-8&&r.limit===null);
    out.discharged+=r.phase2;
    // A transfer at t fills the next cell for t+1. Each of the next
    // approach's cells needs at least one further step before leaving.
    if(r.t+steps<closes){out.possibleEarly+=r.phase2;continue;}
    out.tooLate+=r.phase2;
    const through=Math.max(0,r.phase2-r.allowed*rightMax);
    const onward=through*nextShare;
    out.minToEssex+=through;
    out.minToPhase2+=onward;
    out.minTimeBeforeUnknown+=onward*Math.max(0,certainEnd-r.t);
    out.minTimeInModel+=onward*(resumes-r.t);
  }
  near(out.discharged,out.possibleEarly+out.tooLate);
  return out;
}
function windowCheck(graph,data,base,trial){
  const spec=routes(graph);
  const clock=net=>net.sites[3].replay.flatMap(([n,c])=>Array(n).fill(c[1]));
  const colors=clock(data.net);
  assert.deepEqual(colors,clock(data.recording.network));
  const seconds=trial.trace.filter((r,i)=>r.phase==='G'&&base.trace[i].phase!=='G');
  assert.ok(seconds.every(r=>base.trace[r.t].phase==='?'&&base.trace[r.t].phase2===0));
  assert.equal(seconds.length,26);
  const check=bound(seconds,colors,spec);
  assert.deepEqual([check.start,check.end,check.closes,check.certainEnd,check.resumes],[1630,1656,1643,1770,1773]);
  return check;
}
module.exports={routes,bound,windowCheck};
