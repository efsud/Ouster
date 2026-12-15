'use strict';
const WestboundMetrics=(()=>{
  const modes={full:['phase','timed'],gate:['phase','flat'],timing:['flat','timed'],original:['original','timed']};
  const measures={west:['count','westbound'],east:['count','eastbound'],delay:['delay',null]};
  const tolerance=1e-8;
  function values(r,metric,mode){
    const [a,b]=modes[mode],x=r[a][metric],y=r[b][metric],obs=r.ref[metric];
    const reasons=r.reasons[metric];
    const error=v=>!reasons.length && Number.isFinite(obs) && Number.isFinite(v)?v-obs:null;
    const old=error(x),next=error(y);
    const why=[...reasons];
    if(!Number.isFinite(obs))why.push('no observation');
    if(!Number.isFinite(x))why.push('no modeled value before');
    if(!Number.isFinite(y))why.push('no modeled value after');
    return {x,y,obs,old,next,why,change:old===null||next===null?null:Math.abs(next)-Math.abs(old)};
  }
  function summary(rows,metric,mode){
    let n=0,b=0,a=0,lost=0,gained=0;
    for(const r of rows){
      const v=values(r,metric,mode);
      if(v.change!==null){n++;b+=Math.abs(v.old);a+=Math.abs(v.next);}
      else if(v.old!==null)lost++;
      else if(v.next!==null)gained++;
    }
    return {n,before:n?b/n:null,after:n?a/n:null,change:n?(a-b)/n:null,lost,gained};
  }
  function decision(rows,mode){
    const scores={};
    for(const [name,[k,d]] of Object.entries(measures)){
      scores[name]=summary(rows.filter(r=>!d||r.direction===d),k,mode);
    }
    scores.passes=Object.values(scores).every(s=>s.n>0&&!s.lost)&&scores.west.change< -tolerance&&
      scores.east.change<=tolerance&&scores.delay.change<=tolerance;
    return scores;
  }
  return {values,summary,decision,measures,modes,tolerance};
})();
if(typeof module!=='undefined')module.exports=WestboundMetrics;
