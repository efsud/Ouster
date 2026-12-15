'use strict';
const FloridaEssex=(()=>{
  const signature=(study,boston)=>JSON.stringify([study.periods.nov.start,study.physics,study.geometry,
    study.periods.nov.evidence[3].prior,study.periods.nov.evidence[3].trial,boston.trace]);
  const nat=x=>Number.isSafeInteger(x)&&x>=0;
  const bounds=v=>v?.length===2&&v.every(x=>Number.isFinite(x)&&x>=0)&&v[0]<=v[1]+1e-7;
  async function compatible(report,study,boston){
    if(report?.version!==1||report.start!==boston.start||report.bins?.length!==4)return false;
    const bytes=new TextEncoder().encode(signature(study,boston));
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(report.key!==Array.from(hash,b=>b.toString(16).padStart(2,'0')).join(''))return false;
    return report.bins.every(({bin,green,obs,before,after},j)=>bin===j+1&&nat(green)&&green<=300&&
      ['stable','shared','redSeconds','all','debursted','receipt','both','continued','red'].every(k=>nat(obs[k]))&&
      obs.shared<=obs.stable&&obs.stable<=green&&obs.redSeconds+green<=300&&obs.both<=obs.debursted&&
      obs.both<=obs.receipt&&obs.continued<=obs.both&&obs.red+obs.debursted<=obs.all&&
      [before,after].every(r=>bounds(r.stable)&&bounds(r.all)&&r.stable[1]<=r.all[1]+1e-7&&nat(r.mixed)));
  }

  // Round intervals outwards. Preserve a sub-hundredth positive flow.
  function format([lo,hi]){
    if(!hi)return '0';
    if(hi<.01)return '<0.01';
    const a=(Math.floor(100*lo)/100).toFixed(2),b=(Math.ceil(100*hi)/100).toFixed(2);
    return a===b?a:a+'–'+b;
  }
  function finding(row,stamp,start){
    const t=start+(row.bin-1)*300;
    const a=row.obs;
    return stamp(t)+'–'+stamp(t+300)+' · '+a.both+' westbound through passages fell on stable green using both timestamps. '+
      a.continued+' of those tracks reached the sensor center without a break. '+
      'The CTM let '+format(row.before.stable)+' vehicle equivalents through before recovery and '+
      format(row.after.stable)+' with the additional Renaissance reports.';
  }
  function description(r){
    const a=r.obs;
    return 'Of '+a.all+' observed through passages, '+a.debursted+' fell on stable P2 green using the adjusted clock and '+
      a.receipt+' using the original receipt clock. '+a.red+' fell on stable P2 red on both. '+
      'P6 was also green for '+a.shared+' of the '+a.stable+' stable P2 green seconds.'+
      (a.stable&&a.stable===a.shared?' These crossings cannot tell the two green phases apart.':'');
  }
  let request,ticket=0,jump=true;
  async function show(study,chosen,stamp,grid,tr,go,mesh){
    const $=id=>document.getElementById(id),id=++ticket;
    $('essexThrough').hidden=true;
    if(!study)return;
    try{
      request??=fetch('/florida-simulation-phase-essex.local.json',{cache:'no-store'}).then(async r=>{
        if(!r.ok)throw Error('No Essex comparison');
        const report=await r.json();
        if(!await compatible(report,study,study.periods.boston))throw Error('Different Essex replay');
        let supply,carry;
        try{supply=FloridaAvailability.calculate(study,study.periods.boston,report,mesh);}
        catch{supply=null;}
        if(supply){
          try{carry=FloridaCarry.analyze(study,study.periods.boston,report,mesh);}
          catch{carry=null;}
        }
        return {report,supply,carry};
      });
      const {report,supply,carry}=await request;
      if(id!==ticket)return;
      const active=report.bins.find(r=>r.bin===chosen)||report.bins[1];
      $('essexFinding').textContent=finding(active,stamp,report.start);
      $('essexClocks').textContent=description(active);
      const head=['Essex WB · Eastern','Stable P2 green · s','Observed on green','Reached center','CTM before','CTM with reports'];
      const flow=v=>v==='<0.01'?'&lt;0.01':v;
      $('essexTable').innerHTML=grid(head,report.bins.map(r=>tr([
        '<button data-essex="'+r.bin+'">'+stamp(report.start+(r.bin-1)*300)+'</button>',r.obs.stable,
        r.obs.both,r.obs.continued,flow(format(r.before.stable)),flow(format(r.after.stable))],r.bin===active.bin)));
      for(const line of $('essexTable').querySelectorAll('tbody tr')){
        [...line.cells].forEach((v,j)=>{v.dataset.label=head[j];});
        const btn=line.querySelector('button');
        btn.onclick=()=>go(+btn.dataset.essex);
      }
      if(supply)FloridaAvailability.display(supply,active.bin,stamp,grid,tr,go,carry);
      else $('essexMass').hidden=true;
      $('essexThrough').hidden=false;
      if(jump&&location.hash==='#essexMass'&&supply){
        $('essexThrough').open=true;$('essexMass').open=true;$('essexMass').scrollIntoView();
      }
      if(jump&&location.hash==='#essexThrough'){
        $('essexThrough').open=true;$('essexThrough').scrollIntoView();
      }
      jump=false;
    }catch{if(id===ticket)$('essexThrough').hidden=true;}
  }
  return {signature,compatible,format,finding,description,show};
})();
if(typeof module!=='undefined')module.exports=FloridaEssex;
