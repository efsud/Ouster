/* Local timing evidence. Both event definitions are applied to observed
 * points before consulting colors. This module never selects a phase. */
'use strict';
const MovementTiming=(()=>{
  const turns=['Through','Left','Right'],keys=['straight','left','right'];
  const approaches={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const destinations={W:'ENS',E:'WSN',N:'SEW',S:'NWE'};
  const events=['departure','entry'],colors=['G','Y','R','?'];
  const excluded=['fragmented','provenance','session','classification','skipped','nonfinite','interval','ratio','speed','geometry'];
  const absent=['noEntryPair','clockDisagreement','noStop'];
  const unknown=['boundary','unbracketed','ambiguousPoll','pollGap','pollSession','uninitialized',
    'unreported','timestamp','backward','transition','gridGap','gridConflict'];
  const names=['G','Y','R',...unknown];
  const combinations=colors.flatMap(a=>colors.map(b=>a+b));
  const total=nums=>nums.reduce((a,b)=>a+b,0);
  const count=d=>total(Object.values(d));
  const check=ok=>{if(!ok)throw Error('Observation ledger is inconsistent');};
  const natural=n=>Number.isSafeInteger(n)&&n>=0;
  const ledger=(d,allowed)=>check(Object.entries(d).every(([k,n])=>allowed.includes(k)&&natural(n)));
  function stats(event){
    const o=event.outcome,n=count(o),g=o.G||0,y=o.Y||0,r=o.R||0;
    const bins=c=>event.byBin.filter(b=>b[c]>0).length;
    return {n,g,y,r,u:n-g-y-r,greenBins:bins('G'),redBins:bins('R')};
  }
  function joint(data){
    const n=total(Object.entries(data).map(([k,x])=>k.includes('?')?0:x));
    const same=total(['GG','YY','RR'].map(k=>data[k]||0));
    return {n,same,bothGreen:data.GG||0,differ:n-same,unresolved:count(data)-n};
  }
  function verifyEvent(e,r,kind){
    ledger(e.outcome,names);ledger(e.adjusted,names);ledger(e.absent,kind==='entry'?['noEntryPair']:absent);
    check(Object.entries(e.adjusted).every(([k,n])=>n<=e.outcome[k]));
    const {n,g,y,r:red,u}=stats(e);
    check(count(e.absent)+n===r.kept&&e.byBin.length===12&&natural(e.atEnd??0));
    const totals=[g,y,red,u];
    for(const b of e.byBin)ledger(b,colors);
    for(const [j,c] of colors.entries()){
      check(total(e.byBin.map(b=>b[c]||0))+(j===3?(e.atEnd??0):0)===totals[j]);
    }
    check(Object.keys(e.joint).length===7);
    for(let p=1;p<=8;p++){
      if(p===r.phase)continue;
      const pair=e.joint[p];
      ledger(pair,combinations);
      for(const [j,c] of colors.entries())check(total(colors.map(b=>pair[c+b]||0))===totals[j]);
    }
  }
  function verify(d,service){
    check(d.version===1&&d.start===service.start&&d.sites.length===7);
    let n=0,kept=0;
    for(const [i,s] of d.sites.entries()){
      const ref=service.sites[i];
      check(s.name===ref.name&&/^[a-zA-Z ]+$/.test(s.name)&&Object.keys(s.movements).length===12);
      for(const a of ref.arms){
        const p={W:6,E:2,N:8,S:4}[a.code],l={W:1,E:5,N:3,S:7}[a.code];
        const hasLeft=ref.clocks.recorded[l-1].green>0;
        for(const [j,to] of [...destinations[a.code]].entries()){
          const r=s.movements[a.code+to],phase=j===1&&hasLeft?l:p;
          check(r.arm===a.code&&r.turn===keys[j]&&r.phase===phase&&r.leftFallback===(j===1&&!hasLeft));
          check(!a.modeled||phase===a.phases[j]);
          check(r.classified===a.counts[j]&&natural(r.kept));
          ledger(r.exclusions,excluded);
          check(count(r.exclusions)+r.kept===r.classified);
          for(const e of events)verifyEvent(r.events[e],r,e);
          check((r.events.entry.absent.noEntryPair||0)===(r.events.departure.absent.noEntryPair||0));
          n+=r.classified;kept+=r.kept;
        }
      }
    }
    check(n===28158&&kept===22776);
    return d;
  }
  function rows(site,arm,kind){
    return [...destinations[arm]].map((to,j)=>{
      const row=site.movements[arm+to],e=row.events[kind],v=stats(e);
      const status=!row.classified?'No classified tracks':!row.kept?'No continuous tracks':
        !v.n?'Event absent':v.n===v.u?'No stable color':'Stable color available';
      const assignment=!row.classified?'':row.leftFallback?'Shared left':j===2?'Shared right':j===1?'Left phase':'Through phase';
      return {...row,name:turns[j],event:e,assignment,status,...v};
    });
  }
  function network(packet,kind){
    const parts=[['SR-436 through','WE',0],['Cross-street through','NS',0],['All left turns','WENS',1],['All right turns','WENS',2]];
    return parts.map(([label,arms,j])=>{
      const rs=packet.sites.flatMap(s=>[...arms].map(a=>rows(s,a,kind)[j]));
      return [label,...['classified','kept','n','g','y','r','u'].map(k=>total(rs.map(v=>v[k])))];
    });
  }
  function csv(d,compare=false){
    const prefix=['date','zone','site','approach','turn','event','assigned_phase','assignment','status'];
    const data=[[...prefix,...(compare?
      ['other_phase','both_stable','same_color','both_green','different_color','unresolved',
        ...combinations.map(s=>s.replaceAll('?','U'))]:
      ['classified','kept','events','green','yellow','red','unresolved','green_bins','red_bins',
        ...excluded.map(k=>'excluded_'+k),...absent.map(k=>'absent_'+k),...unknown.map(k=>'unresolved_'+k)])]];
    for(const s of d.sites)for(const [a,name] of Object.entries(approaches))for(const k of events){
      for(const r of rows(s,a,k)){
        const first=['2026-11-24','America/New_York',s.name,name,r.name,k,
          r.classified?r.phase:'',r.assignment,r.status],e=r.event;
        if(compare){
          if(!r.classified)continue;
          for(const [p,q] of Object.entries(e.joint)){
            const v=joint(q);
            data.push([...first,p,v.n,v.same,v.bothGreen,v.differ,v.unresolved,...combinations.map(key=>q[key]||0)]);
          }
        }else{
          data.push([...first,r.classified,r.kept,r.n,r.g,r.y,r.r,r.u,r.greenBins,r.redBins,
            ...excluded.map(x=>r.exclusions[x]||0),...absent.map(x=>e.absent[x]||0),...unknown.map(x=>e.outcome[x]||0)]);
        }
      }
    }
    return data.map(a=>a.join(',')).join('\r\n')+'\r\n';
  }
  return {turns,events,approaches,verify,rows,stats,joint,network,csv};
})();
if(typeof module!=='undefined')module.exports=MovementTiming;
