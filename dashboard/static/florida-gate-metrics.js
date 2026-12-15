'use strict';
const GateMetrics=(()=>{
  // Isolate each effect and provide an explicit combined view.
  const modes={
    demand:{before:'baseline',after:'boston',old:'revised',next:'revised'},
    gates:{before:'baseline',after:'baseline',old:'original',next:'revised'},
    combined:{before:'baseline',after:'boston',old:'original',next:'revised'},
    extra:{before:'boston',after:'both',old:'revised',next:'revised'}
  };
  function reasons(row,k,ref,model){
    const r=row[ref],m=row[model],list=[];
    if(k==='count'&&row.boundary)list.push('demand input');
    if(r.covered<240)list.push('frame coverage below 240 s');
    if(row.known<240)list.push('known signal below 240 s');
    const gate=k==='count'?r.countGate:r;
    if(!gate.stop||gate.n/gate.stop<.5)list.push('weak two-gate visibility');
    if(k==='count'&&!r.count)list.push('zero without independent visibility');
    if(k==='delay'&&(r.n<15||!Number.isFinite(r.delay)))list.push('under 15 measured trips');
    if(!Number.isFinite(m[k]))list.push('insufficient simulated service');
    return list;
  }
  function values(r,k,mode){
    const m=modes[mode],a=r[m.old][k],b=r[m.next][k],x=r[m.before][k],y=r[m.after][k];
    const before=reasons(r,k,m.old,m.before),after=reasons(r,k,m.next,m.after);
    const oldError=before.length?null:x-a,newError=after.length?null:y-b;
    return {a,b,x,y,oldError,newError,before,after,
      delta:oldError===null||newError===null?null:Math.abs(newError)-Math.abs(oldError)};
  }
  function summarize(rows,k,mode){
    let before=0,after=0,n=0,gained=0,lost=0;
    for(const r of rows){
      const v=values(r,k,mode);
      if(v.delta!==null){before+=Math.abs(v.oldError);after+=Math.abs(v.newError);n++;}
      else if(v.newError!==null)gained++;
      else if(v.oldError!==null)lost++;
    }
    return {n,gained,lost,before:n?before/n:null,after:n?after/n:null,delta:n?(after-before)/n:null};
  }
  return {modes,reasons,values,summarize};
})();
if(typeof module!=='undefined')module.exports=GateMetrics;
