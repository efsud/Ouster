'use strict';

// This module operates on the saved period totals, including older archives.
const FloridaKpiChecks = (() => {
 const number = Number.isFinite;
 const whole = n => Number.isInteger(n) && n >= 0;
 const format = n => number(n) ? n.toLocaleString('en-US',{maximumFractionDigits:2}) : '—';
 const equal = (a,b) => number(a) && number(b) && Math.abs(a-b) <= 1e-7*Math.max(1,Math.abs(a),Math.abs(b));

 function inspect(groups, scope, bin = -1) {
  const period = group => bin < 0 ? group.hour : group.bins[bin];
  const p = period(groups[scope]), v = p.v, a = p.audit;
  const seconds = bin < 0 ? 3600 : 300;
  const rows = [];
  const add = (name, state, detail) => rows.push({name,state,detail});
  const unavailable = (name, reason) => add(name,'Unavailable',reason);
  function compare(name, actual, expected, expression) {
   add(name,equal(actual,expected)?'Agrees':'Review',expression+' = '+format(expected)+'. Displayed '+format(actual)+'.');
  }
  function rate(name, key, numerator, denominator, scale, unit, percent=false) {
   if(!number(denominator) || denominator === 0) {
    if(denominator===0 && (number(v[key]) || (number(numerator) && numerator!==0))) add(name,'Review','A value or numerator is present with zero exposure.');
    else unavailable(name,'No eligible denominator in this period.');
   } else if(!whole(numerator) || denominator<0 || (percent && !whole(denominator)) || (percent && numerator>denominator)) {
    add(name,'Review','The saved counts are outside the permitted range.');
   } else compare(name,v[key],scale*numerator/denominator,
    format(scale)+' × '+format(numerator)+' / '+format(denominator)+' '+unit);
  }

  if(p.used.volume && !whole(p.entries)) add('Approach entry rate','Review','The entry count must be a nonnegative integer.');
  else if(p.used.volume) compare('Approach entry rate',v.volume,3600*p.entries/seconds,
   format(p.entries)+' entries × 3,600 / '+format(seconds)+' seconds');
  else unavailable('Approach entry rate','No approach met the frame-coverage requirement.');
  if(scope==='corridor'){
   const east=period(groups.eastbound), west=period(groups.westbound);
   if(p.used.volume) compare('Entries across directions',p.entries,east.entries+west.entries,
    format(east.entries)+' eastbound + '+format(west.entries)+' westbound');
   else unavailable('Entries across directions','No eligible approach entries to compare.');
   for(const [name,key,weight] of [['Pooled control delay','control','controlN'],['Pooled stopped delay','stopped','stoppedN']]){
    const n=east[weight]+west[weight];
    if(!n){unavailable(name,'No eligible traversals.');continue;}
    const part=d=>d[weight]===0?0:number(d.v[key])?d.v[key]*d[weight]:NaN;
    const expected=(part(east)+part(west))/n;
    if(!whole(n) || n!==p[weight]) add(name,'Review','Directional sample sizes do not sum to the corridor sample.');
    else compare(name,v[key],expected,'Directional means weighted by '+format(east[weight])+' and '+format(west[weight])+' traversals');
   }
  }

  rate('Stop-line arrivals on green','aog',p.greenArrivals,p.arrivals,100,'arrivals',true);
  rate('Upstream arrivals on green','upstreamAog',p.upstreamGreen,p.pairedArrivals,100,'paired arrivals',true);
  rate('Paired stop-line arrivals on green','pairedStopAog',p.pairedStopGreen,p.pairedArrivals,100,'paired arrivals',true);
  if(p.arrivals>0 && Array.isArray(p.arrivalCounts)){
   const fields={arrivals:'arrivals',green:'greenArrivals',paired:'pairedArrivals',upstreamGreen:'upstreamGreen',pairedStopGreen:'pairedStopGreen'};
   const inRange = r => Object.keys(fields).every(k=>whole(r[k])) && r.green<=r.arrivals && r.paired<=r.arrivals &&
    r.upstreamGreen<=r.paired && r.pairedStopGreen<=r.paired && r.pairedStopGreen<=r.green &&
    r.paired-r.pairedStopGreen<=r.arrivals-r.green;
   const matches = p.arrivalCounts.every(inRange) && new Set(p.arrivalCounts.map(r=>r.approach)).size===p.arrivalCounts.length &&
    Object.entries(fields).every(([k,total])=>p.arrivalCounts.reduce((sum,r)=>sum+r[k],0)===p[total]) &&
    whole(p.nonGreenArrivals) && p.greenArrivals+p.nonGreenArrivals===p.arrivals;
   add('Arrivals by intersection',matches?'Agrees':'Review',format(p.greenArrivals)+' green + '+format(p.nonGreenArrivals)+
    ' non-green = '+format(p.arrivals)+' classified. All three comparisons also reconcile to the saved intersection rows.');
   if(!matches) rows.at(-1).detail='The green/non-green partition, paired subset or contributing intersection totals disagree.';
  } else unavailable('Arrivals by intersection','No classified arrivals with an intersection breakdown.');
  if(!p.pairedArrivals || a?.toGreen==null || a?.fromGreen==null)
   unavailable('Green changes for the same arrivals',p.pairedArrivals?'Individual phase changes were not retained for this recording.':'No through arrivals classified at both gates.');
  else {
   const plausible=whole(a.fromGreen) && whole(a.toGreen) && a.fromGreen<=p.upstreamGreen && a.toGreen<=p.pairedArrivals-p.upstreamGreen;
   if(!plausible)add('Green changes for the same arrivals','Review','Switch counts exceed the available starting green or non-green arrivals.');
   else compare('Green changes for the same arrivals',p.pairedStopGreen-p.upstreamGreen,a.toGreen-a.fromGreen,
    format(a.toGreen)+' switched to green − '+format(a.fromGreen)+' switched away from green');
  }
  rate('Failed cycles','split',p.failures,p.cycles,100,'complete cycles',true);
  rate('Queued discharge','discharge',p.departures,p.laneGreen,3600,'green lane-seconds');
  const missing='This recording has no saved trajectory audit inputs for this check.';
  if(!a || !p.controlN) unavailable('Delay from cumulative counts',a?'No matched traversal with a speed reference.':missing);
  else compare('Delay from cumulative counts',v.control,(a.occupancyVehicleSeconds-a.freeFlowVehicleSeconds)/p.controlN,
   '('+format(a.occupancyVehicleSeconds)+' vehicle-seconds between gates − '+format(a.freeFlowVehicleSeconds)+
   ' free-flow vehicle-seconds) / '+format(p.controlN)+' vehicles');
  if(!a || !p.stoppedN) unavailable('Stopped time within each trip',a?'No complete timed traversal.':missing);
  else add('Stopped time within each trip',a.stoppedOutsideTraversal===0?'Within bounds':'Review',
   format(a.stoppedOutsideTraversal)+' of '+format(p.stoppedN)+' trips have stopped time outside [0, entry-to-exit duration].');
  if(!p.stoppedN || !number(a?.slowVehicleSeconds))
   unavailable('Stopped delay from slow-vehicle counts',p.stoppedN?'Slow intervals were not retained for this recording.':'No complete timed traversals.');
  else compare('Stopped delay from slow-vehicle counts',v.stopped,a.slowVehicleSeconds/p.stoppedN,
   format(a.slowVehicleSeconds)+' slow vehicle-seconds / '+format(p.stoppedN)+' complete traversals');
  if(number(v.queue) && a && !a.queueSeconds) add('Visible queue length','Review','A percentile is present without covered samples.');
  else if(!number(v.queue) && a?.queueSeconds>0) add('Visible queue length','Review','Covered samples exist but the percentile is missing.');
  else if(!number(v.queue)) unavailable('Visible queue length','No covered queue sample.');
  else {
   let valid=v.queue>=0 && v.queue<=60;
   let detail=format(v.queue)+' m within a 60 m footprint.';
   if(a?.queueSeconds>0){
    const requiredZeros=Math.ceil(.95*(a.queueSeconds-1))+1;
    const expectedZero=a.queueSeconds-a.positiveQueueSeconds>=requiredZeros;
    valid=valid && whole(a.positiveQueueSeconds) && a.positiveQueueSeconds<=a.queueSeconds && ((v.queue===0)===expectedZero);
    detail+=' A positive queue was seen in '+format(a.positiveQueueSeconds)+' of '+format(a.queueSeconds)+' approach-seconds. These counts determine whether the pooled 95th percentile should be zero.';
   } else detail+=' The archive supports only the physical range check.';
   add('Visible queue length',valid?'Within bounds':'Review',detail);
  }
  if(!a || !p.entries) unavailable('Turning movements at entry',a?'No entry events.':missing);
  else {
   const identified=r=>r.left+r.straight+r.right, total=r=>identified(r)+r.unknown;
   const count=a.turns.reduce((sum,r)=>sum+identified(r),0),unknown=a.turns.reduce((sum,r)=>sum+r.unknown,0);
   const flagged=a.turns.filter(r=>total(r)>0 && r.unknown/total(r)>.05);
   add('Turning movements at entry',count+unknown!==p.entries?'Review':flagged.length?'Check labels':'Within 5%',
    format(count)+' left, through or right + '+format(unknown)+' unclassified = '+format(p.entries)+' entries. '+
    format(flagged.length)+' approaches exceed the project’s 5% unclassified threshold.');
   rows.at(-1).approaches=flagged.map(r=>({id:r.approach,unknown:r.unknown,total:total(r)}));
  }
  return rows;
 }

 function queueDelayTrend(group) {
  const bins=group.bins.filter(b=>number(b.v.control) && number(b.v.queue) && b.controlN>=15 &&
   Array.isArray(b.contributors?.control) && Array.isArray(b.contributors.queue));
  if(bins.length<3)return 'Too few five-minute intervals have both measures and at least 15 delay traversals.';
  const cohort=ids=>[...ids].sort().join(',');
  const members=cohort(bins[0].contributors.control);
  if(bins.some(b=>cohort(b.contributors.control)!==members || cohort(b.contributors.queue)!==members))
   return 'The contributing approaches differ across measures or intervals, so a common-sample correlation is unavailable.';
  const mean=key=>bins.reduce((s,b)=>s+b.v[key],0)/bins.length;
  const d=mean('control'),q=mean('queue');
  let dd=0,qq=0,dq=0;
  for(const b of bins){const x=b.v.control-d,y=b.v.queue-q;dd+=x*x;qq+=y*y;dq+=x*y;}
  if(bins.every(b=>b.v.control===bins[0].v.control) || bins.every(b=>b.v.queue===bins[0].v.queue) || dd===0 || qq===0) return 'One or both series are constant across '+bins.length+' eligible intervals. Their correlation is undefined.';
  return 'Pearson r = '+format(dq/Math.sqrt(dd*qq))+' across '+bins.length+' five-minute intervals with the same contributing approaches. This describes an association and has no pass threshold.';
 }
 return {inspect,queueDelayTrend};
})();
if(typeof module!=='undefined' && module.exports) module.exports=FloridaKpiChecks;
