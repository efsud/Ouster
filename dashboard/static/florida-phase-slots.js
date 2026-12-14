'use strict';
// Optional, read-only diagnostic. Never applies an edit to the schedule.
const FloridaSlots=(()=>{
  const count=(options,predicate)=>options.filter(predicate).length;
  function profile(options){
    const clean=p=>p.exact&&p.red;
    return {n:options.length,duration:count(options,p=>p.same),exact:count(options,p=>p.exact),
      plus:count(options,p=>clean(p)&&p.plus),minus:count(options,p=>clean(p)&&p.minus)};
  }

  async function compatible(report,period){
    if(report?.version!==1||report.start!==period.start||report.rows.length!==7)return false;
    const bytes=new TextEncoder().encode(JSON.stringify(period.evidence.map(r=>r.prior)));
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(report.clockHash!==Array.from(hash,b=>b.toString(16).padStart(2,'0')).join(''))return false;
    return report.rows.every(({i,name,cycle,options},j)=>i===j&&period.rows.find(r=>r.i===i)?.site===name&&
      Number.isInteger(cycle)&&cycle>=40&&cycle<=360&&count(options,p=>p.selected)===1&&
      options.every(p=>['plus','minus','selected','same','exact','red'].every(k=>typeof p[k]==='boolean')&&
        (p.plus||p.minus)&&(!p.exact||p.same)));
  }

  function message(row){
    const a=profile(row.options),first=row.name+' · '+row.cycle+' s cycle. ';
    if(a.plus)return first+'At least one pair passed both checks for a transfer to SR-436.';
    if(a.minus)return first+a.minus+' pairs preserve the gaps and have explicit opposing red, but only when time moves from SR-436 to the side street.';
    if(a.exact)return first+'Some transfers keep every gap in place. The opposing phases are incompletely reported.';
    if(a.duration)return first+'Some pairs keep the same missing seconds per phase in total. They change which seconds are missing.';
    return first+'Every eligible transfer changes the total missing time on at least one phase.';
  }

  let promise,version=0,jump=true;
  async function show(period,index,grid,tr,select){
    const $=id=>document.getElementById(id),ticket=++version;
    $('transferCheck').hidden=true;
    if(!period)return;
    try{
      promise??=fetch('/florida-simulation-phase-slots.local.json',{cache:'no-store'}).then(async res=>{
        if(!res.ok)throw Error('Missing optional templates');
        const x=await res.json();
        if(!await compatible(x,period))throw Error('Different phase study');
        return x.rows;
      });
      const rows=await promise;
      if(ticket!==version)return;
      const focus=rows[index];
      $('transferFocus').textContent=message(focus);
      const titles=['Source cycle','Pairs tested','Same missing duration','Same missing seconds','Both checks · to SR-436','Both checks · to side street'];
      $('transferTable').innerHTML=grid(titles,rows.map(r=>{
        const x=profile(r.options);
        return tr(['<button data-choose="'+r.i+'"></button>',x.n,x.duration,x.exact,x.plus,x.minus],r.i===index);
      }));
      for(const [j,line] of [...$('transferTable').querySelectorAll('tbody tr')].entries()){
        const b=line.querySelector('button');
        b.textContent=rows[j].name;b.onclick=()=>select(j);
        [...line.cells].forEach((cell,k)=>{cell.dataset.label=titles[k];});
      }
      $('transferCheck').hidden=false;
      if(jump&&location.hash==='#transferCheck'){
        $('transferCheck').open=true;$('transferCheck').scrollIntoView();
      }
      jump=false;
    }catch{if(ticket===version)$('transferCheck').hidden=true;}
  }
  return {show,compatible,profile,message};
})();
if(typeof module!=='undefined')module.exports=FloridaSlots;
