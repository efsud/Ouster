'use strict';
// Display-only alternatives. Never modify observations, accepted associations,
// stored reconstruction outputs, vehicle identities or KPI inputs.
(function(root){
 const accessTools=typeof module!=='undefined'&&module.exports?require('./florida-access.js'):root.FloridaAccess;
 const westMotion=typeof module!=='undefined'&&module.exports?require('./westbound-motion.js'):root.WestboundMotion;
 const assign=typeof module!=='undefined'&&module.exports?require('./feasible-assignment.js'):root.assignFeasibleEdges;
 const vehicles=new Set(['1','2','3','4','5','6','7','8','9','15']);
 const median=xs=>{const s=xs.slice().sort((a,b)=>a-b),n=s.length;return n?s[Math.floor(n/2)]:0;};
 const quantile=(xs,q)=>{const s=xs.slice().sort((a,b)=>a-b);return s[Math.floor((s.length-1)*q)];};
 const key=(site,index)=>site+'|'+index;
 function endpoint(track,departure,checkSpeed){
  const p=track.points;if(!p||p.length<3)return null;
  const anchor=p[departure?p.length-1:0];if(!anchor.slice(0,2).every(Number.isFinite))return null;
  const slopes=[];let span=0;
  for(let n=1;n<p.length&&n<=8;n++){
   const a=p[departure?p.length-n-1:n-1],b=p[departure?p.length-n:n],dt=b[0]-a[0];
   if(!(dt>0&&dt<=1.5)||!Number.isFinite((b[1]-a[1])/dt))break;
   if(Math.max(Math.abs(a[0]-anchor[0]),Math.abs(b[0]-anchor[0]))>3)break;
   slopes.push((b[1]-a[1])/dt);span+=dt;
  }
  if(slopes.length<2||span<.5)return null;
  const v=median(slopes);if(Math.abs(v)>35)return null;
  return {t:anchor[0],x:anchor[1],v,stableSpeed:checkSpeed && slopes.length>=3 && span>=1.2 && median(slopes.map(x=>Math.abs(x-v)))<=1.5};
 }
 function reservations(snapshot,layers){
  const used={departure:new Set(),arrival:new Set()},index=new Map();
  for(const s of snapshot.sites)for(const [i,tr] of s.tracks.entries()){
   if(!tr.points?.length)continue;
   for(const side of ['departure','arrival']){
    const p=tr.points[side==='departure'?tr.points.length-1:0],bucket=s.id+'|'+side+'|'+Math.floor(p[0]*10);
    if(!index.has(bucket))index.set(bucket,[]);index.get(bucket).push({i,p});
   }
  }
  function reserve(site,side,p,ref){
   if(ref?.site===site)for(const i of ref.source_fragment_indices||[])used[side].add(key(site,i));
   if(!p)return;
   for(let d=-1;d<=1;d++)for(const item of index.get(site+'|'+side+'|'+(Math.floor(p[0]*10)+d))||[]){
    if(Math.abs(item.p[0]-p[0])<.06&&Math.abs(item.p[1]-p[1])<=.11)used[side].add(key(site,item.i));
   }
  }
  for(const source of [layers,layers.residual_color,layers.trajectory_groups]){
   for(const path of [...(source?.within_intersection||[]),...(source?.between_intersections||[])]){
    if(!path.points?.length)continue;
    const ids=path.sites||[path.site,path.site];
    reserve(ids[0],'departure',path.points[0],path.endpoint_provenance?.departure);
    reserve(ids.at(-1),'arrival',path.points.at(-1),path.endpoint_provenance?.arrival);
   }
  }
  return used;
 }
 function endpoints(site,direction,departure,used,checkSpeed){
  const sign=direction==='eastbound'?1:-1,side=departure?'departure':'arrival',out=[];
  for(const [i,tr] of site.tracks.entries()){
   if(tr.method||tr.direction!==direction||!vehicles.has(String(tr.class_type))||used[side].has(key(site.id,i)))continue;
   const m=tr.movement,unknown=!m||m.state==='unknown';
   const flag=departure?'can_match_next':'can_match_previous',route=departure?'outgoing_direction':'incoming_direction';
   if(!unknown&&(m[flag]===false||(m[route]&&m[route]!==direction)))continue;
   const e=endpoint(tr,departure,checkSpeed);if(!e||e.v*sign<-.7)continue;
   out.push({...e,v:Math.max(0,e.v*sign)*sign,site:site.id,index:i,unknown,
    class_type:String(tr.class_type),source_key:tr.source_key||[],shape:tr[departure?'shape_end':'shape_start']});
  }
  if(!out.length)return [];
  const edge=quantile(out.map(e=>e.x*sign),departure?.9:.1);
  return out.filter(e=>Math.abs(e.x*sign-edge)<=60);
 }
 function score(a,b,sign,maxDistance,previous,continuousCurb=false){
  const dt=b.t-a.t,dx=(b.x-a.x)*sign;
  if(!(dt>0&&dt<=180&&dx>2&&dx<=maxDistance&&dx/dt<=35))return null;
  const va=a.v*sign,vb=b.v*sign,mean=(va+vb)/2;
  // A 30 m tolerance overwhelmed the evidence in 3–10 m gaps. Scale the
  // position residual to the actual gap, so a later platoon is not a cheap fit.
  // Prefer shorter plausible gaps when similar endpoint speeds leave
  // multiple arrivals in contention. Physical gates are checked separately.
  const positionError=Math.abs(dx-mean*dt)/Math.max(5,.35*dx);
  const speedDifference=Math.abs(va-vb)/8;
  let cost=previous?positionError+speedDifference+dt/360:positionError+.4*speedDifference+5*dt/360;
  if(a.unknown||b.unknown)cost+=.4;
  if(a.class_type!==b.class_type)cost+=.2;
  if(a.shape&&b.shape)cost+=Math.min(1,Math.abs(a.shape.length_m-b.shape.length_m)/4);
  return Number.isFinite(cost)&&(continuousCurb||cost<=(previous?4:4.5))?cost:null;
 }
 function motion(a,b,sign,diagnostic){
  const dt=b.t-a.t,dx=(b.x-a.x)*sign,mean=dx/dt;
  const v0=Math.max(0,a.v*sign),v1=Math.max(0,b.v*sign);
  // Preserve measured endpoint slopes. Never slow both endpoints to make an
  // incompatible association fit. Check the entire polynomial, not only samples.
  const c2=3*mean-2*v0-v1,c3=v0+v1-2*mean;
  const speeds=[v0,v1],turn=Math.abs(c3)>1e-12?-c2/(3*c3):-1;
  if(turn>0&&turn<1)speeds.push(v0+2*c2*turn+3*c3*turn*turn);
  if(speeds.some(v=>!Number.isFinite(v)||v< -1e-8||v>35))return null;
  if(diagnostic)diagnostic.speedBounded=true;
  if(Math.max(Math.abs(2*c2/dt),Math.abs((2*c2+6*c3)/dt))>6)return null;
  return {dt,dx,v0,v1,c2,c3};
 }
 function curve(a,b,sign,m){
  const {dt,v0,c2,c3}=m;
  const out=[],n=Math.max(12,Math.ceil(dt));
  for(let i=0;i<=n;i++){
   const u=i/n,u2=u*u,u3=u2*u;
   const distance=dt*(v0*u+c2*u2+c3*u3),v=v0+2*c2*u+3*c3*u2;
   out.push([a.t+dt*u,a.x+sign*distance,Math.max(0,v)]);
  }
  out[0]=[a.t,a.x,v0];out[n]=[b.t,b.x,m.v1];return out;
 }
 function sizesAgree(a,b,lengthLimit,widthLimit){
  for(const [field,limit] of [['length_m',lengthLimit],['width_m',widthLimit]]){
   if(Number.isFinite(a?.[field])&&Number.isFinite(b?.[field])&&Math.abs(a[field]-b[field])>limit)return false;
  }
  return true;
 }
 // Score elapsed time against the travel time implied by the two flank speeds.
 // All alternatives share a downstream clock perturbation in each comparison.
 const offsets=[-.5,0,.5];
 function speedScores(a,b,m){
  const mean=(m.v0+m.v1)/2;
  const predicted=m.dx/Math.max(.1,mean);
  const timeScale=Math.max(.5,Math.min(2,.12*predicted));
  return offsets.map(offset=>Math.abs(m.dt+offset-predicted)/timeScale+Math.abs(m.v0-m.v1)/3);
 }
 function keepSpeedRivals(map,key,edge){
  let best=map.get(key);
  if(!best){best=offsets.map(()=>[]);map.set(key,best);}
  for(let i=0;i<offsets.length;i++){
   const list=best[i];list.push(edge);list.sort((a,b)=>a.speedScores[i]-b.speedScores[i]);
   if(list.length>2)list.pop();
  }
 }
 function speedReview(edge,departures,arrivals,review,cost,consistentSize,sites){
  const {a,b,m}=edge;
  const rivals=[departures.get(a.index),arrivals.get(b.index)];
  const margins=rivals.map(lists=>Math.min(...lists.map((list,i)=>{
   const rival=list.find(r=>r!==edge);
   return rival?rival.speedScores[i]-edge.speedScores[i]:Infinity;
  })));
  const margin=Math.min(...margins),predicted=m.v0+m.v1>0?2*m.dx/(m.v0+m.v1):null;
  const error=predicted===null?null:Math.abs(m.dt-predicted);
  let reason='passes';
  if(review.tier==='stronger')reason='previously_higher';
  else if(review.accessExposure!=='clear'||(sites[0]==='OBC-AG-SA-C257225'&&sites[1]==='OBC-AG-SA-C257206'))reason='access';
  else if(!review.sameClass||!consistentSize||cost>2||(review.margin!==null&&review.margin<0))reason='prior_evidence';
  else if(!a.stableSpeed||!b.stableSpeed||Math.min(m.v0,m.v1)<3||m.dt<1.5||m.dt>12)reason='flank_or_duration';
  else if(error===null||error>Math.max(.6,.12*m.dt)||Math.abs(m.v0-m.v1)>2.5)reason='speed_agreement';
  else if(!Number.isFinite(margin)||margin<1)reason='rivals';
  return {reason,departureMps:m.v0,arrivalMps:m.v1,predictedSeconds:predicted,
   rivalMargins:margins.map(v=>Number.isFinite(v)?v:null)};
 }
 function build(snapshot,layers,{previous=false,legacy=false,access=null,curbRecovery=true,corridorRecovery=false,endpointSpeeds=false,rankBySpeed=false,reservationSnapshot=snapshot,onOverlapPool=null}={}){
  const result={paths:[],overlaps:[],links:[],method:previous?'uncertain_endpoint_assignment_v2':legacy?'uncertain_endpoint_assignment_v4':access&&corridorRecovery?'access_aware_corridor_v7':access&&curbRecovery?'access_aware_westbound_v6':'access_aware_assignment_v5',kpi_eligible:false};
  if(!snapshot?.sites||layers?.state!=='ready'||snapshot.generated_at!==layers.snapshot_generated_at)return result;
  const mapped=!previous&&!legacy&&access;
  // Replay clock perturbations without changing endpoints reserved by the recorded layers.
  const used=reservations(reservationSnapshot,mapped?access.layers:layers),sites=snapshot.sites.slice().sort((a,b)=>a.station_m-b.station_m);
  for(let k=0;k<sites.length-1;k++)for(const direction of ['eastbound','westbound']){
   const sign=direction==='eastbound'?1:-1,[up,down]=sign===1?[sites[k],sites[k+1]]:[sites[k+1],sites[k]];
   if(mapped && (!mapped.inventory.sites.includes(up.id) || !mapped.inventory.sites.includes(down.id) ||
      Math.abs(mapped.inventory.sites.indexOf(up.id)-mapped.inventory.sites.indexOf(down.id))!==1))continue;
   // Only this direction also has an independently reviewed uninterrupted curb.
   // Keep physical gates, but allow a costly feasible pair to compete here.
   const continuousCurb=Boolean(mapped && up.id==='OBC-AG-SA-C251068' && down.id==='OBC-AG-SA-C257223' &&
    direction==='westbound' && !mapped.inventory.mouths.some(m=>m.pair===1 && m.direction===direction));
   const expand=Boolean(mapped && corridorRecovery && !continuousCurb);
   const ranges=expand?accessTools.mouthRanges(snapshot,mapped.inventory,up,down,direction):[];
   const checkSpeed=Boolean(mapped && corridorRecovery && (endpointSpeeds||rankBySpeed));
   const speedDepartures=new Map(),speedArrivals=new Map();
   const departures=endpoints(up,direction,true,used,checkSpeed),arrivals=endpoints(down,direction,false,used,checkSpeed);
   const aa=departures.filter(e=>!mapped?.blocked?.departure.has(key(e.site,e.index)));
   const bb=arrivals.filter(e=>!mapped?.blocked?.arrival.has(key(e.site,e.index))).sort((a,b)=>a.t-b.t||a.index-b.index);
   const bestByArrival=new Map(),bestByDeparture=new Map(),recoveryEdges=[];
   const baselineFeasible=new Set(),reasonsByDeparture=new Map(),reachableDepartures=new Set(),reachableArrivals=new Set();
   const rejected={noArrival:0,noForwardStation:0,distanceOrMeanSpeed:0,cubicSpeed:0,cubicAcceleration:0};
   const maxDistance=Math.min(600,Math.abs(down.station_m-up.station_m)+260),edges=[];let start=0;
   aa.sort((a,b)=>a.t-b.t||a.index-b.index);
   for(const a of aa){
    while(start<bb.length&&bb[start].t<=a.t)start++;
    const options=[],ranked=[],diagnostic=continuousCurb?{speedBounded:false}:null;
    let hasTime=false,hasForward=false,hasSpeed=false;
    for(let j=start;j<bb.length&&bb[j].t<=a.t+180;j++){
     const b=bb[j];hasTime=true;if((b.x-a.x)*sign>2)hasForward=true;
     const cost=score(a,b,sign,maxDistance,previous,continuousCurb);if(cost===null)continue;
     hasSpeed=true;
     let m=motion(a,b,sign,diagnostic);const original=Boolean(m);
     if(!m && (continuousCurb && curbRecovery || expand) && cost<=2.5 && a.class_type===b.class_type){
      if(sizesAgree(a.shape,b.shape,1.5,.6))m=westMotion.profile(a,b,sign);
     }
     if(!m)continue;
     const priority=previous?cost:cost+.12*m.dt;
     const edge={a,b,cost,m,priority};
     if(checkSpeed){
      edge.speedScores=speedScores(a,b,m);
      if(rankBySpeed)edge.priority=edge.speedScores[1];
      if(endpointSpeeds){keepSpeedRivals(speedDepartures,a.index,edge);keepSpeedRivals(speedArrivals,b.index,edge);}
     }
     if(original){
      options.push(edge);baselineFeasible.add(a.index);
     }else recoveryEdges.push(edge);
     reachableDepartures.add(a.index);reachableArrivals.add(b.index);
     ranked.push(edge);
     const best=bestByArrival.get(b.index)||[];
     best.push(edge);best.sort((x,y)=>x.priority-y.priority);if(best.length>2)best.pop();
     bestByArrival.set(b.index,best);
    }
    if(!options.length && continuousCurb){
     const reason=!hasTime?'noArrival':!hasForward?'noForwardStation':!hasSpeed?'distanceOrMeanSpeed':diagnostic.speedBounded?'cubicAcceleration':'cubicSpeed';
     rejected[reason]++;reasonsByDeparture.set(a.index,reason);
    }
    options.sort((a,b)=>a.cost-b.cost||a.b.t-b.b.t||a.b.index-b.b.index);
    bestByDeparture.set(a.index,ranked.sort((x,y)=>x.priority-y.priority).slice(0,2));
    if(previous||legacy)edges.push(...options.slice(0,10));else for(const opt of options)edges.push(opt);
   }
   // No uniqueness-margin requirement: ties are deliberate best guesses here.
   edges.sort((a,b)=>a.priority-b.priority||a.a.t-b.a.t||a.a.index-b.a.index||a.b.index-b.b.index);
   let count=0,aboveOpenCutoff=0;
   function record(edge,bestDep,bestArr,recovered=false){
    const {a,b,m,cost}=edge,ak=key(a.site,a.index),bk=key(b.site,b.index);
    const points=recovered?westMotion.points(a,b,sign,m):curve(a,b,sign,m);
    const alternativeCosts=[bestDep.get(a.index),bestArr.get(b.index)]
     .map(list=>list.find(candidate=>candidate!==edge)?.priority??Infinity);
    const margin=Math.min(...alternativeCosts)-edge.priority;
    const consistentSize=sizesAgree(a.shape,b.shape,1,.4);
    const accessExposure=accessTools.gapAccess(ranges,a.x,b.x);
    const stronger=accessExposure==='clear' && a.class_type===b.class_type && (recovered?
      cost<=1 && margin>=1 && m.dt<=6 && Math.abs(m.v0-m.v1)<=4 && consistentSize:
      cost<=1.5 && margin>=.5);
    const review={accessExposure,tier:stronger?'stronger':'ambiguous',margin:Number.isFinite(margin)?margin:null,
     alternativeCosts:alternativeCosts.map(value=>Number.isFinite(value)?value:null),
     peakAcceleration:recovered?m.peakAcceleration:null,sameClass:a.class_type===b.class_type,elapsedSeconds:m.dt,distanceMeters:m.dx};
    if(checkSpeed && endpointSpeeds)review.endpointSpeed=speedReview(edge,speedDepartures,speedArrivals,review,cost,consistentSize,[up.id,down.id]);
    used.departure.add(ak);used.arrival.add(bk);count++;if(cost>4.5)aboveOpenCutoff++;
    result.paths.push({recovery:recovered?'bounded_acceleration':null,sites:[up.id,down.id],direction,class_type:a.class_type,points,
     layer:'uncertain_between',method:recovered?(continuousCurb?'westbound_bounded_acceleration_v1':'corridor_bounded_acceleration_v1'):mapped?'access_aware_assignment_v5':result.method,identity:'unverified_best_guess',kpi_eligible:false,
     speed_available:false,continuous_curb_only:continuousCurb&&cost>4.5,association_cost:cost,assignment_priority:edge.priority,review,
     endpoint_provenance:{departure:{site:a.site,source_fragment_indices:[a.index],source_key:a.source_key},
      arrival:{site:b.site,source_fragment_indices:[b.index],source_key:b.source_key},cross_sensor_identity_verified:false}});
   }
   for(const edge of previous||legacy?edges:assign(edges)){
    if(used.departure.has(key(edge.a.site,edge.a.index))||used.arrival.has(key(edge.b.site,edge.b.index)))continue;
    record(edge,bestByDeparture,bestByArrival);
   }
   if(mapped && onOverlapPool)onOverlapPool(up,down,aa,bb,used,direction);
   const overlaps=mapped?accessTools.overlaps(up,down,aa,bb,used):[];
   result.overlaps.push(...overlaps);
   const baseline=count;
   let baselineCompetition=baselineFeasible.size-baseline;
   for(const overlap of overlaps){
    const reason=reasonsByDeparture.get(overlap.departure_index);
    if(reason)rejected[reason]--;else if(continuousCurb)baselineCompetition--;
   }
   const free=recoveryEdges.filter(e=>!used.departure.has(key(e.a.site,e.a.index)) &&
      !used.arrival.has(key(e.b.site,e.b.index)));
   for(const edge of assign(free))record(edge,bestByDeparture,bestByArrival,true);
   const noCandidate=aa.filter(a=>!used.departure.has(key(a.site,a.index))&&!reachableDepartures.has(a.index)).length;
   result.links.push({baseline,baselineCompetition,noCandidate,baselineFeasibleDepartures:baselineFeasible.size,baselineRejections:rejected,recovered:count-baseline,continuousCurb,aboveOpenCutoff,overlaps:overlaps.length,sites:[up.id,down.id],direction,departures:aa.length,arrivals:bb.length,added:count,
    possibleOutflow:departures.length-aa.length,possibleInflow:arrivals.length-bb.length,
    feasibleDepartures:reachableDepartures.size,
    feasibleArrivals:reachableArrivals.size,unmatchedDepartures:aa.length-count-overlaps.length,unmatchedArrivals:bb.length-count-overlaps.length});
  }
  return result;
 }
 function speedSupport(policy,capture,version){
  const entry=policy?.method==='endpoint_travel_time_rivals_v1' && policy.captures?.[capture];
  return entry && entry.snapshot===version && Array.isArray(entry.blocks)?entry.blocks:null;
 }
 function qualifiesForPromotion(path,blocks){
  return !!blocks && path.review.tier==='ambiguous' && !path.mouthReview &&
   path.review.accessExposure==='clear' && path.review.endpointSpeed?.reason==='passes' && blocks.includes(path.sites.join('|'));
 }
 const api={build,speedSupport,qualifiesForPromotion};if(typeof module!=='undefined'&&module.exports)module.exports={...api,endpoint,motion,curve};else root.UncertainConnections=api;
})(typeof globalThis!=='undefined'?globalThis:this);
