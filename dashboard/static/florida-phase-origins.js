'use strict';
// Archived November source and cell balances. Every area uses beginning-of-step stock.
const FloridaOrigins=(()=>{
  const eps=1e-6,valid=x=>Number.isFinite(x)&&x>=-eps;
  const sum=(rows,f=x=>x)=>rows.reduce((s,v)=>s+f(v),0);
  const check=v=>{if(!v)throw Error('Incompatible source accounting');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const modes=['before','after'];
  const signature=(b,inputs)=>JSON.stringify([b.start,b.end,b.density,b.rows,b.checks,b.side,inputs]);

  // Relax receiving supply to any value from zero to the entry capacity.
  // The first and last cuts are known or bounded. Time excludes the last cut.
  function envelope(n,start,rate,cap,finish){
    check(Number.isInteger(n)&&n>0&&Array.isArray(finish)&&[start,rate,cap,...finish].every(valid)&&finish.length===2);
    const [low,high]=finish;
    check(low<=high+eps&&low<=start+n*rate+eps&&high>=start+n*(rate-cap)-eps);
    let min=0,max=0;
    for(let t=0;t<n;t++){
      const x=Math.max(0,start+t*(rate-cap),low-(n-t)*rate);
      const y=Math.min(start+t*rate,high+(n-t)*(cap-rate));
      check(x<=y+eps);
      min+=x;max+=Math.max(0,y);
    }
    return [min,Math.max(min,max)];
  }

  function tighten(limits,total){
    const parts=Object.values(limits);
    check(valid(total)&&parts.length&&parts.every(([a,b])=>valid(a)&&valid(b)&&a<=b+eps));
    const lo=sum(parts,v=>v[0]),hi=sum(parts,v=>v[1]);
    check(lo<=total+eps&&total<=hi+eps);
    return Object.fromEntries(Object.entries(limits).map(([k,[a,b]])=>{
      const lower=Math.max(a,total-hi+b),upper=Math.min(b,total-lo+a);
      return [k,[lower,Math.max(lower,upper)]];
    }));
  }

  function integrate(mesh,bands,accounting,k){
    check(bands.length===12&&mesh.cells.length===217);
    const groups=['eastSegment','eastLink','westSegment','westLink','side'];
    const bins=bands.map((density,j)=>{
      const row=Object.fromEntries(groups.map(key=>[key,0]));
      check(density.length===mesh.cells.length);
      for(const [index,c] of mesh.cells.entries()){
        const stock=density[index]*c.dx*c.lanes/1000;
        check(index===c.id&&valid(stock)&&stock<=c.storage+eps);
        const dir={W:'east',E:'west'}[c.approach[1]];
        check(dir||c.inside&&'NS'.includes(c.approach[1]));
        row[dir?dir+(c.inside?'Segment':'Link'):'side']+=stock*300;
      }
      for(const dir of ['east','west']){
        const segment=sum(Array.from({length:7},(_,i)=>accounting.approaches[i+'-'+dir+'bound'].bins[j][k].presence));
        near(row[dir+'Segment'],segment);
      }
      row.total=sum(Object.values(row));
      return row;
    });
    const hour=Object.fromEntries([...groups,'total'].map(g=>[g,sum(bins,r=>r[g])/3600]));
    return {bins,hour};
  }

  function analyze(b,mesh,inputs,accounting){
    check(accounting.start===b.start&&b.end-b.start===3600);
    const origins=mesh.approaches.filter(a=>a.external);
    check(origins.length===15&&Object.keys(inputs).length===15);
    near(b.checks.before.initial,b.checks.after.initial);
    near(b.checks.before.entered,b.checks.after.entered);
    const result={start:b.start,sides:{},arterial:{}};
    for(const k of modes){
      const v=b.checks[k];
      near(v.initial+v.entered-v.exited,v.final);
      check([v.initial,v.entered,v.exited,v.final,v.originBacklog].every(valid)&&v.final>=v.originBacklog);
      result[k]={...integrate(mesh,b.density[k],accounting,k),sources:v.originBacklog,
        road:v.final-v.originBacklog,exited:v.exited,sideEnd:v.originBacklog,waiting:[0,0]};
    }
    let demand=0,warm=0;
    const ranges={};
    for(const a of origins){
      const {key}=a,p=inputs[key];
      check(a.direct&&p&&[p.initial,p.demand,p.end].every(valid));
      const heads=[...new Set(a.head.filter((_,m)=>a.mix[m]>0))];
      const cap=sum(heads,id=>mesh.cells[id].capacity);
      const storage=sum(a.inside,id=>mesh.cells[id].storage);
      demand+=p.demand;warm+=p.initial;
      if(a.main){
        check(['0W','6E'].includes(key));
        const dir=key==='0W'?'eastbound':'westbound';
        const rows=b.rows.filter(r=>r.direction===dir&&r.i===a.i).sort((x,y)=>x.bin-y.bin);
        check(rows.length===12&&rows.every((r,j)=>r.boundary&&r.bin===j+1&&valid(r.observed.count)));
        near(sum(rows,r=>r.observed.count),p.demand);
        const v=result.arterial[key]={initial:p.initial,demand:p.demand};
        for(const k of modes){
          let queue=p.initial;
          v[k]=rows.map(r=>{
            const start=queue,arrival=r.observed.count,entered=r[k].count;
            check(valid(entered)&&entered<=cap*300+eps);
            queue+=arrival-entered;
            check(valid(queue));
            const end=Math.max(0,queue);
            const wait=envelope(300,start,arrival/300,cap,[end,end]);
            for(let j=0;j<2;j++)result[k].waiting[j]+=wait[j]/3600;
            return {arrival,entered,end,wait};
          });
          result[k].sideEnd-=v[k].at(-1).end;
        }
        near(v.after.at(-1).end,p.end);
      }else{
        check(heads.length===1&&a.length===60);
        // A source entry immediately crosses the outside edge of the 60 m
        // segment. Since new completions are tagged, their unsatisfied
        // balance can only be in these cells or waiting outside.
        const remaining=k=>p.initial+p.demand-b.side[k][key].trips;
        const old=remaining('before'),current=remaining('after')-p.end;
        check(valid(old)&&valid(current)&&current<=storage+eps);
        ranges[key]=[Math.max(0,old-storage),Math.max(0,old)];
        result.sides[key]={...p,cap,storage};
      }
    }
    near(demand,b.checks.before.entered);
    check(warm<=b.checks.before.initial+eps);
    result.warm=warm;result.demand=demand;
    const limits=tighten(ranges,result.before.sideEnd);
    near(sum(Object.values(result.sides),p=>p.end),result.after.sideEnd);
    for(const [key,p] of Object.entries(result.sides)){
      p.before=limits[key];
      for(const k of modes){
        const end=k==='before'?p.before:[p.end,p.end];
        const wait=envelope(3600,p.initial,p.demand/3600,p.cap,end);
        for(let j=0;j<2;j++)result[k].waiting[j]+=wait[j]/3600;
      }
    }
    for(const k of modes){
      const v=result[k];
      v.system=v.waiting.map(x=>x+v.hour.total);
    }
    return result;
  }

  async function verify(report,b){
    if(report?.version!==1||!report.inputs)return false;
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature(b,report.inputs)));
    return report.key===Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
  }
  const fixed=x=>x.toFixed(2);
  function sideCell(p){
    const [lo,hi]=p.before;
    const low=(Math.floor(100*lo)/100).toFixed(2),high=(Math.ceil(100*hi)/100).toFixed(2);
    return low+'–'+high+' → '+fixed(p.end);
  }
  function finding(report){
    const a=report.before,b=report.after;
    return 'At the end of the hour, '+fixed(a.sideEnd)+' → '+fixed(b.sideEnd)+
      ' vehicle equivalents were still waiting to enter from side streets. That accounts for '+
      (100*b.sideEnd/b.sources).toFixed(1)+'% of the '+fixed(b.sources)+
      ' vehicle equivalents waiting outside all modeled roads with recovered reports.';
  }
  function system(report){
    const a=report.before,b=report.after;
    return 'Across all 217 road cells, traffic spent '+fixed(a.hour.total)+' → '+fixed(b.hour.total)+
      ' vehicle-hours inside the network. These totals include travel and waiting on the roads. '+
      'They exclude waiting outside. The available records cannot establish the change in total time including those queues.';
  }
  function boundary(report,key,bin){
    const a=report?.arterial[key];
    if(!a||!Number.isInteger(bin)||bin<0||bin>12)return '';
    const j=(bin||12)-1;
    return ' At this boundary, '+fixed(a.before[j].end)+' → '+fixed(a.after[j].end)+
      ' vehicle equivalents were still waiting outside at the end of the '+(bin?'interval.':'hour.');
  }
  return {signature,envelope,tighten,analyze,verify,sideCell,finding,system,boundary};
})();
if(typeof module!=='undefined')module.exports=FloridaOrigins;
