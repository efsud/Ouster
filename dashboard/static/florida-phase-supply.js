'use strict';
// A posteriori bounds from archived stock and flow totals. No CTM replay.
const FloridaSupply=(()=>{
  const sum=(a,f=x=>x)=>a.reduce((s,x)=>s+f(x),0);
  const eps=1e-7,threshold=1e-6;
  const check=ok=>{if(!ok)throw Error('Incompatible westbound storage evidence');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const nonnegative=x=>Number.isFinite(x)&&x>=-eps;
  const up=x=>Math.ceil(x-eps),down=x=>Math.floor(x+eps);
  function range(lo,hi){
    check(Number.isInteger(lo)&&Number.isInteger(hi)&&0<=lo&&lo<=hi);
    return [lo,hi];
  }

  // z = head stock / head storage. At z > r, receiving is below capacity.
  // Over n seconds with g green, lo <= sum(z) <= hi. If j seconds of
  // the entire link reach 99%, the head also has a known minimum on them.
  function reduced(n,g,r,lo,hi,j=0,floor=0){
    check([n,g,j].every(Number.isInteger)&&n>0&&g>=0&&g<=n&&j>=0&&j<=n);
    check(r>0&&r<1&&floor>=0&&floor<=1&&nonnegative(lo)&&lo<=hi+eps&&hi<=n+eps);
    const overlap=Math.max(0,j+g-n);
    const nonGreen=Math.max(0,j-g)*floor;
    check(hi>=j*floor-eps);
    return range(Math.max(0,up((lo-n*r)/(1-r))+g-n,floor>r?overlap:0),
      Math.min(g,down((hi-nonGreen)/r)));
  }
  function slice(n,g,r,share,pct,jam){
    check(share>0&&share<=1&&nonnegative(pct)&&pct<=100+eps);
    const floor=Math.max(0,1-.01/share);
    const lo=Math.max(0,n*(1-(1-pct/100)/share),jam*floor);
    const hi=Math.min(n,n*pct/(100*share));
    const supply=reduced(n,g,r,lo,hi,jam,floor);
    return {n,g,lo,hi,supply};
  }

  // All three movements enter the shared Essex approach in fixed proportions.
  // Its initial stock might all be turning. Each block grants all new turns
  // up front and deducts only departures that cannot be through traffic.
  function turnBudget(upper,share,feed,service,downstream){
    check([upper,feed,service,downstream].every(nonnegative)&&share>=0&&share<=1);
    const peak=upper+feed*share;
    const through=Math.min(service,downstream);
    const next=peak-(service-through);
    check(nonnegative(next));
    return {peak,next:Math.max(0,next),through};
  }

  // b is a lower bound on sending rate per vehicle for any stock in [0,S].
  // Each unblocked green requires at least S - maxTurns units of stock
  // deficit plus actual through service divided by b (allowing threshold).
  function obstructed(g,supply,storage,b,deficit,turns,served){
    check(storage>0&&b>0&&[deficit,turns,served].every(nonnegative)&&supply[1]<=g);
    const required=storage-turns-threshold/b;
    const lower=required>0?Math.max(0,g-down((deficit+served/b+eps)/required)):0;
    return range(lower,supply[1]);
  }

  function layout(mesh,physics){
    check(Object.keys(physics).length===1&&physics.arterialCapacityVph===2300);
    const {approaches,cells,edges}=mesh;
    const a=approaches.find(a=>a.key==='3E'),to=approaches.find(a=>a.key==='2E');
    const link=cells.filter(c=>c.approach===to.key&&!c.inside);
    const head=cells[to.head[0]],stop=cells[a.stop[0]];
    check(link.length===8&&link[0]===head&&a.phases[0]===2&&!a.external&&!to.external);
    check(a.stop.every(x=>x===stop.id)&&a.head.every(x=>x===a.head[0]));
    check(a.turnCounts.join(',')==='1767,27,48'&&a.mix.length===3);
    const inputs=edges.filter(e=>e.to===a.head[0]);
    check(inputs.length>0&&!mesh.sources.some(e=>e.a.key===a.key));
    for(const e of inputs){
      const group=inputs.filter(x=>x.from===e.from&&x.m===e.m);
      check(e.from>=0&&group.length===3&&new Set(group.map(x=>x.newMove)).size===3);
      near(e.weight,a.mix[e.newMove]);
    }
    check(edges.every(e=>e.to<0||cells[e.to].approach!==a.key||e.to===a.head[0]||
      (e.from>=0&&cells[e.from].approach===a.key&&e.newMove===undefined)));
    const entries=edges.filter(e=>e.to===head.id);
    check(entries.length===3&&entries.every(e=>e.site===3&&[2,4,8].includes(e.phase)));
    const through=edges.filter(e=>e.from===stop.id&&e.m===0);
    check(through.length===1&&through[0].to===head.id&&through[0].weight===1&&through[0].phase===2);
    check(entries.filter(e=>e.phase===2).length===1);
    near(stop.capacity,head.capacity);
    const r=1-head.capacity*head.dx/(head.wave*head.storage);
    near(r,head.capacity*head.dx/(head.speed*head.storage));
    return {head,stop,link,r,share:head.storage/sum(link,c=>c.storage),
      turns:1-a.mix[0],b:Math.min(stop.speed/stop.dx,stop.capacity/stop.storage)};
  }
  const stock=(c,band)=>band[c.id]*c.lanes*c.dx/1000;
  function pieces(trace,clock,model){
    const u=trace['3E'].timeline,d=trace['2E'].timeline;
    check(u.length===120&&d.length===120);
    let turns=u[0].initial;
    return u.map((v,j)=>{
      const w=d[j],n=10;
      for(const [row,prev] of [[v,u[j-1]],[w,d[j-1]]]){
        check(row.lo===n*j&&row.hi===n*(j+1)&&[row.initial,row.final].every(nonnegative));
        if(prev)near(prev.final,row.initial);
        near(row.initial+row.feed-row.service,row.final);
      }
      const green=clock.slice(v.lo,v.hi).filter(x=>x[1]==='G').length;
      check(green===v.green);
      const info=turnBudget(turns,model.turns,v.feed,v.service,w.feed);
      turns=info.next;
      return {...slice(n,green,model.r,model.share,w.linkPct,w.jamSeconds),
        turns:info.peak,served:info.through,linkPct:w.linkPct};
    });
  }

  function windowBounds(model,band,clock,blocks){
    const {head,stop,r,link,b}=model,n=clock.length;
    const g=clock.filter(x=>x[1]==='G').length;
    const z=n*stock(head,band)/head.storage;
    check(nonnegative(stock(stop,band))&&stock(stop,band)<=stop.storage+eps);
    const plain=reduced(n,g,r,z,z);
    if(!blocks)return {g,supply:plain};
    check(sum(blocks,x=>x.g)===g&&sum(blocks,x=>x.n)===n);
    near(sum(blocks,x=>x.linkPct*x.n)/n,100*sum(link,c=>stock(c,band))/sum(link,c=>c.storage));
    check(z+eps>=sum(blocks,x=>x.lo)&&z<=sum(blocks,x=>x.hi)+eps);
    const supply=range(Math.max(plain[0],sum(blocks,x=>x.supply[0])),
      Math.min(plain[1],sum(blocks,x=>x.supply[1])));
    const turns=Math.max(0,...blocks.filter(x=>x.g).map(x=>x.turns));
    const served=sum(blocks,x=>x.g?x.served:0);
    const deficit=n*(stop.storage-stock(stop,band));
    const blocked=obstructed(g,supply,stop.storage,b,deficit,turns,served);
    return {g,supply,blocked,deficit,turns,served};
  }

  function analyze(study,boston,mesh){
    const base=study.periods.nov,model=layout(mesh,study.physics);
    check(study.geometry[3].name==='Essex Ave'&&study.geometry[2].name==='Renaissance Dr');
    check(base.start===boston.start&&base.end===boston.end&&base.end-base.start===3600);
    const source=base.evidence[3];
    check([base,boston].every(d=>d.rows.length===168&&d.rows.every(r=>
      r.start===base.start+(r.bin-1)*300&&(r.i!==3||r.direction!=='westbound'||r.phase===2))));
    check(JSON.stringify(source.prior)===JSON.stringify(source.trial));
    const clock=source.prior.flatMap(([n,s])=>Array(n).fill(s));
    check(clock.length===3600&&clock.every(s=>/^[RGY?]{8}$/.test(s)&&
      (s[1]!=='G'||(s[3]!=='G'&&s[7]!=='G'))));
    const result={start:base.start,critical:model.r};
    for(const k of ['before','after']){
      const blocks=pieces(boston.trace[k],clock,model);
      const bins=Array.from({length:4},(_,j)=>{
        const ticks=clock.slice(300*j,300*j+300);
        const original=windowBounds(model,base.density[k][j],ticks);
        const revised=windowBounds(model,boston.density[k][j],ticks,blocks.slice(j*30,j*30+30));
        return {original,revised};
      });
      const early=bins.slice(0,2).map(x=>x.revised);
      const tail=blocks.slice(60,62);
      const g=sum([...early,...tail],r=>r.g);
      check(g===boston.trace[k]['3E'].windows.at(-1).green);
      const supply=[0,1].map(i=>sum([...early,...tail],r=>r.supply[i]));
      // No separate 20-second mean stop stock was archived.
      const blocked=[sum(early,r=>r.blocked[0]),sum(early,r=>r.blocked[1])+sum(tail,r=>r.supply[1])];
      const free=blocks.slice(30,60).flatMap((p,j)=>p.g>p.supply[1]?
        [{lo:300+10*j,green:p.g,min:p.g-p.supply[1]}]:[]);
      result[k]={bins,free,gap:{g,supply,blocked}};
    }
    return result;
  }

  const span=([lo,hi])=>lo===hi?String(lo):lo+'–'+hi;
  const pair=(a,b)=>'<span>'+span(a)+' → '+span(b)+'</span>';
  function finding(report,stamp){
    const a=report.before.bins[1].revised,b=report.after.bins[1].revised;
    const gain=a.blocked[0]-b.blocked[1];
    return 'From '+stamp(report.start+300)+' to '+stamp(report.start+600)+
      ' the CTM used '+a.g+' seconds of westbound green at Essex in both runs. '+
      'The CTM held back some through traffic during '+span(a.blocked)+' of those seconds before recovery and '+
      span(b.blocked)+' afterward. '+(gain>0?'At least '+gain+' fewer green seconds experienced blocking.':
      'The ranges overlap, so these records cannot establish a reduction.');
  }
  function display(report,chosen,stamp,grid,tr,go){
    const $=id=>document.getElementById(id);
    $('supply').hidden=!report;
    if(!report)return;
    $('supplyFinding').textContent=finding(report,stamp);
    const pieces=report.after.free.map(p=>stamp(report.start+p.lo)+' ('+p.min+' of '+p.green+' green seconds)');
    $('supplyEvidence').textContent=pieces.length?'With recovered reports, the downstream cell had its full receiving capacity for at least the amounts shown in these ten-second windows starting at '+pieces.join(', ')+'.':'';
    const head=['Essex WB · Eastern','P2 green · s','Reduced supply · original demand',
      'Reduced supply · revised demand','Through flow blocked · revised demand'];
    const rows=report.before.bins.map((a,j)=>{
      const b=report.after.bins[j];
      return tr(['<button data-supply="'+(j+1)+'">'+stamp(report.start+300*j)+'</button>',
        a.revised.g,pair(a.original.supply,b.original.supply),
        pair(a.revised.supply,b.revised.supply),pair(a.revised.blocked,b.revised.blocked)],chosen===j+1);
    });
    const a=report.before.gap,b=report.after.gap;
    rows.push(tr(['First 620 s',a.g,'—',pair(a.supply,b.supply),pair(a.blocked,b.blocked)]));
    $('supplyRows').innerHTML=grid(head,rows);
    for(const row of $('supplyRows').querySelectorAll('tbody tr')){
      [...row.cells].forEach((v,i)=>{v.dataset.label=head[i];});
    }
    for(const el of $('supplyRows').querySelectorAll('button'))el.onclick=()=>go(+el.dataset.supply);
  }
  return {reduced,slice,turnBudget,obstructed,layout,windowBounds,analyze,display,finding};
})();
if(typeof module!=='undefined')module.exports=FloridaSupply;
