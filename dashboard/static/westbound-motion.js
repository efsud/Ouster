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
 const api={profile,points};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.WestboundMotion=api;
})(globalThis);
