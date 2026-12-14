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

  const integer=x=>Number.isInteger(x)&&x>=0;
  function cycleMatches(data,base){
    if(data?.version!==1||data.start!==base.start||data.clockHash!==base.clockHash||
        !Array.isArray(data.rows)||data.rows.length!==7)return false;
    const slot=a=>Array.isArray(a)&&a.length===2&&a.every(integer)&&a[1]>0&&a[0]+a[1]<=3600;
    const ids=a=>Array.isArray(a)&&a.every(p=>integer(p)&&p>=1&&p<=8);
    return data.rows.every((r,j)=>r.i===j&&r.name===base.rows[j].name&&
      [r.windows,r.separate,r.fullyKnown,r.toMain,r.toSide,r.outsideMain,r.outsideSide].every(integer)&&
      r.windows>=r.separate&&r.toMain<=r.separate&&r.toSide<=r.separate&&
      r.outsideMain<=r.toMain&&r.outsideSide<=r.toSide&&Array.isArray(r.pairs)&&
      r.pairs.some(p=>p.toMain>0)===(r.toMain>0)&&r.pairs.some(p=>p.toSide>0)===(r.toSide>0)&&
      r.pairs.every(p=>slot(p.main)&&slot(p.side)&&
        p.toMain===Math.max(0,p.side[1]-15)&&p.toSide===Math.max(0,p.main[1]-15)&&
        (p.toMain||p.toSide)&&Array.isArray(p.origins)&&p.origins.length&&p.origins.every(o=>
          integer(o.lo)&&integer(o.hi)&&o.hi<3600&&o.hi-o.lo>=40&&o.hi-o.lo<=360&&
          [p.main,p.side].every(([t,d])=>t>=o.lo&&t+d<=o.hi)&&integer(o.missing)&&o.missing<=o.hi-o.lo&&
          ids(o.mismatch)&&ids(o.refs)&&o.refs.length&&o.refs.every(p=>p===2||p===6)&&
          typeof o.continuous==='boolean'&&typeof o.outside==='boolean')));
  }

  function describeCycles(r){
    const first='We checked '+r.windows+' windows. Up to '+r.separate+
      ' had a usable pair without overlap. ';
    const reporting=r.fullyKnown?'':' No window met the full eight-phase repeat check.';
    if(!r.pairs.length)return first+'No pair passed both checks.'+reporting;
    const one=r.pairs.every(p=>p.main[0]===r.pairs[0].main[0])&&
      r.pairs.every(p=>p.origins.some(o=>o.outside&&o.continuous));
    if(one&&r.toSide===1&&r.toMain===1&&r.outsideMain===1&&r.outsideSide===1)
      return first+'Only one event passed both checks. It falls outside the editor cycle. '+
        'Both directions of transfer use that same event. It did not recur in another disjoint window.'+reporting;
    const counts='Counting disjoint windows gives '+r.toMain+' for a transfer to SR-436 and '+
      r.toSide+' for a transfer to a side street. ';
    if(r.pairs.every(p=>p.origins.every(o=>!o.outside)))
      return first+counts+'All qualifying intervals overlap the editor cycle.'+reporting;
    if(r.pairs.every(p=>p.origins.every(o=>o.mismatch.length)))
      return first+counts+'Repeating the cycle would contradict a reported phase at the next green start.'+reporting;
    return first+counts+'Outside the editor cycle, '+r.outsideMain+' toward SR-436 and '+
      r.outsideSide+' toward a side street also have one fully reported green per through phase and no known conflict at repeat.'+reporting;
  }

  function cycleView(r,start,grid,tr){
    const $=id=>document.getElementById(id);
    $('cycleTitle').textContent=r.name+' · Does the result hold across the hour?';
    $('cycleSummary').textContent=describeCycles(r);
    const table=$('cycleTable');
    table.replaceChildren();
    const note=$('cycleNote');
    note.textContent='Each window runs from one reported green start to the next on phase 2 or 6. Overlapping windows can contain the same event.';
    if(r.pairs.length){
      const stamp=([t,d])=>new Date((start+t)*1000).toLocaleTimeString('en-GB',{
        timeZone:'America/New_York',hourCycle:'h23'})+' · '+d+' s';
      const labels=['SR-436 interval','Side interval','To SR-436','To side street','Window starts on','At repeat'];
      const limit=n=>n?'Up to '+n+' s':'None';
      const phase=a=>[...new Set(a)].map(n=>'P'+n).join(', ');
      table.innerHTML=grid(labels,r.pairs.map(p=>{
        const mismatch=phase(p.origins.flatMap(o=>o.mismatch));
        const status=mismatch?mismatch+' differs':p.origins.some(o=>o.missing)?'Partial record':'Check repeat';
        return tr(['SR-436 · '+stamp(p.main),stamp(p.side),limit(p.toMain),limit(p.toSide),
          phase(p.origins.flatMap(o=>o.refs)),status]);
      }));
      for(const line of table.querySelectorAll('tbody tr')){
        [...line.cells].forEach((cell,k)=>{cell.dataset.label=labels[k];});
      }
      note.textContent+=' Each pair appears once. Times use America/New_York. These are hypothetical limits only. Do not add rows or use them as timing recommendations. A phase differs if repeating the window contradicts its next reported color. The eight-phase check requires all colors throughout the window and a matching next state.';
    }
    $('cycleCheck').hidden=false;
  }

  let cycles;
  async function showCycles(base,index,grid,tr,ticket){
    try{
      cycles??=fetch('/florida-simulation-phase-cycles.local.json',{cache:'no-store'})
        .then(res=>res.ok?res.json():null);
      const data=await cycles;
      if(ticket===version&&cycleMatches(data,base))cycleView(data.rows[index],base.start,grid,tr);
    }catch{ /* The single-cycle evidence remains available without this supplement. */ }
  }

  let promise,version=0,jump=true;
  async function show(period,index,grid,tr,select){
    const $=id=>document.getElementById(id),ticket=++version;
    $('transferCheck').hidden=true;
    $('cycleCheck').hidden=true;
    if(!period)return;
    try{
      promise??=fetch('/florida-simulation-phase-slots.local.json',{cache:'no-store'}).then(async res=>{
        if(!res.ok)throw Error('Missing optional templates');
        const x=await res.json();
        if(!await compatible(x,period))throw Error('Different phase study');
        return x;
      });
      const base=await promise,rows=base.rows;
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
      showCycles(base,index,grid,tr,ticket);
      if(jump&&location.hash==='#transferCheck'){
        $('transferCheck').open=true;$('transferCheck').scrollIntoView();
      }
      jump=false;
    }catch{if(ticket===version)$('transferCheck').hidden=true;}
  }
  return {show,compatible,profile,message,cycleMatches,describeCycles};
})();
if(typeof module!=='undefined')module.exports=FloridaSlots;
