'use strict';
// Exterior sources only. Infer limits from the saved mean first-cell stock.
// The frozen CTM is never advanced here.
const FloridaHead=(()=>{
  const eps=1e-6;
  const check=x=>{if(!x)throw Error('Invalid first-cell source evidence');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
  const total=xs=>xs.reduce(plus,[0,0]);
  function intersect(a,b){
    const lo=Math.max(0,a[0],b[0]),hi=Math.min(a[1],b[1]);
    check(Number.isFinite(lo)&&Number.isFinite(hi)&&lo<=hi+eps);
    return [lo,Math.max(lo,hi)];
  }

  // For t steps inside a block, at most D occupied-equivalent seconds and
  // L-D vacant-equivalent seconds can fall in those steps. If the queue ever
  // empties, the last busy period can only accumulate r*min(t,D).
  function transfer({length:L,rate:r,cap,full:h,occupied:D},t){
    const low=r*t-Math.min(cap*t,h*(L-D));
    const high=r*t-h*Math.max(0,t-D);
    const reset=r*Math.min(t,D);
    return {low,high,reset};
  }
  function advance(p,a,t){
    const {low,high,reset}=transfer(p,t);
    return [Math.max(0,a[0]+low),Math.max(a[1]+high,reset)];
  }
  function reverse(p,b,t){
    const {low,high,reset}=transfer(p,t);
    return [Math.max(0,b[0]-p.rate*t,b[0]>reset+eps?b[0]-high:0),b[1]-low];
  }

  // Interpolate the *queue bound* over each one-second step with reflection
  // at zero. Integrating q times the slope yields the square identity. The
  // last term allows for within-step clearing in the discrete stock sum.
  function squareUpper({rate:r,full:h,occupied:d},start,end){
    const peak=start+r*d;
    const area=(h*(start*d+r*d*d/2)+(start*start-end*end)/2)/(h-r);
    return area+(start-end)/2+peak/2;
  }

  function summarize(blocks,limits){
    check(blocks.length>0&&limits.length===blocks.length+1);
    const cuts=limits.map(x=>intersect(x,x));
    blocks.forEach((p,j)=>{
      const {length,rate,cap,full,occupied}=p;
      check([length,rate,cap,full,occupied].every(Number.isFinite)&&Number.isInteger(length)&&length>0);
      check(rate>=0&&rate<=cap&&cap<full&&occupied>=0&&occupied<=length);
      cuts[j+1]=intersect(cuts[j+1],advance(p,cuts[j],length));
    });
    for(let j=blocks.length-1;j>=0;j--){
      cuts[j]=intersect(cuts[j],reverse(blocks[j],cuts[j+1],blocks[j].length));
    }
    const bins=blocks.map((p,j)=>{
      const a=cuts[j],b=cuts[j+1];
      let box=[0,0];
      for(let t=0;t<p.length;t++){
        const q=intersect(advance(p,a,t),reverse(p,b,p.length-t));
        box=plus(box,q);
      }
      const upper=squareUpper(p,a[1],b[0]);
      return intersect(box,[0,upper]);
    });
    return {cuts,bins};
  }

  function heads(mesh,a){
    const map=new Map();
    for(const [m,id] of a.head.entries())if(a.mix[m]>0){
      map.set(id,(map.get(id)??0)+a.mix[m]);
    }
    near([...map.values()].reduce((s,x)=>s+x,0),1);
    return [...map].map(([id,share])=>{
      const c=mesh.cells[id],beta=c.wave/c.dx,alpha=c.speed/c.dx;
      check(a.external&&a.direct&&c.approach===a.key&&c.inside&&c.storage>0);
      check(beta>0&&beta<=1&&alpha>0&&alpha<=1);
      near(c.capacity/alpha+c.capacity/beta,c.storage);
      const incoming=mesh.edges.filter(e=>e.to===id);
      check(incoming.length===a.mix.filter((v,m)=>v>0&&a.head[m]===id).length);
      for(const e of incoming)check(e.from===-1&&e.enter===a.index&&mesh.sources[e.source].a===a);
      const out=mesh.edges.filter(e=>e.from===id);
      for(let m=0;m<3;m++)if(a.head[m]===id&&a.mix[m]>0){
        const route=out.filter(e=>e.m===m);
        check(route.length===1&&route[0].weight===1&&route[0].leave===undefined);
      }
      return {id,share,cap:c.capacity,full:beta*c.storage};
    });
  }

  function analyze(b,mesh,source,wait){
    check(wait.start===b.start&&source.start===b.start&&b.end-b.start===3600);
    const result={start:b.start};
    for(const mode of ['before','after']){
      const sides={},boundary={},s=wait[mode];
      for(const a of mesh.approaches.filter(x=>x.external)){
        const k=a.key,entry=heads(mesh,a);
        const origin=a.main?source.arterial[k]:source.sides[k];
        const prior=a.main?origin[mode].map(x=>x.wait.map(v=>v/3600)):s.sides[k].bins;
        const rates=a.main?origin[mode].map(x=>x.arrival/300):Array(12).fill(origin.demand/3600);
        const end=mode==='after'?[origin.end,origin.end]:origin.before;
        const limits=[[origin.initial,origin.initial]];
        for(let j=0;j<12;j++){
          const x=a.main?origin[mode][j].end:null;
          limits.push(a.main?[Math.max(0,x),Math.max(0,x)]:j===11?end:[0,origin.initial+origin.demand]);
        }
        // Boston has two receiving cells. Each individual queue lies in
        // [0,total]. The split of the small nonzero cut remains unknown.
        if(entry.length!==1)check(k==='6E'&&entry.length===2);
        const parts=entry.map(h=>{
          const c=mesh.cells[h.id];
          const blocks=b.density[mode].map((row,j)=>{
            const x=row[h.id]*c.dx*c.lanes/1000/c.storage;
            check(x>=-eps&&x<=1+eps);
            return {length:300,rate:rates[j]*h.share,cap:h.cap,full:h.full,occupied:300*Math.min(1,Math.max(0,x))};
          });
          const cuts=entry.length===1?limits:limits.map(x=>[0,x[1]]);
          return {id:h.id,...summarize(blocks,cuts)};
        });
        const bins=prior.map((box,j)=>intersect(box,total(parts.map(p=>p.bins[j])).map(x=>x/3600)));
        const old=a.main?total(prior):s.sides[k].waiting;
        const item={cuts:limits.map((x,j)=>intersect(x,total(parts.map(p=>p.cuts[j])))),
          bins,waiting:intersect(old,total(bins))};
        if(a.main)boundary[k]=item;
        else sides[k]=item;
      }
      check(Object.keys(sides).length===13&&Object.keys(boundary).length===2);
      const arterial=total(Object.values(boundary).map(x=>x.waiting));
      const sideTime=total(Object.values(sides).map(x=>x.waiting));
      const waiting=plus(arterial,sideTime),road=s.road,system=waiting.map(v=>v+road);
      check(system[0]+eps>=s.system[0]&&system[1]<=s.system[1]+eps);
      result[mode]={sides,boundary,arterial,sideTime,road,waiting,system};
    }
    return result;
  }
  const ranges=typeof module!=='undefined'?require('./florida-phase-wait.js'):FloridaWait;
  function summary(report){
    const a=report.before,b=report.after;
    const gap=Math.floor((a.system[0]-b.system[1])*10)/10;
    return 'Time on the roads fell from '+a.road.toFixed(2)+' to '+b.road.toFixed(2)+' vehicle-hours. '+
      'Including waiting outside all 15 entrances, the first-cell densities constrain total time to '+
      ranges.range(a.system)+' before and '+ranges.range(b.system)+' vehicle-hours with recovered reports. '+
      (gap>0?'At least '+gap.toFixed(1)+' fewer vehicle-hours in this replay. ':'These bounds do not establish a reduction. ')+
      'This compares modeled traffic during one hour with the same demand. No timing was changed.';
  }
  function boundary(report,key,bin){
    if(!report?.before.boundary[key]||!Number.isInteger(bin)||bin<0||bin>12)return '';
    const cost=mode=>{
      const x=report[mode].boundary[key];
      return ranges.range(bin?x.bins[bin-1]:x.waiting);
    };
    return ' At this entrance, time spent waiting outside during the '+(bin?'interval':'hour')+
      ' was bounded by '+cost('before')+' → '+cost('after')+' vehicle-hours.';
  }
  return {transfer,advance,reverse,squareUpper,summarize,heads,analyze,summary,boundary};
})();
if(typeof module!=='undefined')module.exports=FloridaHead;
