'use strict';
const fs=require('node:fs');
const {makeBlocks,collectBlockTrips,summarizeSpatial}=require('./florida_spatial_kpis.cjs');
const {verify}=require('./verify_florida_kpi_matches.cjs');
const {review}=require('../dashboard/static/florida-access.js');
const {build}=require('../dashboard/static/uncertain-connections.js');
const inventory=require('../dashboard/static/sr436-access.json');
const directions=['eastbound','westbound'];
const vehicles=new Set(['1','2','3','4','5','6','7','8','9','15']);
const entry=-70,stop=-10,exit=0,crawl=2.5;
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
function p95(a){
 if(!a.length)return null;
 a.sort((x,y)=>x-y);const i=.95*(a.length-1),j=Math.floor(i);
 return a[j]+(i-j)*(a[Math.ceil(i)]-a[j]);
}
function crossing(a,b,x){
 return a[1]<x && b[1]>=x?a[0]+(b[0]-a[0])*(x-a[1])/(b[1]-a[1]):null;
}
function network(s,layers){
 const nodes=[],lookup=new Map(),bySite=new Map(),next=new Map(),incoming=new Set(),audit={};
 function indexKey(sid,end,t){return [sid,end,Math.floor(t*10)].join('|');}
 for(const site of s.sites){
  const ids=[];bySite.set(site.id,ids);
  for(const [i,tr] of site.tracks.entries()){
   if(tr.method||!vehicles.has(String(tr.class_type))||!directions.includes(tr.direction)||tr.points.length<2)continue;
   const id=nodes.length;ids[i]=id;nodes.push({tr,site:site.id,id});
   for(const end of [0,1]){
    const p=tr.points.at(end?-1:0),k=indexKey(site.id,end,p[0]);
    if(!lookup.has(k))lookup.set(k,[]);lookup.get(k).push(id);
   }
  }
 }
 function resolve(sid,end,p,ref,identity,direction){
  const candidates=new Set();
  for(const i of ref?.source_fragment_indices||[]){const id=bySite.get(sid)?.[i];if(id!==undefined)candidates.add(id);}
  if(!candidates.size)for(const dt of [-.1,0,.1])for(const id of lookup.get(indexKey(sid,end,p[0]+dt))||[])candidates.add(id);
  const matched=[...candidates].filter(id=>{
   const tr=nodes[id].tr,q=tr.points.at(end?-1:0);
   return (tr.direction===direction||tr.stationary_context) && (!identity||identity.every((v,i)=>String(v)===String(tr.source_key[i]))) &&
    Math.abs(p[0]-q[0])<=.061 && Math.abs(p[1]-q[1])<=.111;
  });
  return matched.length===1?matched[0]:null;
 }
 const access=review(s,layers,inventory),active=access.layers;
 const adjacent=build(s,layers,{access,corridorRecovery:true});
 function add(kind,p,sites){
  const row=audit[kind]??={candidates:0,admitted:0,duplicateOrConflict:0,unresolved:0,screened:0};
  row.candidates++;
  if(!p.points?.length||p.layer==='residual_color_slope'||!directions.includes(p.direction)){row.unresolved++;return;}
  const a=resolve(sites[0],1,p.points[0],p.endpoint_provenance?.departure,p.identity_key,p.direction);
  const b=resolve(sites.at(-1),0,p.points.at(-1),p.endpoint_provenance?.arrival,p.identity_key,p.direction);
  if(a===null||b===null||a===b||nodes[a].tr.points.at(-1)[0]>=nodes[b].tr.points[0][0]){row.unresolved++;return;}
  const blocked=(side,id)=>access.blocked[side].has(sites[side==='departure'?0:sites.length-1]+'|'+nodes[id].sourceIndex);
  const routeConflict=(id,departure)=>{
   const m=nodes[id].tr.movement,route=m?.[departure?'outgoing_direction':'incoming_direction'];
   return sites.length>1 && m && m.state!=='unknown' && (m[departure?'can_match_next':'can_match_previous']===false || (route&&route!==p.direction));
  };
  if(blocked('departure',a)||blocked('arrival',b)||routeConflict(a,true)||routeConflict(b,false)){row.screened++;return;}
  if(next.has(a)||incoming.has(b)){row.duplicateOrConflict++;return;}
  next.set(a,{b,path:p,sites,kind});incoming.add(b);row.admitted++;
 }
 for(const ids of bySite.values())ids.forEach((id,i)=>{nodes[id].sourceIndex=i;});
 for(const p of active.within_intersection||[])add('Within intersection',p,[p.site]);
 for(const p of active.between_intersections||[])add('Between intersections',p,p.sites);
 for(const p of active.trajectory_groups?.within_intersection||[])add('Group-assisted',p,[p.site]);
 for(const p of active.trajectory_groups?.between_intersections||[])add('Group-assisted',p,p.sites);
 for(const p of adjacent.paths)add('Adjacent hypotheses',p,p.sites);
 for(const site of s.sites)for(const p of site.local_estimates||[])add('Local Hermite',p,[site.id]);
 for(const link of s.spatial_estimates?.links||[])for(const p of link.paths||[])add('Spatial hypotheses',{...p,direction:link.direction},link.sites);
 return {nodes,next,incoming,audit,screen:access.audit};
}
function evaluate(s,net,attrs,inclusive,blocks,seconds=3600,entryGate=entry,onEntry=null,traversalTrace=null){
 const approaches=new Map();
 for(const site of s.sites)for(const d of directions){
  const k=site.id+'|'+d,attr=attrs[k]||{};
  approaches.set(k,{site,d,attr,events:[],arrivalsById:new Map(),entryIds:new Set(),stops:Array.from({length:seconds},()=>[]),queue:[],cycles:[]});
 }
 for(const node of net.nodes){
  if(inclusive&&net.incoming.has(node.id))continue;
  const chain=[];let current=node;
  while(current){
   chain.push({p:current.tr,sites:[current.site],obs:true});
   const edge=inclusive&&net.next.get(current.id);
   if(!edge)break;
   chain.push({p:edge.path,sites:edge.sites,obs:false});
   current=net.nodes[edge.b];
  }
  if(blocks)collectBlockTrips(chain,blocks,seconds);
  const keys=new Set(chain.flatMap(part=>part.sites.map(sid=>sid+'|'+part.p.direction)));
  for(const k of keys){
   const a=approaches.get(k);if(!a)continue;
   const {site,d}=a,sign=d==='eastbound'?1:-1;
   const local=chain.filter(o=>o.obs&&o.sites[0]===site.id);
   if(local.length&&local.every(o=>o.p.stationary_context))continue;
   const knownTurns=local.map(o=>o.p.movement?.turn).filter(Boolean);
   const entryTurn = knownTurns.length && knownTurns.every(turn => turn === knownTurns[0]) &&
    ['straight','left','right'].includes(knownTurns[0]) ? knownTurns[0] : 'unknown';
   const through=knownTurns.includes('straight')&&!knownTurns.some(turn=>turn!=='straight');
   const id=local.find(o=>o.p.source_key)?.p.source_key?.slice(0,2).join('|')??('chain:'+node.id);
   const trace = traversalTrace?.wants(k,id);
   let entryPart=null,stopPart=null;
   let slowIntervals=[];
   let ent=null,entryTimed=false,arrival=null,near=null,nearTimed=false,leave=null,stopped=0,speedKnown=true,release=null,crossRelease=null,previousSpeed=null,last=null;
   for(const part of chain){
    const {p,sites,obs}=part;
    if(!sites.includes(site.id)||p.direction!==d)continue;
    const points=p.points;
    for(let i=1;i<points.length;i++){
     const u=points[i-1],v=points[i],dt=v[0]-u[0];
     if(!(dt>0))continue;
     const x=sign*(u[1]-site.station_m),y=sign*(v[1]-site.station_m);
     if((obs&&dt>3)||(last!==null&&Math.abs(u[0]-last)>.07)){
      if(leave===null){entryPart=null;stopPart=null;ent=null;entryTimed=false;arrival=null;near=null;nearTimed=false;stopped=0;previousSpeed=null;release=null;crossRelease=null;speedKnown=true;slowIntervals=[];}
     }
     last=v[0];if(obs&&dt>3)continue;
     const at=g=>crossing([u[0],x],[v[0],y],g);
     const et=at(entryGate),st=at(stop),ex=at(exit),app=at(stop-3);
     if(near===null&&app!==null){near=app;nearTimed=!p.timing_uncertain;}
     if(et!==null && !a.entryIds.has(id)){
      a.events.push({entry:et,turn:entryTurn});a.entryIds.add(id);
      if(onEntry)onEntry(k,id,et);
     }
     if(ent===null && et!==null){ent=et;entryTimed=!p.timing_uncertain;if(trace)entryPart={part,index:i};}
     if(arrival===null && st!==null){arrival=st;if(trace)stopPart={part,index:i};}
     if(leave===null && arrival!==null && ex!==null)leave=ex;
     const implied=p.layer==='uncertain_between';
     const speed=implied?Math.abs(y-x)/dt:p.speed_available===false?null:v[2];
     const valid=Number.isFinite(speed)&&speed>=0;
     const lo=Math.max(u[0],ent??u[0]),hi=Math.min(v[0],leave??v[0]);
     if(ent!==null&&hi>lo){
      if(!valid)speedKnown=false;
      else if(speed<=crawl){
       stopped+=hi-lo;
       const prior=slowIntervals.at(-1);
       if(prior && prior[1]===lo)prior[1]=hi;
       else slowIntervals.push([lo,hi]);
      }
     }
     if(!valid || speed<=crawl)release=null;
     else if(previousSpeed!==null && previousSpeed<=crawl && x>=entryGate && x<=stop)release=u[0];
     if(st!==null&&release!==null&&valid&&speed>crawl&&!p.timing_uncertain)crossRelease=release;
     previousSpeed=valid?speed:null;
     if(valid&&speed<=crawl && !knownTurns.some(turn=>turn!=='straight')){
      for(let t=Math.max(0,Math.ceil(u[0]));t<Math.min(seconds,v[0]);t++){
       const pos=x+(y-x)*(t-u[0])/dt;
       if(pos>=entryGate&&pos<=stop)a.stops[t].push(stop-pos);
      }
     }
    }
   }
   if(arrival!==null||near!==null){
    const e={arrival,near,nearTimed,ent,entryTimed,leave,stopped:speedKnown?stopped:null,slowIntervals,through,release:crossRelease};
    const prior=a.arrivalsById.get(id);
    // Prefer a single uninterrupted traversal with more of its own observed or modeled gates.
    // Never join two partial event summaries solely because the local ID recurs.
    const completeness=v=>[v.ent,v.arrival,v.leave,v.near].filter(t=>t!==null).length;
    if(!prior||completeness(e)>completeness(prior)){
     a.arrivalsById.set(id,e);
     if(trace)traversalTrace.selected(k,id,e,local,entryPart,stopPart);
    }
   }
  }
 }
 for(const a of approaches.values()){
  for(const e of a.arrivalsById.values())a.events.push(e);
  delete a.arrivalsById;
  let lastEnd=null;
  for(let t=0;t<seconds;t++){
   if(a.attr.covered?.[t]!=='1'){a.queue[t]=null;}
   else{
    let tail=0;for(const gap of a.stops[t].sort((x,y)=>x-y)){if(gap-tail>12)break;tail=gap;}
    a.queue[t]=tail;
   }
   const color=a.attr.states?.[t]??'?';
   if(color==='?'){lastEnd=null;continue;}
   if(t>0&&color!=='G'&&a.attr.states[t-1]==='G'){
    if(lastEnd!==null&&a.queue[t]!==null&&a.queue.slice(lastEnd,t).filter(Number.isFinite).length>=.8*(t-lastEnd))a.cycles.push({begin:lastEnd,end:t,failed:a.queue[t]>0});
    lastEnd=t;
   }
  }
  delete a.stops;
 }
 return approaches;
}
const names=['control','stopped','queue','aog','upstreamAog','pairedStopAog','split','volume','discharge'];
// Integrate the number of paired vehicles between gates. Include the entire
// traversal for the cohort whose stop crossings fall in this reporting period.
function occupancyArea(traversals){
 return integratedCount(traversals.map(e=>[e.ent,e.arrival]));
}
function integratedCount(intervals){
 const edges=intervals.flatMap(([start,end])=>[[start,1],[end,-1]]).sort((a,b)=>a[0]-b[0]);
 let vehicles=0,area=0,previous=edges[0]?.[0]??0;
 for(const [t,change] of edges){
  area+=vehicles*(t-previous);
  previous=t;vehicles+=change;
 }
 return area;
}
function summarize(list,lo,hi){
 const delays=[],stopped=[],queues=[],arrivalCounts=[];
 const contributors=Object.fromEntries(names.map(k=>[k,[]]));
 const audit={occupancyVehicleSeconds:0,freeFlowVehicleSeconds:0,stoppedOutsideTraversal:0,
  queueSeconds:0,positiveQueueSeconds:0,slowVehicleSeconds:0,toGreen:0,fromGreen:0,turns:[]};
 let pairedArrivals=0,upstreamGreen=0,pairedStopGreen=0;
 let entries=0,greenArr=0,arrivals=0,failures=0,cycles=0,departures=0,laneGreen=0,covered=0,validTraversals=0;
 for(const a of list){
  const approach=a.site.id+'|'+a.d;
  const speed=a.attr.mph*.44704;
  const visible=a.queue.slice(lo,hi).filter(Number.isFinite);
  covered+=visible.length;
  if(visible.length<.8*(hi-lo))continue;
  const events=a.events.filter(e=>e.arrival!=null&&e.arrival>=lo&&e.arrival<hi);
  const valid=events.filter(e=>e.ent!==null&&e.ent<=e.arrival);
  validTraversals+=valid.length;
  const entering=a.events.filter(e=>e.entry>=lo&&e.entry<hi);
  entries+=entering.length;contributors.volume.push(approach);
  const turns={approach,straight:0,left:0,right:0,unknown:0};
  for(const e of entering)turns[e.turn??'unknown']++;
  audit.turns.push(turns);
  if(valid.length && speed>0){
   audit.occupancyVehicleSeconds+=occupancyArea(valid);
   audit.freeFlowVehicleSeconds+=valid.length*(stop-entry)/speed;
  }
  if(valid.length&&speed>0){contributors.control.push(approach);for(const e of valid)delays.push(e.arrival-e.ent-(stop-entry)/speed);}
  const full=valid.filter(e=>e.leave!==null&&e.stopped!==null);
  audit.stoppedOutsideTraversal+=full.filter(e=>e.stopped<0||e.stopped>e.leave-e.ent+1e-7).length;
  audit.slowVehicleSeconds+=integratedCount(full.flatMap(e=>e.slowIntervals));
  audit.queueSeconds+=visible.length;
  audit.positiveQueueSeconds+=visible.filter(q=>q>0).length;
  if(full.length){contributors.stopped.push(approach);stopped.push(...full.map(e=>e.stopped));}
  if(visible.length){contributors.queue.push(approach);queues.push(...visible);}
  const color=t=>a.attr.states?.[Math.floor(t)]??'?';
  const through=events.filter(e=>e.through);
  const states=a.attr.states?.slice(lo,hi)||'';
  const known=[...states].filter(v=>v!=='?').length;
  if(known<.8*(hi-lo))continue;
  const mapped=a.events.filter(e=>e.through&&e.nearTimed&&e.near!=null&&e.near>=lo&&e.near<hi&&color(e.near)!=='?');
  if(mapped.length){
   const counts={approach,arrivals:mapped.length,green:0,paired:0,upstreamGreen:0,pairedStopGreen:0};
   for(const e of mapped){
    const stopIsGreen=color(e.near)==='G';
    if(stopIsGreen)counts.green++;
    if(!e.entryTimed||!Number.isFinite(e.ent)||e.ent<0||e.ent>e.near||!(speed>0))continue;
    const projected=e.ent+(stop-entry)/speed;
    const indication=color(projected);
    if(indication==='?')continue;
    counts.paired++;
    if(indication==='G')counts.upstreamGreen++;
    if(stopIsGreen)counts.pairedStopGreen++;
    if(indication!=='G' && stopIsGreen)audit.toGreen++;
    if(indication==='G' && !stopIsGreen)audit.fromGreen++;
   }
   arrivalCounts.push(counts);
   contributors.aog.push(approach);
   if(counts.paired){
    contributors.upstreamAog.push(approach);
    contributors.pairedStopAog.push(approach);
   }
   arrivals+=counts.arrivals;greenArr+=counts.green;
   pairedArrivals+=counts.paired;upstreamGreen+=counts.upstreamGreen;pairedStopGreen+=counts.pairedStopGreen;
  }
  const observed=a.cycles.filter(c=>c.begin>=lo&&c.end<hi);
  if(observed.length){contributors.split.push(approach);cycles+=observed.length;failures+=observed.filter(c=>c.failed).length;}
  let green=0;for(let i=lo;i<hi;i++)if(color(i)==='G'&&a.queue[i]!==null)green++;
  if(green&&through.length&&a.attr.lanes>0){contributors.discharge.push(approach);laneGreen+=green*a.attr.lanes;
   departures+=through.filter(e=>e.release!=null && e.release<=e.arrival && a.queue[Math.floor(e.arrival)]!==null &&
    /^G+$/.test(a.attr.states.slice(Math.floor(e.release),Math.floor(e.arrival)+1))).length;}
 }
 const used=Object.fromEntries(names.map(k=>[k,contributors[k].length]));
 return {v:{control:mean(delays),stopped:mean(stopped),queue:p95(queues),aog:arrivals?100*greenArr/arrivals:null,
  upstreamAog:pairedArrivals?100*upstreamGreen/pairedArrivals:null,pairedStopAog:pairedArrivals?100*pairedStopGreen/pairedArrivals:null,
  split:cycles?100*failures/cycles:null,volume:used.volume?entries*3600/(hi-lo):null,discharge:laneGreen?departures*3600/laneGreen:null},
  audit,used,contributors,arrivalCounts,pairedArrivals,upstreamGreen,pairedStopGreen,controlN:delays.length,stoppedN:stopped.length,coverage:covered/(list.length*(hi-lo)),validTraversals,cycles,arrivals,greenArrivals:greenArr,nonGreenArrivals:arrivals-greenArr,failures,departures,entries,laneGreen,expected:list.length,
  smallSample:list.filter(a=>a.events.filter(e=>e.ent!=null&&e.arrival>=lo&&e.arrival<hi).length<15).length};
}
function calculate(s,layers,ctx){
 const seconds=ctx.liveMap?600:3600;
 if(layers.state!=='ready'||s.generated_at!==layers.snapshot_generated_at||s.start!==layers.start||s.end!==layers.end||
  Math.abs(s.end-s.start-seconds)>.01||ctx.token[0]!==s.end||ctx.token[1]!==layers.generated_at)return null;
 const net=network(s,layers),modes={},spatial={};
 for(const inclusive of [false,true]){
  const blocks=makeBlocks(s,ctx.attrs);
  const approaches=evaluate(s,net,ctx.attrs,inclusive,blocks,seconds);
  const a=[...approaches.values()],groups={};
  spatial[inclusive?'inclusive':'observed']=summarizeSpatial(s,approaches,blocks,summarize,ctx.liveMap?[seconds-300,seconds]:null);
  if(ctx.liveMap)continue;
  for(const scope of ['corridor',...directions]){
   const list=scope==='corridor'?a:a.filter(v=>v.d===scope);
   groups[scope]={hour:summarize(list,0,3600),bins:Array.from({length:12},(_,i)=>summarize(list,i*300,(i+1)*300))};
  }
  modes[inclusive?'inclusive':'observed']=groups;
 }
 if(ctx.liveMap)return {kind:'live-directional-heatmap',spatial,token:ctx.token,start:s.end-300,end:s.end,
  published:Date.now()/1000,sites:s.sites.map(site=>({id:site.id,origin:s.transform_manifest?.sites?.[site.id]?.origin??null}))};
 return {schemaVersion:6,spatial,token:ctx.token,start:s.start,end:s.end,published:Date.now()/1000,observedFragments:net.nodes.length,
  matchVerification:verify(s),
  estimates:net.audit,accessScreen:Object.fromEntries(Object.entries(net.screen).filter(([k])=>k!=='endpoints')),sites:s.sites.map(site=>({name:site.name,id:site.id,station:site.station_m,
   origin:s.transform_manifest?.sites?.[site.id]?.origin??null,
   directions:Object.fromEntries(directions.map(d=>{const {states,covered,...attr}=ctx.attrs[site.id+'|'+d]||{};return [d,attr];}))})),modes};
}
if(require.main===module)console.log(JSON.stringify(calculate(read(process.argv[2]),read(process.argv[3]),read(0))));
module.exports={network,evaluate,summarize,calculate,crossing};
