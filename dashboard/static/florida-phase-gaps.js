/* Read-only November gap attribution, independent of CTM predictions. */
'use strict';
const FloridaGaps=(()=>{
  const $=id=>document.getElementById(id);
  const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const sum=x=>Object.values(x).reduce((a,b)=>a+b,0);
  const label={G:'Green',R:'Red',Y:'Yellow'};
  const reasons={
    edge:'No pair of polls at the hour boundary',session:'Different recording sessions',
    spacing:'Polls more than 10 s apart',init:'Incomplete snapshot',switch:'Snapshot readiness changed',
    restart:'No fresh channel update after a long poll interval',carry:'State from before this partial record',
    reset:'No new update after the channel disappeared',expired:'Report more than 180 s old',
    missing:'Missing channel or color',timestamp:'Missing update time',ahead:'Channel time later than poll label',
    change:'Unresolved change between polls',rejected:'Conflict check blocked the report'
  };
  const table=(head,rows)=>'<table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  let pending,data,view;

  function verify(d,period,sites){
    if(d.version!==1||d.start!==period.start||d.sites.length!==7)throw Error('Different recording');
    for(const [i,s] of d.sites.entries()){
      if(s.name!==sites[i].name)throw Error('Unknown location');
      const prior=period.evidence[i].prior,trial=period.evidence[i].trial;
      for(let p=1;p<=8;p++){
        const get=runs=>runs.map(([n,str])=>str[p-1].repeat(n)).join('');
        const before=get(prior),after=get(trial),z=s.phases[p];
        const unknown=x=>x.split('?').length-1;
        const check=(a,b,k)=>sum(k.strict)===unknown(before.slice(a,b))&&
          sum(k.residual)===unknown(after.slice(a,b))&&sum(k.strict)-sum(k.residual)===sum(k.recovered);
        if(before.length!==3600||after.length!==3600||!check(0,3600,z.hour)||!check(0,620,z.opening)||
            z.bins.length!==12||!z.bins.every((b,j)=>check(j*300,(j+1)*300,b)))throw Error('Inconsistent counts');
        const runs=Array.from(after.matchAll(/\?+/g));
        if(runs.length!==z.gaps.length||!z.gaps.every(({a,b,reasons},j)=>
          a===runs[j].index&&b-a===runs[j][0].length&&sum(reasons)===b-a))throw Error('Different gaps');
      }
    }
    return d;
  }

  let receiptLoad;
  async function receiptNote(i,p){
    const note=$('receiptNote'),activeView=view;
    note.hidden=true;
    if(![2,6].includes(p)||!data.sites[i].phases[p].hour.residual.ahead)return;
    try{
      receiptLoad??=fetch('/florida-simulation-phase-receipts.local.json',{cache:'no-store'}).then(async res=>{
        if(!res.ok)throw Error('Missing optional evidence');
        const evidence=await res.json();
        if(evidence.version!==1||evidence.start!==data.start||evidence.sites.length!==7||
          !evidence.sites.every((s,k)=>s.name===data.sites[k].name&&[2,6].every(q=>
            s.phases[q].n===(data.sites[k].phases[q].hour.residual.ahead||0))))throw Error('Mismatched evidence');
        return evidence;
      });
      const evidence=await receiptLoad;
      if(view!==activeView||$('gaps').hidden)return;
      const x=evidence.sites[i].phases[p];
      const green=x.repeat.green+x.sequence.green,missing=x.repeat.sideUnknown+x.sequence.sideUnknown;
      note.textContent='Full hour · The recorder timestamps each poll before reading the channels. The next report repeated '+
        x.next+' of '+x.events+' later updates on phase '+p+'. Of '+x.n+' affected seconds, '+x.repeat.seconds+
        ' fit a repeated report and '+x.sequence.seconds+' more fit a sequence of changes within 10 s. '+
        (green?'Side-street evidence was incomplete for '+missing+' of '+green+' possible green seconds. ':'')+
        'All affected seconds remain unknown in the replay.';
      note.hidden=false;
    }catch{receiptLoad=null;}
  }

  function draw(){
    const {i,p,bin,select}=view,site=data.sites[i],z=site.phases[p];
    const a=bin?(bin-1)*300:0,b=bin?a+300:3600;
    const window=bin?z.bins[bin-1]:z.hour;
    const gaps=z.gaps.filter(g=>g.a<b&&g.b>a);
    const time=j=>stamp(data.start+j);
    $('gapPlace').textContent=site.name+' · Phase '+p+' · '+time(a)+'–'+time(b)+' America/New_York';
    $('gapFinding').textContent='The original clock lacked '+sum(window.strict)+' of '+(b-a)+
      ' seconds. Partial reports restored '+sum(window.recovered)+' s, including '+(window.recovered.G||0)+
      ' s of green. '+sum(window.residual)+' s remain unknown.';
    const keys=Object.keys(reasons).filter(k=>window.strict[k]||window.residual[k]);
    $('gapCauses').innerHTML=keys.length?table(['Reason','Original gaps · s','Trial gaps · s'],
      keys.map(k=>[reasons[k],window.strict[k]||0,window.residual[k]||0])):'';
    $('receiptNote').hidden=true;
    if(window.residual.ahead)receiptNote(i,p);
    const first=z.opening.residual,renew=first.restart||0;
    $('gapOpening').hidden=!(p===2||p===6)||!renew;
    if(!$('gapOpening').hidden){
      $('gapOpening').textContent='In the first 620 seconds of the hour, '+(first.spacing||0)+
        ' s lacked a close pair of polls. Another '+renew+' s were excluded because the channel still carried the earlier update time after polling resumed. Repeated copies cannot confirm uninterrupted green.';
    }
    const journal=data.journal;
    $('gapJournal').hidden=journal?.siteIndex!==i||!(p===2||p===6);
    if(!$('gapJournal').hidden){
      const info=journal;
      $('gapFrame').textContent='During the '+(info.b-info.a)+' s signal gap starting at '+time(info.a)+
        ', the recorder saved '+info.frames.toLocaleString('en-US')+' object frames covering '+info.coveredSeconds+
        ' seconds. Two phase polls were '+info.pollInterval.toFixed(2)+' s apart, just over the 10 s limit. The next '+
        info.repeated+' polls repeated the earlier green timestamps. These are cached readings.';
      $('gapBurst').textContent='A separate '+info.receiptGap.toFixed(2)+' s pause in frame arrivals began at '+
        time(info.receiptFrom)+'. The sensor clock advanced '+info.sensorStep.toFixed(3)+
        ' s between the two frames. This suggests a delivery delay. The existing trajectory data still flag this interval.';
    }
    const side=[2,4,6,8].includes(p);
    const header=['Gap starts','Length','Before','After',...(side?['Opposing G or Y','Opposing unknown']:[]),'Why it remains unknown'];
    $('gapRuns').innerHTML=gaps.length?table(header,gaps.map(g=>[
      '<button data-at="'+g.a+'">'+time(g.a)+'</button>',(g.b-g.a)+' s',label[g.left]||'—',label[g.right]||'—',
      ...(side?[g.opposed+' s',g.incomplete+' s']:[]),
      Object.entries(g.reasons).map(([k,t])=>t+' s · '+reasons[k]).join('<br>')])):'No remaining gaps in this interval.';
    $('gapOpposing').textContent=side?'Opposing through phases '+([2,6].includes(p)?'4 and 8':'2 and 6')+
      ' are checked for any visible green or yellow and for any missing indication. These checks can overlap. Neither verifies turn conflicts or all-red clearance.':
      'No opposing movement test is assigned to this phase.';
    for(const btn of $('gapRuns').querySelectorAll('button'))btn.onclick=()=>select(i,p,1+Math.floor(+btn.dataset.at/300));
    const h=data.through;
    $('gapTotal').textContent='Full hour · '+sum(h.strict)+' through phase-seconds originally unknown, '+
      sum(h.recovered)+' recovered and '+sum(h.residual)+' still unknown.';
    const rows=data.sites.map((s,j)=>{
      const cell=q=>{
        const v=s.phases[q].hour;
        return ['<button data-i="'+j+'" data-p="'+q+'">'+(q===2?'WB':'EB')+' · P'+q+'</button>',sum(v.strict),sum(v.recovered),sum(v.residual)];
      };
      return ['<span></span>',...cell(2),...cell(6)];
    });
    const cols=['Phase','Missing · s','Restored · s','Left · s'];
    $('gapAll').innerHTML=table(['Site',...cols,...cols],rows);
    $('gapAll').querySelectorAll('td span').forEach((el,j)=>{
      el.textContent=data.sites[j].name;
      if(i===j)el.closest('tr').classList.add('current');
    });
    for(const btn of $('gapAll').querySelectorAll('button'))btn.onclick=()=>select(+btn.dataset.i,+btn.dataset.p,0);
  }

  async function show(active,i,p,bin,period,sites,select){
    $('gaps').hidden=!active;
    if(!active){
      $('openGaps').href='/florida-phase-study.html?date=nov&dir='+$('dir').value+'&site='+i+'&phase='+p+'#gaps';
      return;
    }
    view={i,p,bin,select};
    try{
      if(!data){
        pending??=fetch('/florida-simulation-phase-gaps.local.json',{cache:'no-store'}).then(async res=>{
          if(!res.ok)throw Error('Missing gaps file');
          return verify(await res.json(),period,sites);
        });
        data=await pending;
      }
      draw();$('gapReady').hidden=false;$('gapStatus').hidden=true;
    }catch{
      $('gapReady').hidden=true;$('gapStatus').hidden=false;
      $('gapStatus').textContent='The optional November gap attribution is unavailable. The original phase results remain available.';
      data=null;pending=null;
    }
  }
  return {show};
})();
