'use strict';
const directions=['eastbound','westbound'];
const binSeconds=300;
function makeBlocks(s,attrs){
 const sites=s.sites.slice().sort((a,b)=>a.station_m-b.station_m);
 return sites.slice(1).map((right,i)=>{
  const left=sites[i],routes={};
  for(const direction of directions){
   const east=direction==='eastbound',sign=east?1:-1;
   const [from,to]=east?[left,right]:[right,left];
   const first=attrs[from.id+'|'+direction]||{},last=attrs[to.id+'|'+direction]||{};
   routes[direction]={sign,start:sign*from.station_m,end:sign*to.station_m-70,
    mph:first.mph>0&&first.mph===last.mph?first.mph:null,covered:[first.covered,last.covered],trips:[]};
  }
  return {from:left.id,to:right.id,routes};
 });
}
function collectBlockTrips(chain,blocks,seconds=3600){
 const directionsUsed=new Set(chain.map(o=>o.p.direction));
 for(const direction of directionsUsed){
  const sign=direction==='eastbound'?1:-1;
  const parts=chain.filter(o=>o.p.direction===direction);
  let low=Infinity,high=-Infinity;
  for(const {p} of parts)for(const point of p.points){
   const x=sign*point[1];if(x<low)low=x;if(x>high)high=x;
  }
  for(const block of blocks){
   const route=block.routes[direction];
   if(!route||low>=route.start||high<route.end||route.end<=route.start)continue;
   let enter=null,lastTime=null,lastX=null,slow=0,speedKnown=true,estimated=false;
   scan: for(const part of chain){
    if(part.p.direction!==direction){enter=null;lastTime=null;continue;}
    const p=part.p;
    for(let i=1;i<p.points.length;i++){
     const [t,x0]=p.points[i-1],[u,x1,sdkSpeed]=p.points[i],dt=u-t;
     const x=sign*x0,y=sign*x1;
     if(dt<=0||!Number.isFinite(dt)||!Number.isFinite(x)||!Number.isFinite(y)||(part.obs&&dt>3)){
      enter=null;lastTime=null;continue;
     }
     if(lastTime!==null&&(Math.abs(lastTime-t)>.07||Math.abs(lastX-x)>.12))enter=null;
     lastTime=u;lastX=y;
     const at=gate=>t+dt*(gate-x)/(y-x);
     if(enter===null && x<route.start && y>=route.start){
      enter=at(route.start);slow=0;speedKnown=true;estimated=false;
     }
     if(enter===null)continue;
     // A vehicle returning behind the first gate has left this traversal.
     if(y<route.start){enter=null;continue;}
     const finish=x<route.end && y>=route.end?at(route.end):null;
     const duration=Math.max(0,(finish??u)-Math.max(t,enter));
     if(duration>0){
      const speed=p.layer==='uncertain_between'?Math.abs(y-x)/dt:p.speed_available===false?null:sdkSpeed;
      estimated||=!part.obs;
      if(!Number.isFinite(speed)||speed<0)speedKnown=false;
      else if(speed<=2.5)slow+=duration;
     }
     if(finish!==null){
      if(enter>=0 && finish<seconds && finish>enter)route.trips.push({finish,estimated,
       delay:route.mph===null?null:finish-enter-(route.end-route.start)/(route.mph*.44704),stopped:speedKnown?slow:null});
      break scan;
     }
    }
   }
  }
 }
}
function compactApproach(p){
 return {v:p.v,entries:p.entries,controlN:p.controlN,stoppedN:p.stoppedN,queueN:p.audit.queueSeconds,
  arrivals:p.arrivals,pairedArrivals:p.pairedArrivals,cycles:p.cycles,laneGreen:p.laneGreen,
  departures:p.departures,expected:p.expected,used:p.used};
}
function blockPeriod(routes,lo,hi){
 let samples=0,estimated=0,delay=0,controlN=0,stopped=0,stoppedN=0,used=0;
 for(const r of routes){
  let covered=0;
  for(let i=lo;i<hi;i++)if(r.covered.every(c=>c?.[i]==='1'))covered++;
  if(covered<.8*(hi-lo))continue;
  const trips=r.trips.filter(t=>t.finish>=lo&&t.finish<hi);
  if(trips.length)used++;
  samples+=trips.length;
  for(const t of trips){
   estimated+=Number(t.estimated);
   if(t.delay!==null){delay+=t.delay;controlN++;}
   if(t.stopped!==null){stopped+=t.stopped;stoppedN++;}
  }
 }
 return {v:{volume:samples?samples*3600/(hi-lo):null,control:controlN?delay/controlN:null,stopped:stoppedN?stopped/stoppedN:null},
  samples,estimated,controlN,stoppedN,used,expected:routes.length};
}
function summarizeSpatial(s,approaches,blocks,summarize,livePeriod=null){
 function group(east,west,period){
  const result={};
  for(const [scope,items] of [['corridor',[east,west]],['eastbound',[east]],['westbound',[west]]]){
   if(livePeriod){
    if(scope!=='corridor')result[scope]={live:period(items,...livePeriod)};
    continue;
   }
   result[scope]={hour:period(items,0,3600),bins:Array.from({length:12},(_,i)=>period(items,i*binSeconds,(i+1)*binSeconds))};
  }
  return result;
 }
 const sites={};
 for(const site of s.sites)sites[site.id]=group(approaches.get(site.id+'|eastbound'),approaches.get(site.id+'|westbound'),
  (list,lo,hi)=>compactApproach(summarize(list,lo,hi)));
 return {sites,blocks:blocks.map(b=>({from:b.from,to:b.to,scopes:group(b.routes.eastbound,b.routes.westbound,blockPeriod)}))};
}
module.exports={makeBlocks,collectBlockTrips,summarizeSpatial,blockPeriod};
