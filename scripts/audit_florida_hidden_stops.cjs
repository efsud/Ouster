'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {readHandoffs} = require('./verified_florida_handoffs.cjs');
const {verify} = require('./verify_florida_kpi_matches.cjs');
const prior = require('../docs/validation/florida-fifo-order.json').runs;

const speedCap = 35, accelerationCap = 6, crawlSpeed = 2.5;
const positionTolerance = 1e-7, timeTolerance = 1e-7;
const dwellSeconds = 2, interiorInset = 5, gentleAcceleration = 3;

// Fastest forward leg from rest to a given speed at a fixed distance.
// Accelerate to the peak, optionally cruise at the cap, then brake to endSpeed.
// Each segment stores its duration and its two boundary speeds.
function legFromRest(distance, endSpeed, accel) {
  const peak = Math.min(speedCap, Math.sqrt(accel * distance + endSpeed ** 2 / 2));
  const rampDistance = (2 * peak ** 2 - endSpeed ** 2) / (2 * accel);
  const cruise = Math.max(0, distance - rampDistance);
  return [
    [peak / accel, 0, peak],
    [peak ? cruise / peak : 0, peak, peak],
    [Math.max(0, (peak - endSpeed) / accel), peak, endSpeed],
  ];
}

function reverseLeg(leg) {
  return [...leg].reverse().map(([duration, u, v]) => [duration, v, u]);
}

// Hold both fitted endpoint speeds and both measured positions/times fixed.
// low and high bound the permitted stop location in metres downstream of the
// first anchor. A null result means that a full stop cannot be reached there.
function longestDwell(distance, duration, v0, v1, low, high, accel=accelerationCap) {
  assert([distance,duration,v0,v1,low,high].every(Number.isFinite));
  assert(distance > 0 && duration > 0 && Math.min(v0,v1) >= 0 && Math.max(v0,v1) <= speedCap);
  assert(accel>0 && Number.isFinite(accel));
  if (low>high) return null;
  const start = Math.max(low, v0 ** 2 / (2 * accel));
  const end = Math.min(high, distance - v1 ** 2 / (2 * accel));
  if (start > end + positionTolerance) return null;
  let best = null;
  // Minimum travel time is a concave function of the stop position. At least
  // one of the two ends of this feasible interval minimizes it (proof in log).
  for (const stopAt of [start,end]) {
    const before = reverseLeg(legFromRest(Math.max(0, stopAt), v0, accel));
    const after = legFromRest(Math.max(0, distance - stopAt), v1, accel);
    const travel = [...before,...after].reduce((t,leg) => t + leg[0], 0);
    if (travel > duration + timeTolerance) continue;
    const dwell = Math.max(0, duration - travel);
    if (!best || dwell > best.dwell) best = {stopAt,dwell,before,after};
  }
  return best;
}

function checkWitness(candidate, distance, duration, v0, v1, low, high, accel=accelerationCap) {
  const {before,after,dwell,stopAt} = candidate;
  const integrate = legs => legs.reduce((sum,[dt,u,v]) => sum + dt * (u+v) / 2, 0);
  const legs = [...before,[dwell,0,0],...after];
  let priorSpeed = v0, time = 0;
  for (const [dt,u,v] of legs) {
    assert(dt>=0 && Math.min(u,v)>=0 && Math.max(u,v)<=speedCap + 1e-7);
    assert(Math.abs(priorSpeed-u)<1e-6 && Math.abs(v-u)<=accel*dt+1e-6);
    priorSpeed=v;
    time+=dt;
  }
  assert(Math.abs(priorSpeed-v1)<1e-6 && Math.abs(time-duration)<1e-6);
  assert(stopAt>=low-1e-6 && stopAt<=high+1e-6);
  assert(Math.abs(integrate(before)-stopAt)<1e-6 && Math.abs(integrate(legs)-distance)<1e-6);
}

// Match the dashboard's chord-speed convention for these gap hypotheses.
// Clip to the receiver's virtual entry-to-exit footprint. This isolates only
// the proposed gap, not a deduplicated, complete KPI traversal.
function centerSlowTime(points, sign, receiver) {
  let slow = 0, flat = 0, longestFlat = 0;
  for (let i=1; i<points.length; i++) {
    const [t0,s0]=points[i-1], [t1,s1]=points[i], dt=t1-t0;
    const a=sign*(s0-receiver), b=sign*(s1-receiver), dx=b-a;
    assert(dt>0 && dx>=-positionTolerance);
    if (dx<=positionTolerance) {
      if (a>=-70 && a<=0 && b>=-70 && b<=0) {
        if (Math.abs(dx)/dt<=crawlSpeed) slow+=dt;
        if (Math.abs(dx)/dt<=1e-7) flat+=dt; else flat=0;
        longestFlat=Math.max(longestFlat,flat);
      } else flat=0;
    } else {
      flat=0;
      const inside=Math.max(0,Math.min(0,b)-Math.max(-70,a));
      if (dx/dt<=crawlSpeed) slow+=dt*inside/dx;
    }
  }
  return {slow,longestFlat};
}

function witnessDistance(candidate, elapsed) {
  let x=0;
  for (const [dt,u,v] of [...candidate.before,[candidate.dwell,0,0],...candidate.after]) {
    if (dt===0) continue;
    const step=Math.min(elapsed,dt);
    x+=u*step+(v-u)*step*step/(2*dt);
    elapsed-=step;
    if (elapsed<=0) break;
  }
  return x;
}

function summarizePath(p, receiver) {
  const sign=p.direction==='eastbound'?1:-1;
  const [t0,x0,v0]=p.points[0], [t1,x1,v1]=p.points.at(-1);
  const distance=sign*(x1-x0), duration=t1-t0;
  const exit=sign*(receiver-x0), low=Math.max(0,exit-70), high=Math.min(distance,exit);
  // Require positive spatial overlap. A gap that only touches a gate at an
  // endpoint is outside this experiment's population.
  if (high<=low) return {overlap:false};
  const center=centerSlowTime(p.points,sign,receiver);
  const candidate=longestDwell(distance,duration,v0,v1,low,high);
  if (candidate) checkWitness(candidate,distance,duration,v0,v1,low,high);
  const possible=(candidate?.dwell??0)+timeTolerance>=dwellSeconds;
  const centerStop=center.longestFlat+timeTolerance>=dwellSeconds;
  if (centerStop) assert(possible,'published stationary segment must be attainable');
  const centerSlow=center.slow>timeTolerance;
  const movingEnds=Math.min(v0,v1)>crawlSpeed;
  let interiorGentle=false;
  if (possible && !centerSlow && movingEnds) {
    const lo=Math.max(0,exit-70+interiorInset), hi=Math.min(distance,exit-interiorInset);
    if (hi>lo) {
      const alternative=longestDwell(distance,duration,v0,v1,lo,hi,gentleAcceleration);
      if (alternative) {
        checkWitness(alternative,distance,duration,v0,v1,lo,hi,gentleAcceleration);
        interiorGentle=alternative.dwell+timeTolerance>=dwellSeconds;
      }
    }
  }
  return {overlap:true,possible,centerStop,centerSlow,movingEnds,interiorGentle,candidate};
}

function evaluate(dir,ref) {
  const {snapshot,assigned,sites,hours}=readHandoffs(dir,ref);
  const rows=[], groups=new Map();
  for (const link of assigned.links) {
    const block=link.sites.map(id=>sites.get(id).name.split(' &')[0]).join(' → ');
    const perHour=Array.from({length:hours},(_,i)=>({hour:i+1,block,direction:link.direction,gaps:0,
      overlap:0,centerCrawl:0,centerTwoSecondStop:0,allowsTwoSecondStop:0,allowsStopWithoutCenterCrawl:0,
      movingEndsWithoutCenterCrawl:0,interiorGentleMoving:0,
      maskCorrectWithInterior:0,maskChanged:0,maskSumCenterMAE:0,maskSumWitnessMAE:0,maskImproved:0}));
    groups.set(link.sites.join('|'),perHour);
    rows.push(...perHour);
  }
  for (const p of assigned.paths) {
    const h=Math.min(hours-1,Math.floor(p.points.at(-1)[0]/3600));
    const row=groups.get(p.sites.join('|'))[h];
    row.gaps++;
    const q=summarizePath(p,sites.get(p.sites[1]).station_m);
    if (!q.overlap) continue;
    row.overlap++;
    row.centerCrawl+=q.centerSlow;
    row.centerTwoSecondStop+=q.centerStop;
    row.allowsTwoSecondStop+=q.possible;
    if (q.possible && !q.centerSlow) {
      row.allowsStopWithoutCenterCrawl++;
      row.movingEndsWithoutCenterCrawl+=q.movingEnds;
      row.interiorGentleMoving+=q.interiorGentle;
    }
  }
  verify(snapshot,{onCorrect(p,hidden,receiver,centerError) {
    const hour=Math.min(hours-1,Math.floor(p.points.at(-1)[0]/3600));
    const row=groups.get(p.sites.join('|'))[hour];
    row.maskCorrectWithInterior++;
    const result=summarizePath(p,receiver);
    if (!result.possible || result.centerSlow) return;
    const [start,x0]=p.points[0], sign=p.direction==='eastbound'?1:-1;
    const error=hidden.reduce((sum,[t,x])=>{
      const predicted=x0+sign*witnessDistance(result.candidate,t-start);
      return sum+Math.abs(x-predicted);
    },0)/hidden.length;
    row.maskChanged++;
    row.maskSumCenterMAE+=centerError;
    row.maskSumWitnessMAE+=error;
    row.maskImproved+=error<centerError;
  }});
  return {label:ref.label,start:ref.start,end:ref.end,snapshot_sha256:ref.snapshot_sha256,
    reconstruction_sha256:ref.reconstruction_sha256,rows:rows.sort((a,b)=>a.hour-b.hour)};
}

function main(args) {
  assert.equal(args.length,5,'Usage: node scripts/audit_florida_hidden_stops.cjs FROZEN_ROOT DEC3_PIN DEC7_AM_PIN DEC7_PM_PIN OUTPUT');
  const [frozen,dec3,dec7am,dec7pm,output]=args;
  const refs=prior.map(ref=>({...ref,paths:ref.rows.reduce((n,r)=>n+r.assigned,0)}));
  refs.push({label:'Dec 7 evening transfer',start:1796692190.400414,end:1796695790.400414,
    snapshot_sha256:'d026e2dae102fd5ffefed60bcb21c837f3b67e90ed88e03612493fd33e06fb28',
    reconstruction_sha256:'5c14df94defd2ea29952a61a33bd6ce06c608dc5c64159bfff54bcd5bbdc6de6'});
  const dirs=['20261113T140000Z','20261113T230000Z','20261124T194525Z'].map(id=>path.join(frozen,id));
  const runs=[...dirs,dec3,dec7am,dec7pm].map((dir,i)=>{
    if (i) assert(refs[i].start>=refs[i-1].end);
    return evaluate(dir,refs[i]);
  });
  const report={method:'two_second_stationary_witness_v1',speedCap,accelerationCap,crawlSpeed,
    dwellSeconds,interiorInset,gentleAcceleration,runs};
  fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
}
if(require.main===module) main(process.argv.slice(2));
module.exports={longestDwell,checkWitness,centerSlowTime,summarizePath,witnessDistance};
