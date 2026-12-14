'use strict';
const FloridaPassage=(()=>{
  const keys=['G','R','edge','yellow','unknown','delivery','incomplete'];
  const kinds=['pass','release','continued'];
  const total=arr=>arr.reduce((a,b)=>a+b,0);
  const valid=arr=>arr?.length===keys.length&&arr.every(x=>Number.isSafeInteger(x)&&x>=0);
  const rate=(n,t)=>t?(60*n/t).toFixed(1):'—';
  async function verify(a,p){
    if(a?.version!==1||a.cut!==620||a.start!==p.start||a.rows?.length!==14||
      JSON.stringify(a.keys)!==JSON.stringify(keys))return false;
    const clocks=p.evidence.map(s=>[s.prior,s.trial]);
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(clocks)));
    if(a.clockHash!==Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''))return false;
    const seen=new Set();
    for(const r of a.rows){
      const source=p.rows.filter(v=>v.i===r.i&&v.direction===r.direction).sort((a,b)=>a.bin-b.bin);
      if(source.length!==12||source.some(v=>v.phase!==r.phase||v.assumed!==r.assumed)||r.detail.length!==12)return false;
      seen.add([r.i,r.direction].join('-'));
      for(const [j,w] of [r.early,r.later,...r.detail].entries()){
        const duration=j<2?[620,2980][j]:300;
        if(!valid(w.seconds)||total(w.seconds)!==duration)return false;
        if(j>=2&&w.seconds[6]!== (source[j-2].observed.coveredSeconds===300?0:300))return false;
        for(const k of kinds){
          if(w[k].length!==2||!w[k].every(valid))return false;
          for(const axis of [0,1])for(let t=0;t<keys.length;t++){
            if(!w.seconds[t]&&w[k][axis][t])return false;
            if(k==='continued'&&w[k][axis][t]>w.pass[axis][t])return false;
          }
        }
      }
      for(let j=0;j<keys.length;j++){
        if(r.early.seconds[j]+r.later.seconds[j]!==total(r.detail.map(b=>b.seconds[j])))return false;
        for(const k of kinds)for(const a of [0,1]){
          const value=w=>w[k][a][j];
          if(value(r.early)+value(r.later)!==total(r.detail.map(value)))return false;
        }
      }
    }
    return seen.size===14;
  }

  const categories=['GR','RG','GG','RR','GX','RX'];
  async function compatible(z,src){
    if(z?.version!==1||z.rows?.length!==14)return false;
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(src)));
    if(z.source!==Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join(''))return false;
    const nat=x=>Number.isSafeInteger(x)&&x>=0;
    for(const prior of src.rows){
      const r=z.rows.find(v=>v.phase===prior.phase&&v.i===prior.i);
      if(!r||r.bins.length!==12)return false;
      const original=[prior.early,prior.later,...prior.detail];
      for(const [j,w] of [r.early,r.later,...r.bins].entries()){
        const s=original[j];
        for(const [index,c] of ['G','R'].entries()){
          const groups=categories.filter(k=>k[0]===c).map(k=>w[k]);
          if(groups.some(v=>!nat(v.seconds)||!nat(v.runs)||v.runs>v.seconds||!!v.runs!==!!v.seconds))return false;
          if(total(groups.map(v=>v.seconds))!==s.seconds[index])return false;
          for(const kind of kinds)for(const a of [0,1]){
            const ok=v=>{
              const [n,b,m]=v[kind][a];
              return [n,b,m].every(nat)&&b<=v.runs&&b<=n&&!!n===!!b&&
                (!n?m===0:m<n)&&(b<=1?m===0:m>=b-1);
            };
            if(!groups.every(ok)||total(groups.map(v=>v[kind][a][0]))!==s[kind][a][index])return false;
          }
        }
      }
    }
    return true;
  }

  function distinction(row,prior,bin,axis,kind,stamp,start,grid,tr){
    const $=id=>document.getElementById(id);
    $('contrastBin').disabled=!bin;
    if(bin)$('contrastBin').textContent=stamp(start+(bin-1)*300)+' · 5 min';
    else{
      $('contrastBin').textContent='Select five minutes on map';
      if($('contrastWindow').value==='bin')$('contrastWindow').value='early';
    }
    const window=$('contrastWindow').value;
    const part=window==='bin'?row.bins[bin-1]:row[window];
    const ref=window==='bin'?prior.detail[bin-1]:prior[window];
    const a=prior.phase,b=8-a,has=total(ref.pass[axis])>0;
    const all=ref.pass[axis][0],unique=part.GR.pass[axis][0],both=part.GG.pass[axis][0],unsure=part.GX.pass[axis][0];
    $('contrastSite').textContent=$('passagePlace').textContent;
    $('contrastFinding').textContent=!has?'There are no through crossings in this sample to check the phase.':
      !all?'No qualifying passages fell inside stable green on Phase '+a+'.':
      unique+' of '+all+' passages on Phase '+a+' green occurred while Phase '+b+' was red. '+
      (part.RG.seconds?'The reverse pattern lasted '+part.RG.seconds+' seconds.':'The reverse pattern had no usable seconds.');
    $('contrastScale').hidden=!all;
    [...$('contrastScale').children].forEach((bar,j)=>{bar.style.width=(all?100*[unique,both,unsure][j]/all:0)+'%';});
    $('contrastKey').textContent=all?'Green passages · '+unique+' only on Phase '+a+' · '+both+' on both · '+unsure+' without a stable Phase '+b+' color':'';
    const labels=['P'+a+' / P'+b,'Seconds','Events','Per minute','Runs with events','After removing busiest run'];
    const name={G:'Green',R:'Red',X:'Unavailable'};
    $('contrastTable').innerHTML=grid(labels,categories.map(key=>{
      const r=part[key],[n,active,remaining]=r[kind][axis],ok=has&&r.seconds>0;
      return tr([name[key[0]]+' / '+name[key[1]],r.seconds,ok?n:'—',ok?rate(n,r.seconds):'—',
        ok?active+' / '+r.runs:'—',ok?remaining:'—'],key==='GR'||key==='RG');
    }));
    for(const elem of $('contrastTable').querySelectorAll('tbody tr')){
      [...elem.cells].forEach((cell,j)=>{cell.dataset.label=labels[j];});
    }
  }

  let cache,contrast,generation=0,link=true;
  async function show(period,i,direction,bin,phase,stamp,grid,tr){
    const $=id=>document.getElementById(id);
    const ticket=++generation;
    $('passage').hidden=true;$('phaseContrast').hidden=true;
    if(!period||phase!==(direction==='eastbound'?6:2))return;
    try{
      cache??=fetch('/florida-simulation-phase-passage.local.json',{cache:'no-store'}).then(async res=>{
        if(!res.ok)throw Error('No optional passage check');
        const data=await res.json();
        if(!await verify(data,period))throw Error('Different November clock');
        return data;
      });
      const src=await cache;
      if(ticket!==generation)return;
      const r=src.rows.find(row=>row.i===i&&row.direction===direction);
      const name=period.rows.find(v=>v.i===i).site;
      const arm=direction==='eastbound'?'eastbound':'westbound';
      $('passagePlace').textContent=name+' · '+arm+' · Phase '+phase+(r.assumed?' (assumed)':'');
      const first=r.early;
      let extra;
      function draw(){
        const axis=+$('passageAxis').value,kind=$('passageKind').value;
        if(extra)distinction(extra,r,bin,axis,kind,stamp,period.start,grid,tr);
        const a=first.pass[axis],label=axis?'original receipt times':'adjusted times';
        $('passageFinding').textContent=total(a)===0?
          'The original track filter captured no qualifying through passages in the opening 620 seconds. This direction cannot check the early phase reports. Traffic may still have passed.':
          'Using '+label+' in the first 620 seconds, '+a[0]+' crossings fell inside stable green and '+a[1]+
          ' inside stable red. Another '+a[4]+' had no supported signal color. '+(total(a)-a[0]-a[1]-a[4])+
          ' others fell outside the comparison.';
        const rows=[['Opening 620 s',r.early],['Later 2,980 s',r.later]];
        if(bin)rows.push([stamp(period.start+(bin-1)*300)+' · 5 min',r.detail[bin-1]]);
        const headings=['Window','Green seconds','Red seconds','On green','On red','Per green min','Per red min'];
        $('passageTable').innerHTML=grid(headings,rows.map(([name,v],j)=>{
          const [g,t]=v.seconds,[a,b]=v[kind][axis];
          const usable=total(v.pass[axis])>0;
          return tr([name,g,t,usable&&g?a:'—',usable&&t?b:'—',usable?rate(a,g):'—',usable?rate(b,t):'—'],j===2);
        }));
        for(const row of $('passageTable').querySelectorAll('tbody tr')){
          [...row.cells].forEach((c,j)=>{c.dataset.label=headings[j];});
        }
        const z=bin?r.detail[bin-1]:first;
        const [,,edge,y,u,d,m]=z.seconds;
        $('passageMask').textContent=(bin?'Selected five minutes':'Opening 620 seconds')+' · Removed '+m+
          ' s in incomplete intervals, '+d+' s around delivery gaps, '+u+' s without a phase report, '+y+
          ' s of yellow and '+edge+' s near boundaries.';
      }
      $('passageKind').onchange=draw;$('passageAxis').onchange=draw;
      draw();
      $('passage').hidden=false;
      const focus=link&&location.hash==='#phaseContrast';
      if((link&&location.hash==='#passage')||focus){
        $('passage').open=true;$('passage').scrollIntoView();
      }
      link=false;
      try{
        contrast??=fetch('/florida-simulation-phase-contrast.local.json',{cache:'no-store'}).then(async response=>{
          if(!response.ok)throw Error('Missing contrast data');
          const z=await response.json();
          if(!await compatible(z,src))throw Error('Different passage comparison');
          return z.rows;
        });
        const rows=await contrast;
        if(ticket!==generation)return;
        extra=rows.find(v=>v.i===i&&v.phase===phase);
        $('contrastWindow').onchange=draw;draw();
        $('phaseContrast').hidden=false;
        if(focus){$('phaseContrast').open=true;$('phaseContrast').scrollIntoView();}
      }catch{if(ticket===generation)$('phaseContrast').hidden=true;}
    }catch{if(ticket===generation)$('passage').hidden=true;}
  }
  return {verify,rate,show,compatible};
})();
if(typeof module!=='undefined')module.exports=FloridaPassage;
