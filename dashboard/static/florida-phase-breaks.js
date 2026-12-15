/* Retrospective test only. Never read by the CTM or used as signal input. */
'use strict';
const FloridaBreaks=(()=>{
  const $=id=>document.getElementById(id);
  const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const colors={G:'Green',R:'Red',Y:'Yellow','?':'Unknown'};
  let ready,pending,request=0,jumped=false;
  function bar(s,start){
    const description=Array.from(s,x=>colors[x]).join(', ');
    return '<span class="seconds" role="img" aria-label="'+description+'">'+
      Array.from(s,(x,j)=>'<i data-state="'+x+'" title="'+stamp(start+j)+' · '+colors[x]+'"></i>').join('')+'</span>';
  }
  function valid(test,period,sites){
    return test.version===1&&test.start===period.start&&test.sites.length===7&&test.sites.every((s,i)=>
      s.name===sites[i].name&&[2,6].every(p=>{
        const clock=period.evidence[i].prior.map(([n,state])=>state[p-1].repeat(n)).join('');
        return s.phases[p].cuts.every(v=>{
          const known=Array.from(clock.slice(v.a,v.b)).filter(x=>x!=='?');
          return v.a>=2400&&v.a<v.b&&v.b<=3600&&v.b-v.a<=15&&Object.hasOwn(colors,v.left)&&
            known.length===v.known&&known.filter(x=>v.left==='G'&&x!=='G').length===v.falseGreen&&
            known.filter(x=>x==='G'&&['Y','R'].includes(v.left)).length===v.missedGreen;
        });
      }));
  }
  function draw(i,p,bin,prior,select){
    const clock=prior.map(([n,state])=>state[p-1].repeat(n)).join('');
    const site=ready.sites[i],{cuts,onsets}=site.phases[p],all=ready.fixed;
    $('breakIntro').textContent='We hid the polls between two reports more than 10 and at most 15 seconds apart near each five-minute start. Across seven sites, carrying the last color produced '+
      all.hold.falseGreen+' false green seconds and missed '+all.hold.missedGreen+' seconds of green. When we required the same color and update time on both sides, the estimate agreed with the recording on '+
      all.exact.agree+' seconds. We withheld '+(all.exact.known-all.exact.compared)+' of '+all.exact.known+' known seconds.';
    $('breakTitle').textContent=site.name+' · Phase '+p+' · America/New_York';
    $('breakRows').innerHTML='<table><thead><tr>'+['Start','Recorded','Hold last color','Same update required','False green · hold','Missed green · hold'].map(v=>'<th>'+v+'</th>').join('')+
      '</tr></thead><tbody>'+cuts.map(v=>{
        const t=ready.start+v.a,n=v.b-v.a,j=1+Math.floor(v.a/300);
        return '<tr class="'+(j===bin?'current':'')+'"><td><button data-j="'+j+'">'+stamp(t)+'</button></td>'+
          [bar(clock.slice(v.a,v.b),t),bar(v.left.repeat(n),t),bar((v.accepted?v.left:'?').repeat(n),t),
            v.falseGreen+' s',v.missedGreen+' s'].map(cell=>'<td>'+cell+'</td>').join('')+'</tr>';
      }).join('')+'</tbody></table>';
    for(const btn of $('breakRows').querySelectorAll('button'))btn.onclick=()=>select(+btn.dataset.j);
    const errors=cuts.reduce((sum,v)=>sum+v.falseGreen+v.missedGreen,0);
    const withheld=cuts.filter(v=>!v.accepted).length;
    $('breakFinding').textContent=cuts.length+' of 4 time windows were eligible for this phase. Carrying the last color misclassified '+
      errors+' seconds. With the stricter rule, we withheld '+withheld+(withheld===1?' window.':' windows.')+
      ' Both endpoints must have an initialized snapshot.';
    const newGreen=onsets.exact.green+onsets.tail.green;
    $('breakTail').textContent='A separate stress test started just after green began. At this phase, '+onsets.comparable+
      ' of '+onsets.tests+' trials produced a hypothetical green run of at least 166 seconds. Of '+
      newGreen+' green seconds suggested during and after the breaks, '+(onsets.exact.sideUnknown+onsets.tail.sideUnknown)+
      ' lacked a full pair of side-street reports. The two tests can overlap.';
  }
  async function show(active,i,p,bin,period,sites,select){
    const ticket=++request;
    if(!active||![2,6].includes(p)){$('shortBreaks').hidden=true;return;}
    try{
      if(!ready){
        pending??=fetch('/florida-simulation-phase-breaks.local.json',{cache:'no-store'}).then(async res=>{
          if(!res.ok)throw Error('Missing test');
          const data=await res.json();
          if(!valid(data,period,sites))throw Error('Different study');
          return data;
        });
        ready=await pending;
      }
      if(ticket!==request)return;
      draw(i,p,bin,period.evidence[i].prior,select);$('shortBreaks').hidden=false;
      if(!jumped&&location.hash==='#shortBreaks'){
        jumped=true;$('shortBreaks').open=true;$('shortBreaks').scrollIntoView();
      }
    }catch{
      if(ticket===request){$('shortBreaks').hidden=true;pending=null;ready=null;}
    }
  }
  return {show};
})();
