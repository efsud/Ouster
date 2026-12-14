/* Stress the archived scores by changing only the weight of whole time blocks.
 * Every block contains the same times, sites and directions in both replays. */
'use strict';
const PhaseBlocks=(()=>{
  const {period}=typeof module!=='undefined'?require('./florida-phase-windows.js'):PhaseWindows;
  const keys=['delay','eb','wb'],eps=1e-8;
  const sum=(a,f)=>a.reduce((s,z,i)=>s+f(z,i),0);
  const factorial=n=>n>1?n*factorial(n-1):1;

  // Each multiset contributes k! / product(m_i!) ordered samples.
  function* counts(k,remaining=k,prefix=[]){
    if(prefix.length===k-1){
      const weights=[...prefix,remaining];
      yield {weights,mass:factorial(k)/weights.reduce((a,w)=>a*factorial(w),1)};
    }else for(let i=0;i<=remaining;i++)yield* counts(k,remaining-i,[...prefix,i]);
  }

  function pooled(blocks,key,weights){
    const n=sum(blocks,(r,i)=>weights[i]*r[key].n);
    const lost=sum(blocks,(r,i)=>weights[i]*r[key].loss);
    const change=n?sum(blocks,(r,i)=>weights[i]*r[key].totalChange)/n:null;
    const status=!n?'unsupported':lost?'lost':change< -eps?'lower':change>eps?'higher':'tied';
    return {n,lost,change,status};
  }

  // If w_i lies in [1-r,1+r], the maximum signed violation numerator
  // is sum(g_i) + r * sum(|g_i|). Keep r < 1 so all support is retained.
  function threshold(blocks,key){
    const metric=blocks.map(r=>r[key]),target=key==='delay'?-eps:eps;
    if(metric.some(m=>m.loss)||!metric.some(m=>m.n))return {status:'unsupported'};
    const g=metric.map(m=>m.totalChange-target*m.n);
    const base=sum(g,x=>x),norm=sum(g,Math.abs);
    if(base>0||(key==='delay'&&base===0))return {status:'already fails',radius:0};
    if(!g.some(x=>x>0))return {status:'stable'};
    return {status:'boundary',radius:Math.max(0,-base/norm),signs:g.map(Math.sign)};
  }

  function evaluate(blocks){
    const k=blocks.length;
    if(![4,6].includes(k))throw Error('Use four or six contiguous blocks');
    for(const row of blocks)for(const key of keys){
      const m=row[key];
      if(!Number.isInteger(m.n)||m.n<0||!Number.isFinite(m.totalChange)||
          (!m.n&&m.totalChange!==0)||!Number.isInteger(m.loss)||m.loss<0)
        throw Error('Invalid paired support');
    }
    const stats={},values={};
    for(const key of keys){
      stats[key]={unsupported:0,lost:0,lower:0,tied:0,higher:0,threshold:threshold(blocks,key)};
      values[key]=[];
    }
    let total=0,patterns=0,eligible=0,pass=0;
    const results={};
    for(const {weights,mass} of counts(k)){
      patterns++;total+=mass;
      const states=keys.map(key=>{
        const {change,status}=pooled(blocks,key,weights);
        stats[key][status]+=mass;
        if(status!=='unsupported'&&status!=='lost')values[key].push([change,mass]);
        return status;
      });
      const label=states.join('/');
      results[label]=(results[label]||0)+mass;
      if(states.includes('unsupported')||states.includes('lost'))continue;
      eligible+=mass;
      if(states[0]==='lower'&&!states.includes('higher'))pass+=mass;
    }
    if(total!==k**k)throw Error('Incomplete ordered samples');
    for(const key of keys){
      const sorted=values[key].sort((a,b)=>a[0]-b[0]);
      const available=sum(sorted,v=>v[1]);
      const at=p=>{
        let tally=0;
        for(const [x,m] of sorted)if((tally+=m)>=Math.ceil(available*p))return x;
        return null;
      };
      stats[key].percentiles=[.05,.5,.95].map(at);
    }
    return {minutes:60/k,total,patterns,eligible,pass,results,stats};
  }

  function analyze(rows){
    return [2,3].map(width=>{
      const blocks=Array.from({length:12/width},(_,i)=>period(rows,i*width+1,(i+1)*width));
      return {blocks,...evaluate(blocks)};
    });
  }
  return {pooled,threshold,evaluate,analyze};
})();
if(typeof module!=='undefined')module.exports=PhaseBlocks;
