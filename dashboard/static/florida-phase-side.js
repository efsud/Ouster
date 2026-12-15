'use strict';
// Bound side demand that cannot clear a shared stop, even without downstream blocking.
const FloridaSide=(()=>{
  const eps=1e-6;
  const check=x=>{if(!x)throw Error('Inconsistent side movement opportunities');};
  const near=(x,y)=>check(Math.abs(x-y)<eps);
  const sum=xs=>xs.reduce((s,v)=>s+v,0);
  const subsets=Array.from({length:8},(_,u)=>Array.from({length:8},(_,v)=>v).filter(v=>(v&u)===v));

  // Exact minimum unfinished mass in a relaxation. At the stop a movement can
  // keep an arbitrary balance from one step to the next. In a finite cut a
  // movement on the source side must therefore stay there on all later steps.
  function screen({mix,initial,rate,cap,lag,storage},masks,cuts){
    check(mix.length===3&&[...mix,rate,initial,storage,cap].every(x=>Number.isFinite(x)&&x>=0));
    near(sum(mix),1);
    check(cap>0&&Number.isInteger(lag)&&lag>=0&&masks.length>0);
    check(cuts.length&&cuts.every((t,j)=>Number.isInteger(t)&&t>0&&t<=masks.length&&(!j||t>cuts[j-1])));
    const share=subsets.map((_,u)=>sum(mix.map((x,m)=>(u&(1<<m))?x:0)));
    const union=Array(8).fill(0),result={},requested=new Set(cuts);
    let balance=Array(8).fill(-Infinity);
    balance[0]=0;
    for(let t=0;t<masks.length;t++){
      const available=masks[t];
      check(Number.isInteger(available)&&available>=0&&available<8);
      const released=t<lag?0:rate+(t===lag?initial:0);
      const next=[];
      for(let u=0;u<8;u++){
        let prior=-Infinity;
        for(const v of subsets[u])prior=Math.max(prior,balance[v]);
        const open=Boolean(available&u);
        if(open)union[u]++;
        next.push(prior+released*share[u]-(open?cap:0));
      }
      balance=next;
      const n=t+1;
      if(!requested.has(n))continue;
      const required=initial+n*rate;
      const deficits=union.map((s,u)=>required*share[u]-cap*s);
      const staticFloor=Math.max(...deficits);
      const late=n<=lag?required:lag*rate;
      const remaining=Math.max(...balance)+late;
      check(remaining+eps>=staticFloor&&remaining<=required+eps);
      result[n]={required,green:union[7],staticFloor,subset:deficits.indexOf(staticFloor),
        remaining,external:Math.max(0,remaining-storage)};
    }
    return result;
  }

  function masksFor(runs,phases,mix){
    check(phases.length===3&&phases.every(x=>Number.isInteger(x)&&x>=1&&x<=8));
    const replay=[],optimistic=[];
    for(const [seconds,state] of runs){
      check(Number.isInteger(seconds)&&seconds>0&&replay.length+seconds<=3600&&/^[GRY?]{8}$/.test(state));
      let green=0,unknown=0;
      for(let m=0;m<3;m++)if(mix[m]>0){
        const c=state[phases[m]-1];
        if(c==='G')green|=1<<m;
        if(c==='?')unknown|=1<<m;
      }
      for(let j=0;j<seconds;j++){
        replay.push(green);
        optimistic.push(green|unknown);
      }
    }
    check(replay.length===3600);
    return {replay,optimistic};
  }

  function analyze(study,b,mesh,origins){
    const nov=study.periods.nov;
    check(nov.start===b.start&&b.start===origins.start&&b.end-b.start===3600);
    const cuts=[300,600,620,...Array.from({length:10},(_,i)=>900+i*300)];
    const sides={},totals={};
    for(const a of mesh.approaches.filter(x=>!x.main)){
      const k=a.key,p=origins.sides[k],stop=mesh.cells[a.stop[0]];
      check(a.external&&a.direct&&a.assumed&&p&&a.inside.length===4);
      check(a.groupsByMove.every(ids=>ids.length===4&&ids.every((id,j)=>id===a.inside[j])));
      near(p.storage,sum(a.inside.map(id=>mesh.cells[id].storage)));
      near(p.cap,stop.capacity);
      near(sum(a.turnCounts),p.demand);
      const spec={mix:a.mix,initial:p.initial,rate:p.demand/3600,cap:p.cap,lag:4,storage:p.storage};
      const side=sides[k]={spec,phases:a.phases};
      for(const [mode,label] of [['before','prior'],['after','trial']]){
        const masks=masksFor(nov.evidence[a.i][label],a.phases,a.mix);
        const r=side[mode]={};
        for(const type of ['replay','optimistic'])r[type]=screen(spec,masks[type],cuts);
        for(const n of cuts){
          const x=r.replay[n],y=r.optimistic[n];
          check(y.green>=x.green&&x.remaining+eps>=y.remaining);
          x.unknown=masks.optimistic.slice(0,n).filter((v,t)=>v!==masks.replay[t]).length;
        }
        const hour=r.replay[3600],completed=b.side[mode][k].trips;
        const end=mode==='before'?p.before:[p.end,p.end];
        check(completed>=0&&completed<=hour.required-hour.remaining+eps);
        check(end[1]+eps>=hour.external&&end[1]<=hour.required-completed+eps);
        const row=totals[mode]??={required:0,completed:0,staticOutside:0,external:0,optimistic:0};
        row.required+=hour.required;
        row.completed+=completed;
        row.staticOutside+=Math.max(0,hour.staticFloor-p.storage);
        row.external+=hour.external;
        row.optimistic+=r.optimistic[3600].external;
      }
    }
    check(Object.keys(sides).length===13);
    return {start:b.start,sides,totals};
  }
  function explain(report,origins){
    const t=report.totals.after,q=origins.after.sideEnd;
    return 'With the recovered reports, even unlimited space downstream would leave at least '+
      t.external.toFixed(2)+' of the '+q.toFixed(2)+' side-street vehicle equivalents outside at hour end ('+
      (100*t.external/q).toFixed(1)+'%). Allowing every unknown indication to serve traffic lowers this minimum to '+
      t.optimistic.toFixed(2)+'. That extreme assumption only tests sensitivity to missing reports.';
  }
  function place(report,i,name,bin,stamp){
    const t=bin?bin*300:3600;
    const sides=['N','S'].map(dir=>{
      const a=report.sides[i+dir];
      if(!a)return '';
      const pair=sec=>a.before.replay[sec].external.toFixed(2)+' → '+a.after.replay[sec].external.toFixed(2);
      const r=a.after.replay[t];
      const gap=i===2&&!bin?' At 620 s the minimum was '+pair(620)+'.':'';
      return (dir==='N'?'From north':'From south')+' '+pair(t)+' ('+r.green+
        ' s of green for at least one movement, '+r.unknown+' s with a missing indication after recovery).'+gap;
    }).filter(Boolean);
    const time=stamp?stamp(report.start+t)+' Eastern ('+t+' s)':t+' s';
    return name+' · Minimum waiting outside at '+time+', before → with recovered reports. '+
      sides.join(' ')+' A zero leaves open whether the queue cleared. Green and missing times can overlap across movements.';
  }
  return {screen,masksFor,analyze,explain,place};
})();
if(typeof module!=='undefined')module.exports=FloridaSide;
