'use strict';
// Audit archived five-minute CTM summaries. No new scores or replay.
const FloridaAccounting=(()=>{
  const windows=typeof module!=='undefined'?require('./florida-phase-windows.js'):PhaseWindows;
  const eps=1e-6,finite=Number.isFinite,ok=x=>finite(x)&&x>=-eps;
  const check=x=>{if(!x)throw Error('Inconsistent 60 m time accounting');};
  const sum=(rows,fn)=>rows.reduce((s,v)=>s+fn(v),0);
  const near=(a,b)=>check(Math.abs(a-b)<eps);

  // Among the entries to date, keeping only the youngest possible stock
  // gives a lower age bound. Keep the oldest for the opposite bound.
  function ages(entries,left){
    check(entries.length&&entries.every(ok)&&ok(left));
    const bound=oldest=>{
      let need=Math.max(0,left),age=0;
      for(let j=0;j<entries.length;j++){
        const i=oldest?j:entries.length-1-j;
        const kept=Math.min(need,entries[i]);
        age+=kept*(300*(entries.length-i-1)+(oldest?299:0));
        need-=kept;
      }
      near(need,0);return age;
    };
    return [bound(false),bound(true)];
  }

  function account(rows,capacity,free){
    check(rows.length&&capacity>0&&free>0);
    const entries=[];
    let lo=0,hi=capacity,left=0,exited=0,early=0,late=0,residual=0;
    const parts=rows.map((v,j)=>{
      const {count,trips,exits,delaySeconds,presence}=v;
      check([count,trips,exits,presence].every(ok)&&finite(delaySeconds)&&presence<=300*capacity+eps);
      if(v.delay!==null)near(trips*v.delay,delaySeconds);
      check((trips>=1)===(v.delay!==null));
      const travel=delaySeconds+free*trips,warm=exits-trips;
      check(ok(travel)&&ok(warm));
      entries.push(count);
      left+=count-trips;
      check(ok(left)&&left<=capacity+eps);
      const [youngest,oldest]=ages(entries,left);
      // For every initially present vehicle, allow 300 s in each bin,
      // then deduct time after it exits. Its last bin contributes 1..300 s.
      early+=300*exited+299*warm;
      late+=300*exited;
      exited+=warm;
      residual+=presence-travel;
      const elapsed=300*(j+1);
      lo=Math.max(lo,exited,(residual-oldest+late)/elapsed);
      hi=Math.min(hi,capacity-left+exited,(residual-youngest+early)/elapsed);
      check(lo<=hi+eps&&ok(residual));
      return {presence,travel,delaySeconds,trips,unfinished:Math.max(0,left),
        warmExits:warm,prefixResidual:residual,youngest,oldest};
    });
    return {parts,initial:[lo,Math.max(lo,hi)]};
  }

  function scope(rows,key,density,a,cells){
    const ids=a.inside;
    check(new Set(ids).size===ids.length&&ids.length>0&&a.measurementLength===undefined);
    for(const path of a.groupsByMove){
      near(sum(path,i=>cells[i].dx),60);
      check(path.every(i=>ids.includes(i)));
    }
    const capacity=sum(ids,i=>cells[i].storage);
    const args=rows.map((r,j)=>{
      const presence=sum(ids,i=>{
        const c=cells[i],stock=density[j][i]*c.dx*c.lanes/1000;
        check(c.inside&&c.approach===a.key&&ok(stock)&&stock<=c.storage+eps);
        return stock*300;
      });
      return {...r[key],presence};
    });
    const result=account(args,capacity,60/a.speed);
    const masses=windows.stocks(rows,key);
    for(const [j,b] of result.parts.entries())near(b.unfinished,masses[j]);
    return result;
  }

  function compare(r,before,after){
    const a=r.before,b=r.after,e=r.errors.delay;
    const paired=finite(e.before)&&finite(e.after);
    if(paired){
      check([a.delay,b.delay,r.observed.delay].every(finite));
      near(a.delay-r.observed.delay,e.before);near(b.delay-r.observed.delay,e.after);
    }
    const lowerMean=finite(a.delay)&&finite(b.delay)&&a.delay>b.delay+eps;
    const higherTotal=after.delaySeconds>before.delaySeconds+eps;
    const gain=paired?Math.abs(e.before)-Math.abs(e.after):null;
    const sparse=Math.min(a.trips,b.trips)<15;
    const result={bin:r.bin,paired,sparse,gain,before,after,lowerMean,higherTotal};
    if(finite(a.delay)&&finite(b.delay)){
      // Symmetric two-factor decomposition of the change in total delay.
      result.meanEffect=(b.delay-a.delay)*(b.trips+a.trips)/2;
      result.volumeEffect=(b.trips-a.trips)*(b.delay+a.delay)/2;
      near(result.meanEffect+result.volumeEffect,after.delaySeconds-before.delaySeconds);
    }
    return result;
  }

  function analyze(study,boston,mesh){
    check(study.periods.nov.start===boston.start&&boston.rows.length===168&&boston.end-boston.start===3600);
    const approaches={},all=[];
    for(const a of mesh.approaches.filter(v=>v.main)){
      const direction=a.arm==='E'?'westbound':'eastbound';
      const rows=boston.rows.filter(r=>r.i===a.i&&r.direction===direction).sort((x,y)=>x.bin-y.bin);
      check(rows.length===12&&rows.every((r,j)=>r.bin===j+1&&r.start===boston.start+300*j&&r.site===study.geometry[a.i].name));
      const one=k=>scope(rows,k,boston.density[k],a,mesh.cells);
      const x=one('before'),y=one('after');
      // Both runs share the warm-up with the same geometry and input demand.
      const initial=[Math.max(x.initial[0],y.initial[0]),Math.min(x.initial[1],y.initial[1])];
      check(initial[0]<=initial[1]+eps);
      initial[1]=Math.max(...initial);
      const bins=rows.map((r,j)=>compare(r,x.parts[j],y.parts[j]));
      approaches[a.i+'-'+direction]={initial,bins};
      all.push(...bins);
    }
    check(all.length===168&&Object.keys(approaches).length===14);
    const studyWindows=windows.analyze(boston.rows),{delay,eb,wb}=studyWindows.hour;
    for(const [s,key] of [[delay,'delay'],[eb,'east'],[wb,'west']]){
      const v=boston.summary[key];
      check(s.n===v.n&&s.loss===v.loss&&s.gain===v.gain);
      near(s.before,v.before);near(s.after,v.after);
    }
    const paired=all.filter(r=>r.paired),reversals=paired.filter(r=>r.lowerMean&&r.higherTotal);
    const low=paired.filter(r=>r.sparse),net=sum(paired,r=>r.gain);
    near(net,-delay.totalChange);
    return {start:boston.start,approaches,summary:{delay,eb,wb,net,
      sparse:studyWindows.sparse,enough:studyWindows.enough,
      lowGain:sum(low,r=>r.gain),opposite:reversals.length,better:reversals.filter(r=>r.gain>eps).length,
      oppositeGain:sum(reversals,r=>r.gain),moreTime:reversals.filter(r=>r.after.presence>r.before.presence+eps).length}};
  }
  const fmt=x=>Math.abs(x)<eps?'0':Math.abs(x)<.005?'<0.01':x.toLocaleString('en-US',{maximumFractionDigits:2,minimumFractionDigits:2});
  function describe(data,site,dir,bin){
    const view=data?.approaches[site+'-'+dir];
    if(!view||!Number.isInteger(bin)||bin<0||bin>12)return '';
    const rows=bin?[view.bins[bin-1]]:view.bins,last=rows.at(-1);
    const pair=f=>['before','after'].map(f).map(fmt).join(' → ');
    const totals=key=>pair(k=>sum(rows,r=>r[k][key]));
    const change=bin&&last.higherTotal&&last.lowerMean;
    return 'CTM before → with reports · Completed trips '+totals('trips')+
      ' · Entered this hour and still inside at the end '+pair(k=>last[k].unfinished)+
      '. Total delay on trips finishing here was '+totals('delaySeconds')+' vehicle-seconds. '+
      'Time spent in the 60 m segment by all traffic was '+totals('presence')+' vehicle-seconds.'+
      (change?' More trips finished, so total delay rose even as mean delay fell.':'')+
      (!bin?' These totals cover all 12 intervals, including any excluded from error scoring.':'')+
      (bin&&last.sparse?' At least one run had fewer than 15 completions.':'');
  }
  function sensitivity(s){
    const d=s.delay;
    if(!s.sparse.n||!s.enough.n||s.net<=eps||s.enough.before<=s.enough.after)return '';
    return 'In the revised Boston comparison, '+s.sparse.n+' of '+d.n+
      ' paired intervals had fewer than 15 simulated completions in at least one run. These intervals account for '+
      (100*s.lowGain/s.net).toFixed(1)+'% of the net reduction in absolute delay error. '+
      'On the other '+s.enough.n+' pairs, delay error still falls from '+fmt(s.enough.before)+' to '+
      fmt(s.enough.after)+' s/vehicle. All pairs remain in the published comparison.';
  }
  return {ages,account,compare,analyze,describe,sensitivity};
})();
if(typeof module!=='undefined')module.exports=FloridaAccounting;
