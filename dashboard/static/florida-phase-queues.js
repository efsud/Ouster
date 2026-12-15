/* Descriptive checks on the same paired rows used by the SR-436 map.
 * No changes to the CTM, signal reconstruction, reference values or masks. */
'use strict';
const FloridaQueues=(()=>{
  const finite=Number.isFinite, eps=1e-8;
  const paired=(r,k)=>finite(r.errors[k].before)&&finite(r.errors[k].after);
  const mean=(list,fn)=>list.length?list.reduce((n,x)=>n+fn(x),0)/list.length:null;
  const change=(r,k)=>paired(r,k)?Math.abs(r.errors[k].after)-Math.abs(r.errors[k].before):null;
  const length=x=>finite(x)&&x>=0&&x<=60;

  // For a shared reference x, |after-x|-|before-x| is monotone, with
  // constant tails. Its extrema on a closed interval are at the two ends.
  function bounds(before,after,observed,radius=12){
    if(![before,after,observed].every(length)||!finite(radius)||radius<0)
      throw Error('Expected queue lengths in [0,60] m and a nonnegative radius');
    const f=x=>Math.abs(after-x)-Math.abs(before-x);
    const a=f(Math.max(0,observed-radius)),b=f(Math.min(60,observed+radius));
    return {low:Math.min(a,b),high:Math.max(a,b)};
  }

  function metric(rows,k){
    const before=mean(rows,r=>Math.abs(r.errors[k].before)),after=mean(rows,r=>Math.abs(r.errors[k].after));
    return {n:rows.length,before,after,change:rows.length?after-before:null,
      biasBefore:mean(rows,r=>r.errors[k].before),biasAfter:mean(rows,r=>r.errors[k].after)};
  }

  function summarize(rows){
    const q=rows.filter(r=>paired(r,'queue')),d=rows.filter(r=>paired(r,'delay'));
    const both=q.filter(r=>paired(r,'delay')),zero=q.filter(r=>r.observed.queue===0);
    const spans=q.map(r=>bounds(r.before.queue,r.after.queue,r.observed.queue));
    const moving=q.filter(r=>Math.abs(r.after.queue-r.before.queue)>eps);
    const improved=q.filter(r=>change(r,'queue')< -eps).length;
    const worse=q.filter(r=>change(r,'queue')>eps).length;
    const capped=(k)=>q.filter(r=>r[k].queue===60).length;
    return {total:rows.length,queue:metric(q,'queue'),delay:metric(d,'delay'),
      jointQueue:metric(both,'queue'),jointDelay:metric(both,'delay'),
      count:metric(rows.filter(r=>paired(r,'count')),'count'),
      recordedZero:zero.length,zeroDelayPositive:zero.filter(r=>r.observed.delay>0).length,
      delayAtZero:mean(zero,r=>r.observed.delay),zeroQueue:metric(zero,'queue'),
      nonzeroQueue:metric(q.filter(r=>r.observed.queue>0),'queue'),
      capBefore:capped('before'),capAfter:capped('after'),capRecorded:capped('observed'),
      capBoth:q.filter(r=>r.before.queue===60&&r.after.queue===60).length,
      changed:moving.length,improved,worse,tied:q.length-improved-worse,
      opposite:both.filter(r=>Math.abs(change(r,'queue'))>eps&&Math.abs(change(r,'delay'))>eps&&
        Math.sign(change(r,'queue'))!==Math.sign(change(r,'delay'))).length,
      low:mean(spans,x=>x.low),high:mean(spans,x=>x.high)};
  }

  function changes(rows){
    return rows.filter(r=>paired(r,'queue')&&Math.abs(r.after.queue-r.before.queue)>eps)
      .sort((a,b)=>a.bin-b.bin||a.i-b.i);
  }
  function verifyEvidence(source,nov){
    if(source?.version!==1||source.start!==nov.start||!Array.isArray(source.rows))return false;
    const list=nov.rows.filter(r=>paired(r,'queue'));
    if(source.rows.length!==list.length||!list.length)return false;
    const keys=new Set();
    for(const a of source.rows){
      const row=list.find(r=>r.i===a.i&&r.direction===a.direction&&r.bin===a.bin);
      if(!row||row.observed.coveredSeconds!==300||row.observed.n!==a.complete||
         !length(row.observed.queue)||!length(a.queue)||Math.abs(row.observed.queue-a.queue)>eps)return false;
      const times=[a.near,a.eligible,a.consistent,a.turns];
      if(!times.every(x=>Number.isInteger(x)&&x>=0&&x<=300)||a.near>a.eligible||a.consistent>a.eligible||
         (a.near>=15)!==(a.queue>0))return false;
      if(a.eligible<15?a.fifteenth!==null:!length(a.fifteenth)||(a.fifteenth<=12)!==(a.near>=15))return false;
      keys.add([a.i,a.direction,a.bin].join('|'));
    }
    return keys.size===list.length;
  }
  return {summarize,bounds,changes,change,verifyEvidence};
})();
if(typeof module!=='undefined')module.exports=FloridaQueues;
