'use strict';
// Extremal speed envelopes with fixed endpoint velocities. Their integrals bound
// all possible forward displacements for the chosen acceleration and speed cap.
(function(root){
 const maxSpeed=35,maxAcceleration=6;
 function envelope(v0,v1,dt,accel){
  const cuts=[0,dt];
  const threshold=(v0-v1+accel*dt)/(2*accel);
  for(const t of [threshold,dt-threshold,v0/accel,dt-v1/accel,
   (maxSpeed-v0)/accel,dt-(maxSpeed-v1)/accel])if(t>0&&t<dt)cuts.push(t);
  const knots=[...new Set(cuts)].sort((a,b)=>a-b).map(t=>({
   t,lo:Math.max(0,v0-accel*t,v1-accel*(dt-t)),hi:Math.min(maxSpeed,v0+accel*t,v1+accel*(dt-t))
  }));
  let min=0,max=0;
  for(let i=1;i<knots.length;i++){
   const a=knots[i-1],b=knots[i],half=(b.t-a.t)/2;
   min+=half*(a.lo+b.lo);max+=half*(a.hi+b.hi);
  }
  return {knots,min,max};
 }
 function profile(a,b,sign){
  const dt=b.t-a.t,dx=sign*(b.x-a.x),v0=a.v*sign,v1=b.v*sign;
  if(!(dt>0 && dt<=12 && dx>2 && dx/dt<=maxSpeed && v0>=0 && v1>=0 &&
    v0<=maxSpeed && v1<=maxSpeed && Math.abs(v1-v0)<=maxAcceleration*dt))return null;
  let high=maxAcceleration,low=Math.abs(v0-v1)/dt,env=envelope(v0,v1,dt,high);
  if(dx<env.min || dx>env.max)return null;
  // Find the gentlest feasible profile in this family. Convex mixing preserves
  // nonnegative speed, the acceleration bound and both observed end velocities.
  for(let i=0;i<14;i++){
   const mid=(low+high)/2,trial=envelope(v0,v1,dt,mid);
   if(dx>=trial.min && dx<=trial.max){high=mid;env=trial;}else low=mid;
  }
  const w=env.max>env.min?(dx-env.min)/(env.max-env.min):0;
  const knots=env.knots.map(k=>({t:k.t,v:k.lo+w*(k.hi-k.lo)}));
  return {dt,dx,v0,v1,knots,peakAcceleration:high};
 }
 function points(a,b,sign,m){
  const out=[[a.t,a.x,m.v0]];let x=a.x;
  for(let i=1;i<m.knots.length;i++){
   const p=m.knots[i-1],q=m.knots[i],dt=q.t-p.t,steps=Math.ceil(dt/.4);
   for(let j=1;j<=steps;j++){
    const t=dt*j/steps,v=p.v+(q.v-p.v)*j/steps;
    const stamp=a.t+(p.t+t);
    // Adjacent envelope knots can round to the same recording timestamp.
    if(stamp>out.at(-1)[0] && stamp<b.t)out.push([stamp,x+sign*(p.v+v)*t/2,v]);
   }
   x+=sign*(p.v+q.v)*dt/2;
  }
  out.push([b.t,b.x,m.v1]);return out;
 }
 function taperedAllowance(time,start,end){
  return Math.max(0,Math.min(1,(time-start)/0.5,(end-time)/0.5));
 }
 function withinCalibration(points){
  const a=points[0],b=points.at(-1),dt=b[0]-a[0],dx=Math.abs(b[1]-a[1]);
  return dt>=1 && dt<=12 && dx>=5 && dx<=100;
 }
 // Integrate the speed envelopes up to an interior time, then use the
 // remaining distance to constrain how far the vehicle could have travelled.
 // This gives outer bounds. A single motion need not attain both extremes.
 function positionRange(points,direction){
  if(!Array.isArray(points)||points.length<2||!['eastbound','westbound'].includes(direction))return null;
  if(!Array.isArray(points[0])||!Array.isArray(points.at(-1)))return null;
  const [t0,x0,v0]=points[0],[t1,x1,v1]=points.at(-1);
  const sign=direction==='eastbound'?1:-1,dt=t1-t0,dx=sign*(x1-x0);
  if(![t0,x0,v0,t1,x1,v1].every(Number.isFinite)||dt<=0||dx<=0||
    Math.min(v0,v1)<0||Math.max(v0,v1)>maxSpeed||Math.abs(v0-v1)>maxAcceleration*dt+1e-8)return null;
  const env=envelope(v0,v1,dt,maxAcceleration);
  if(dx<env.min-1e-7||dx>env.max+1e-7)return null;
  function at(time){
   if(!Number.isFinite(time)||time<t0||time>t1)return null;
   if(time===t0)return [x0,x0];
   if(time===t1)return [x1,x1];
   const t=time-t0;
   let lo=0,hi=0;
   for(let i=1;i<env.knots.length;i++){
    const a=env.knots[i-1],b=env.knots[i],span=Math.min(t,b.t)-a.t;
    if(span<=0)break;
    const u=span/(b.t-a.t);
    lo+=span*(a.lo+0.5*u*(b.lo-a.lo));
    hi+=span*(a.hi+0.5*u*(b.hi-a.hi));
   }
   const low=Math.max(lo,dx-(env.max-hi),0);
   const high=Math.max(low,Math.min(hi,dx-(env.min-lo),dx));
   return sign===1?[x0+low,x0+high]:[x0-high,x0-low];
  }
  return {at,start:t0,end:t1};
 }
 // Rounded 90th-percentile local track residuals from the first 20 minutes
 // of the November 13 morning peak. See docs/florida-gap-position-ranges.md.
 const allowanceMeters={eastbound:1.6,westbound:2.5};
 function estimatedPositions(points,direction){
  const physical=positionRange(points,direction);
  if(!physical)return null;
  const padding=withinCalibration(points)?allowanceMeters[direction]:0;
  return {...physical,padding,at(time){
   const limits=physical.at(time);
   if(!limits || !padding)return limits;
   const extra=padding*taperedAllowance(time,physical.start,physical.end);
   return [limits[0]-extra,limits[1]+extra];
  }};
 }
 const api={profile,points,positionRange,taperedAllowance,withinCalibration,estimatedPositions,allowanceMeters};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WestboundMotion=api;
})(globalThis);
