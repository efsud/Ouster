/* Single hidden phase, retrospective only. No control signal or CTM input. */
'use strict';
const FloridaEdges=(()=>{
  const $=id=>document.getElementById(id);
  const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const label={G:'Green',Y:'Yellow',R:'Red','?':'Unknown'};
  const reasons={sparse:'Too few cycles',conflict:'Earlier conflict',noSource:'No matching partner event',
    opposed:'Side-street conflict',marked:'Estimated'};
  const split=(a,b)=>b?a+' / '+b:'—';
  const table=(head,rows)=>'<table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  const expand=(prior,p)=>prior.map(([n,s])=>s[p-1].repeat(n)).join('').slice(2400);
  let report,pending,context;
  function bands(start,prior,rule,events){
    const x=t=>130+755*t/1200;
    const colors={G:'#258672',Y:'#e9b133',R:'#c75544','?':'url(#edgeMissing)'};
    let svg='<svg viewBox="0 0 935 124" role="img" aria-label="Recorded partner, estimated changes and revealed target">'+
      '<defs><pattern id="edgeMissing" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#e4e7e4"/>'+
      '<path d="M5 0L0 5" stroke="#a5b3ac"/></pattern></defs><g font-size="12" fill="#163e40">';
    for(const [p,y,name] of [[rule.source,6,'Visible'],[rule.target,67,'Revealed']]){
      const s=expand(prior,p);
      if(s.length!==1200)throw Error('Different hour');
      svg+='<text x="1" y="'+(y+15)+'">'+name+' · P'+p+'</text>';
      for(let t=0,b;t<s.length;t=b){
        b=t+1;while(s[b]===s[t])b++;
        svg+='<rect x="'+x(t)+'" y="'+y+'" width="'+(x(b)-x(t))+'" height="21" fill="'+colors[s[t]]+'"><title>'+
          stamp(start+t)+' · '+label[s[t]]+' · '+(b-t)+' s</title></rect>';
      }
    }
    svg+='<text x="1" y="51">Estimated times</text><path d="M130 47h755" stroke="#bdcdc6"/>';
    for(const e of events.filter(e=>e.outcome==='marked')){
      svg+='<g transform="translate('+x(e.t)+' 47)"><path d="M0 -42v84" stroke="#173c3a" stroke-dasharray="2 2"/>'+
        '<path d="M0 -7L7 0 0 7 -7 0Z"><title>'+stamp(start+e.t)+' · Estimated change</title></path></g>';
    }
    for(let j=0;j<=1200;j+=300)svg+='<text x="'+x(j)+'" y="110" text-anchor="middle">'+stamp(start+j)+'</text>';
    $('edgeBands').innerHTML=svg+'</g></svg>';
  }
  function draw(){
    const {idx,dir,prior,inspect}=context,site=report.sites[idx],p=dir==='westbound'?2:6;
    const kind=$('edgeKind').value,word=kind==='RG'?'starts':'ends',total=report.summary[kind];
    const {rule:r,events,scores:s}=site.phases[p][kind],start=report.start+report.trainEnd;
    $('edgeDir').value=dir;
    $('edgeTitle').textContent=site.name+' · P'+r.source+' visible, P'+p+' hidden';
    const why=r.conflicts?'The earlier recording contains '+r.conflicts+' conflicting changes.':
      r.support+' complete earlier cycles support this link. The test requires '+report.minimum+'.';
    $('edgeFinding').textContent=r.eligible?
      r.support+' earlier cycles supported a shared change. '+s.exact+' of '+s.observed+' recorded green '+word+
      ' were identified exactly. '+s.false+' incorrect, '+s.unknown+' unscorable. Side-street reports were incomplete for '+
      s.sideUnknown+' of '+s.markers+' estimates.':'No estimate. '+why+' The later recording shows '+s.observed+' green '+word+' on P'+p+'.';
    bands(start,prior,r,events);
    $('edgeCoverage').textContent='Both directions across seven sites · '+total.exact+' of '+total.observed+
      ' recorded green '+word+' identified. Copying every partner change would give '+total.blindExact+' exact, '+
      total.blindFalse+' incorrect and '+total.blindUnknown+' unscorable changes.';
    // Display durations only after revealing the reference, never as inputs.
    const seen=expand(prior,r.source),hidden=expand(prior,p);
    function description(seq,t){
      const pair=seq.slice(t-1,t+1);
      let value=label[pair[0]]+' → '+label[pair[1]];
      if(kind==='GY'&&pair==='GY'){
        let a=t-1;while(a>0&&seq[a-1]==='G')a--;
        if(a>0&&seq[a-1]==='R')value+=' · '+(t-a)+' s green';
      }else if(kind==='GY'&&pair==='GG'){
        let b=t;while(b<seq.length&&seq[b]==='G')b++;
        value+=' · ≥'+(b-t)+' s left';
      }
      return value;
    }
    $('edgeEvents').innerHTML=events.length?table(['Time','Visible P'+r.source,'Revealed P'+p,'Decision','Same change?'],
      events.map(e=>{
        return ['<button data-time="'+e.t+'">'+stamp(start+e.t)+'</button>',description(seen,e.t),
          description(hidden,e.t),reasons[e.outcome],e.outcome==='noSource'?'—':({exact:'Yes',different:'No',unknown:'Unknown'})[e.result]];
      })):'No transitions were available in either phase.';
    for(const btn of $('edgeEvents').querySelectorAll('button')){
      btn.onclick=()=>inspect(1+Math.floor((+btn.dataset.time+report.trainEnd)/300),p);
    }
    $('edgeSites').innerHTML=table(['Intersection','Earlier joint cycles','Supporting cycles','Earlier conflicts',
      'Earlier unknowns','Later estimated','Exact / observed','Blind copy correct / scored'],report.sites.map((site,i)=>{
      const {rule:a,scores:b}=site.phases[p][kind];
      return ['<button data-site="'+i+'"></button>',a.joint,a.support,a.conflicts,a.unknown,b.markers,
        split(b.exact,b.observed),split(b.blindExact,b.blindExact+b.blindFalse)];
    }));
    for(const btn of $('edgeSites').querySelectorAll('button')){
      const i=+btn.dataset.site;btn.textContent=report.sites[i].name;
      if(i===idx)btn.closest('tr').classList.add('current');
      btn.onclick=()=>{$('site').value=String(i);$('site').dispatchEvent(new Event('change'));};
    }
  }
  async function show(active,idx,dir,period,sites,inspect){
    $('edges').hidden=!active;
    if(!active){
      $('openEdges').href='/florida-phase-study.html?date=nov&site='+idx+'&dir='+dir+'#edges';
      return;
    }
    context={idx,dir,prior:period.evidence[idx].prior,inspect};
    try{
      if(!report){
        pending??=fetch('/florida-simulation-phase-edges.local.json',{cache:'no-store'}).then(async res=>{
          if(!res.ok)throw Error('Missing comparison');
          const d=await res.json();
          if(d.version!==1||d.start!==period.start||d.trainEnd!==2400||d.sites.length!==7||
            !d.sites.every((s,i)=>s.name===sites[i].name))throw Error('Different recording');
          for(const [i,site] of d.sites.entries())for(const p of [2,6]){
            const prior=period.evidence[i].prior,target=expand(prior,p),src=expand(prior,8-p);
            for(const k of ['GY','RG']){
              const z=site.phases[p][k];
              if(z.rule.source!==8-p||z.rule.target!==p||z.rule.event!==k||
                 !z.events.every(e=>e.t>0&&e.t<1200&&target.slice(e.t-1,e.t+1)===e.observed&&
                    (src.slice(e.t-1,e.t+1)===k)===(e.outcome!=='noSource')))throw Error('Clock mismatch');
            }
          }
          $('edgeKind').onchange=draw;
          $('edgeDir').onchange=()=>{$('dir').value=$('edgeDir').value;$('dir').dispatchEvent(new Event('change'));};
          return d;
        });
        report=await pending;
      }
      draw();$('edgeReady').hidden=false;$('edgeStatus').hidden=true;
    }catch{
      $('edgeReady').hidden=true;$('edgeStatus').hidden=false;
      $('edgeStatus').textContent='The optional November partner comparison is unavailable. The CTM results are unchanged.';
      pending=null;report=null;
    }
  }
  return {show};
})();
