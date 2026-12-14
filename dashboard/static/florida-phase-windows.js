/* Equal-weight comparisons on existing full-hour pairs. Changing the
 * displayed window never restarts the model or changes the signal clock. */
'use strict';
const PhaseWindows=(()=>{
  const finite=Number.isFinite;
  const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0);
  const inPair=(r,k)=>finite(r.errors[k].before)&&finite(r.errors[k].after);
  const sparse=r=>Math.min(r.before.trips,r.after.trips)<15;
  const added=r=>!finite(r.errors.delay.before)&&finite(r.errors.delay.after);
  function score(rows,k){
    const selected=rows.filter(r=>inPair(r,k)),n=selected.length;
    const a=sum(selected,r=>Math.abs(r.errors[k].before));
    const b=sum(selected,r=>Math.abs(r.errors[k].after));
    return {n,before:n?a/n:null,after:n?b/n:null,change:n?(b-a)/n:null,totalChange:b-a,
      gain:rows.filter(r=>!finite(r.errors[k].before)&&finite(r.errors[k].after)).length,
      loss:rows.filter(r=>finite(r.errors[k].before)&&!finite(r.errors[k].after)).length};
  }

  function period(rows,first,last){
    const window=rows.filter(r=>r.bin>=first&&r.bin<=last);
    const east=window.filter(r=>r.direction==='eastbound'),west=window.filter(r=>r.direction==='westbound');
    const delay=score(window,'delay'),eb=score(east,'count'),wb=score(west,'count');
    const supported=[delay,eb,wb].every(x=>x.n>0&&x.loss===0);
    return {first,last,delay,eb,wb,eastDelay:score(east,'delay'),westDelay:score(west,'delay'),
      passes:supported&&delay.change< -1e-8&&eb.change<=1e-8&&wb.change<=1e-8};
  }

  function analyze(rows){
    const few=rows.filter(r=>inPair(r,'delay')&&sparse(r)),gained=rows.filter(added);
    const common=rows.filter(r=>!sparse(r));
    const selected=rows.filter(r=>added(r)||(inPair(r,'delay')&&sparse(r)))
      .sort((a,b)=>a.bin-b.bin||a.i-b.i);
    return {hour:period(rows,1,12),windows:[[1,2],[3,10],[11,12]].map(([i,j])=>period(rows,i,j)),
      sparse:score(few,'delay'),enough:score(common,'delay'),
      enoughWest:score(common.filter(r=>r.direction==='westbound'),'delay'),
      enoughEast:score(common.filter(r=>r.direction==='eastbound'),'delay'),
      gainedError:gained.length?sum(gained,r=>Math.abs(r.errors.delay.after))/gained.length:null,
      selected:selected.map(r=>({i:r.i,site:r.site,direction:r.direction,bin:r.bin,start:r.start,
        status:added(r)?'Trial only':'Low completions',measured:r.observed.n,before:r.before.trips,
        after:r.after.trips,oldError:inPair(r,'delay')?Math.abs(r.errors.delay.before):null,
        newError:Math.abs(r.errors.delay.after)}))};
  }

  // Starts at zero because the CTM only tags entries after the warm-up.
  function stocks(rows,arm){
    if(!['before','after'].includes(arm))throw Error('Unknown replay');
    const sorted=rows.slice().sort((a,b)=>a.bin-b.bin);
    if(sorted.length!==12||sorted.some((r,j)=>r.i!==sorted[0].i||
       r.direction!==sorted[0].direction||r.bin!==j+1))throw Error('Expected one complete approach');
    let stock=0;
    return sorted.map(r=>{
      const {count,trips}=r[arm];
      if(!finite(count)||!finite(trips)||count<0||trips<0)throw Error('Invalid simulated flow');
      stock+=count-trips;
      if(stock< -1e-6)throw Error('More tagged exits than entries');
      return Math.max(0,stock);
    });
  }
  return {analyze,period,stocks};
})();
if(typeof module!=='undefined')module.exports=PhaseWindows;
