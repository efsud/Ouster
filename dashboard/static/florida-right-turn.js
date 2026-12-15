/* The speed study is a separate November diagnostic on the retained clock. */
'use strict';
const RightTurn=(()=>{
  const base=typeof module!=='undefined'?require('./florida-shared-turn.js'):SharedTurn;
  const check=q=>{if(!q)throw Error('The right-turn comparison cannot be verified.');};
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const total=(xs,k)=>sum(xs.map(x=>x[k]));
  const name={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const arms=Object.keys(name);
  const fmt=(n,k=2)=>Number.isFinite(n)?n.toFixed(k):'—';
  const show=(a,b,k=2)=>fmt(a,k)+' → '+fmt(b,k);
  const select=(rows,bin)=>bin?[rows[bin-1]]:rows;
  const csv=rows=>rows.map(r=>r.map(v=>typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v??'').join(',')).join('\r\n')+'\r\n';
  const table=(head,rows)=>'<div class="scroll"><table><thead><tr>'+head.map(t=>'<th scope="col">'+t+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr class="'+(r.active?'current':'')+'"><th scope="row">'+r.cells[0]+
    '</th>'+r.cells.slice(1).map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function adapt(packet,archive){
    check(packet.study==='right'&&packet.phaseDelta===0&&packet.evidence.length===7&&packet.qualifies===false);
    const p=base.paired(packet,archive);
    check(p.scores.early.pass&&!p.scores.later.pass&&!p.scores.full.pass);
    check(p.scores.later.west.change>0&&p.scores.full.delay.change>0&&
      p.scores.full.east.change<0&&p.scores.full.west.change<0);
    let limited=0,classified=0;
    for(const [i,site] of p.evidence.entries()){
      check(site.name===p.sites[i]&&/^[A-Za-z ]+$/.test(site.name));
      for(const arm of arms){
        const r=site.turns[arm],a=r.early,b=r.later,key=i+arm;
        check(r.phase===({W:6,E:2,N:8,S:4})[arm]);
        check(a.bins.length===12&&b.bins.length===12&&sum(a.bins)===a.n&&sum(b.bins)===b.n);
        check(sum(a.bins.slice(6))===0&&sum(b.bins.slice(0,6))===0&&b.cap===null);
        check(a.enough===(a.n>=5&&a.bins.filter(n=>n>0).length>=2));
        check(a.cap===(a.enough?Math.min(r.speed,a.sdk):null));
        check(a.n+b.n+sum(Object.values(a.excluded))+sum(Object.values(b.excluded))===r.classified);
        classified+=r.classified;
        if(a.enough){check(a.cap>2.5&&a.cap<=r.speed);limited++;}
        const gaps=site.channels[r.phase];
        check(gaps.length===12&&gaps.every(n=>Number.isInteger(n)&&n>=0&&n<=300));
        for(const run of [p.before,p.after]){
          if(key==='2S'){check(!run.bins[key]&&!r.classified);continue;}
          for(const [j,v] of run.bins[key].entries()){
            check(v.known===300-gaps[j]&&v.withheldOffer>=0);
            if(run===p.before||!a.enough)check(v.withheldOffer===0&&v.activeSeconds===0);
            for(const [m,x] of v.moves.entries()){
              const book=run.ledger[key][j][m],last=j?run.ledger[key][j-1][m].end:0;
              check(book.start===last&&book.end>=-1e-7&&Math.abs(last+x.entered-x.trips-book.end)<1e-7);
            }
          }
        }
      }
    }
    check(limited===6&&classified===1658);
    return p;
  }
  function headline(p){
    const s=p.scores.full;
    return '<b>Nov 24 · 13:16:39–14:16:39 America/New_York · Right-turn trial rejected.</b> The full-hour count errors fell slightly in both directions. '+
      'Delay error rose from '+fmt(s.delay.before,5)+' to '+fmt(s.delay.after,5)+
      ' s/vehicle. Westbound count error also rose in the last half hour. The timed CTM stays in use.';
  }
  function entry(p,i,arm,bin){
    const site=p.evidence[i],r=site.turns[arm],a=r.early,b=r.later;
    const unknown=sum(select(site.channels[r.phase],bin)),key=i+arm;
    const pair=[p.before,p.after].map(run=>{
      const rows=run.bins[key];
      if(!rows)return null;
      const x=select(rows,bin),trips=total(x,'trips');
      return {served:sum(x.map(v=>v.moves[2].served)),active:total(x,'activeSeconds'),
        delay:trips>=1?total(x,'delaySeconds')/trips:null,
        queue:total(x,'queueMean')/x.length,stock:x.at(-1).backlog};
    });
    return {r,a,b,unknown,pair,status:!pair[0]?'Omitted':!r.classified?'Zero share':a.cap===null?'Insufficient sample':'Speed limited'};
  }
  function focus(p,bin,site,dir){
    const speed=[],traffic=[];
    const selected=dir==='eastbound'?'W':'E';
    for(const arm of arms){
      const {r,a,b,unknown,pair:[x,y],status}=entry(p,site,arm,bin);
      const active=selected===arm;
      speed.push({active,cells:[name[arm],a.n+' / '+b.n,fmt(a.sdk),fmt(b.sdk),a.cap===null?status:fmt(a.cap),
        x?'P'+r.phase+' · '+unknown+' s':'—',x?y.active+' s':'—']});
      traffic.push({active,cells:[name[arm],...(x?[show(x.served,y.served,3),show(x.delay,y.delay,3),
        show(x.queue,y.queue),show(x.stock,y.stock)]:['Omitted','—','—','—'])]});
    }
    const corridor=[p.before,p.after].map(run=>{
      const sides=Object.entries(run.bins).filter(([k])=>'NS'.includes(k[1])).map(([,v])=>select(v,bin));
      const all=sides.flat(),n=total(all,'trips');
      return [n>=1?total(all,'delaySeconds')/n:null,total(all,'queueMean')/all.length,sum(sides.map(x=>x.at(-1).backlog))];
    });
    return '<h2 id="rightTitle">'+p.sites[site]+' · Right turns on green</h2>'+
      '<p>We measured inbound speed in the last cell. Six approaches had enough early observations. Only their right turns use a lower sending speed. No turn on red was added.</p>'+
      table(['Approach','Tracks · first / last 30 min','Early P85 · m/s','Later P85 · m/s','Trial limit · m/s','Unknown phase','Limit active'],speed)+
      '<p>Only the first 30 minutes set the limit. P85 is the 85th percentile of moving speeds during stable green. '+
      'The samples cover each half hour. Signal and limit seconds follow the '+(bin?'selected five minutes':'full hour')+
      '. Repeated reports resolved no additional seconds after receipt. The phase-only result equals the timed CTM.</p>'+
      '<h3 class="sharedSubhead">Modeled traffic · timed CTM → right-turn trial</h3>'+
      table(['Approach','Right turns served','All turns · delay s/veh','Mean queue m','Waiting outside · veh'],traffic)+
      '<p><b>All 13 modeled side approaches</b> · Delay '+show(corridor[0][0],corridor[1][0])+' s/vehicle · Mean queue '+
      show(corridor[0][1],corridor[1][1])+' m · Waiting outside '+show(corridor[0][2],corridor[1][2],1)+' vehicles.</p>'+
      '<p>Delay uses completed approach traversals. Queues cover the congested portion of the final 60 m through path. Unadmitted traffic waits outside the model and is excluded from that delay.</p>'+
      '<button id="rightEvidence">Download speed and signal checks · CSV</button> <button id="rightMoves">Download all movements · CSV</button>';
  }
  function exportEvidence(p){
    const fields=['site','inbound','bin','phase_id','unknown_seconds','additional_signal_seconds','status','early_half_tracks',
      'later_half_tracks','early_half_p85_mps','later_half_p85_mps','trial_cap_mps','active_seconds',
      ...['timed','trial'].flatMap(k=>['right_served_veh','all_delay_s_per_veh','queue_m','outside_veh'].map(f=>k+'_'+f))];
    const rows=[fields];
    p.sites.forEach((site,i)=>arms.forEach(arm=>{
      for(let n=1;n<=12;n++){
        const {r,a,b,unknown,pair,status}=entry(p,i,arm,n);
        rows.push([site,name[arm],n,pair[0]?r.phase:null,pair[0]?unknown:null,pair[0]?p.phaseDelta:null,status,a.n,b.n,a.sdk,b.sdk,a.cap,pair[1]?.active,
          ...pair.flatMap(v=>[v?.served,v?.delay,v?.queue,v?.stock])]);
      }
    }));
    return csv(rows);
  }
  return {adapt,entry,focus,headline,exportEvidence};
})();
if(typeof module!=='undefined')module.exports=RightTurn;
