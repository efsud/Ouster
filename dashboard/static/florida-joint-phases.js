/* Offline signal evidence for the November timed replay. No controller edits. */
'use strict';
const JointPhases=(()=>{
  const sum=a=>a.reduce((s,n)=>s+n,0);
  const valid=n=>Number.isInteger(n)&&n>=0;
  const number=n=>n.toLocaleString('en-US');
  const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const directions={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const turns=['through','left','right'];
  const states=['greenStockS','yellowStockS','redStockS','unknownStockS','served'];
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const stamp=n=>clock.format(n*1000);
  const status={unsupported:'No overlap',constant:'Single color',different:'Disagree',short:'Too few sequences',same:'Passed'};
  const check=ok=>{if(!ok)throw Error('Inconsistent November signal comparison');};
  const phase=x=>Number.isInteger(x)&&x>=1&&x<=8;
  function verifyScores(q,max){
    check(['known','different','falseGreen','missedGreen'].every(k=>valid(q[k])));
    check(q.known<=max&&q.different<=q.known&&q.falseGreen+q.missedGreen<=q.different);
  }
  function verifyHalf(q){
    verifyScores(q,1800);
    for(const colors of [q.target,q.source]){
      check(['G','Y','R'].every(c=>valid(colors[c])));
      check(colors.G+colors.Y+colors.R===q.known);
    }
    check(q.source.G-q.target.G===q.falseGreen-q.missedGreen);
    check(q.known===q.agree+q.different&&valid(q.cycles)&&q.cycles<=q.starts&&q.starts<=q.changes&&q.changes<=q.known);
    check(q.status===(!q.known?'unsupported':q.different?'different':
      Math.max(q.target.G,q.target.Y,q.target.R)===q.known?'constant':
      q.cycles<2||!q.target.G||!q.target.Y||!q.target.R?'short':'same'));
  }
  function adapt(packet,movements,trial){
    const ref=movements.periods.nov;
    check(packet.version===1&&ref.start===packet.start&&packet.sites.length===7);
    for(const k of ['nov','novClock'])check(packet.source[k]===movements.source[k]);
    for(const [i,s] of packet.sites.entries()){
      const site=movements.sites[i],bins=ref.bins[i];
      check(s.name===site.name&&s.phases.length===8&&s.pairs.length===56);
      for(const [k,p] of s.phases.entries()){
        const a=bins.map(r=>r.phases[k]);
        check(p.phase===k+1&&p.missing===sum(a.map(x=>x.missing)));
        check(p.recovered===sum(a.map(x=>x.addedG+x.addedY+x.addedR)));
        check(p.originalMissing===p.missing+p.recovered);
        const sources=s.pairs.filter(x=>x.consistent&&x.target===p.phase).map(x=>x.source);
        check(JSON.stringify(p.valid)===JSON.stringify(sources));
        check(!p.withPeer&&!p.withGreen&&!p.conflict&&!sources.length);
      }
      check(new Set(s.pairs.map(p=>p.target*10+p.source)).size===56);
      for(const p of s.pairs){
        check(phase(p.target)&&phase(p.source)&&p.source!==p.target);
        verifyHalf(p.early);verifyHalf(p.later);
        check(p.selected===(p.early.status==='same')&&!p.selected&&!p.confirmed&&!p.consistent);
        for(const [k,missing] of [['initial','originalMissing'],['replay','missing']]){
          const r=p[k],t=s.phases[p.target-1],src=s.phases[p.source-1];
          verifyScores(r,3600);
          check([r.bothUnknown,r.onlyTargetUnknown,r.sourceGreen].every(valid));
          check(r.bothUnknown+r.onlyTargetUnknown===t[missing]&&r.sourceGreen<=r.onlyTargetUnknown);
          check(r.known+src[missing]+r.onlyTargetUnknown===3600);
          const reverse=s.pairs.find(x=>x.target===p.source&&x.source===p.target)[k];
          check(r.bothUnknown===reverse.bothUnknown&&r.falseGreen===reverse.missedGreen);
          check(r.known===reverse.known&&r.different===reverse.different);
        }
        for(const k of ['known','different','falseGreen','missedGreen'])
          check(p.initial[k]===p.early[k]+p.later[k]&&p.replay[k]>=p.initial[k]);
        check(p.replay.different-p.initial.different===p.addedDisagreements);
        check(p.diagnostic.length===3);
        p.diagnostic.forEach((x,j)=>{
          verifyScores(x,1770);
          check(x.lag===(j-1)*15&&x.known===p.diagnostic[1].known&&x.known<=p.later.known);
        });
        for(const k of ['different','falseGreen','missedGreen'])check(p.diagnostic[1][k]<=p.later[k]);
      }
      const visible=Object.values(site.arms).filter(a=>a.active).length;
      check(s.moves.length===visible*3&&new Set(s.moves.map(x=>x.arm+x.move)).size===s.moves.length);
      for(const m of s.moves){
        const a=site.arms[m.arm];check(a?.active&&[0,1,2].includes(m.move));
        check(a.phases[m.move]===m.phase&&m.positive===(a.nov[m.move]>0)&&m.windows.length===12);
        for(const [j,w] of m.windows.entries()){
          check(states.every(k=>Number.isFinite(w[k])&&w[k]>=0));
          check(w.served<=w.greenStockS+1e-7&&(m.positive||!w.served));
          if(trial){
            const source=trial.before.bins[i+m.arm][j].moves[m.move];
            check(states.every(k=>source[k]===w[k]));
          }
        }
      }
    }
    return packet;
  }
  function table(head,body){
    return '<div class="scroll"><table><thead><tr>'+head.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+
      body.map(r=>'<tr><th scope="row">'+r[0]+'</th>'+r.slice(1).map((v,j)=>'<td data-label="'+head[j+1]+'">'+v+'</td>').join('')+'</tr>').join('')+
      '</tbody></table></div>';
  }
  function render(data,i,t,s,bin){
    const site=data.sites[i],item=site.pairs.find(p=>p.target===t&&p.source===s);
    check(!!item&&Number.isInteger(bin)&&bin>=0&&bin<=12);
    const a=item.initial,b=item.replay,f=site.phases[t-1];
    const support=a.known?number(a.different)+' disagreements in '+number(a.known)+' jointly reported seconds. '+
      'Copying P'+s+' would have shown green for '+number(a.falseGreen)+' seconds when P'+t+' was red or yellow and missed '+
      number(a.missedGreen)+' green seconds.':'No original seconds had both channels available.';
    const missing=f.missing?'P'+s+' is known for '+number(b.onlyTargetUnknown)+' of the '+number(f.missing)+
      ' seconds still missing on P'+t+'. Both channels are missing for '+number(b.bothUnknown)+' seconds.':'P'+t+' has no remaining gaps.';
    const colors=[['Original missing',f.originalMissing],['Directly recovered',f.recovered],['Still unknown',f.missing],['Filled from another ID',0]];
    const counts='<div class="signalCounts">'+colors.map(([name,v])=>'<div>'+name+'<strong>'+number(v)+' s</strong></div>').join('')+'</div>';
    const evidence=table(['Original reports','Known together · s','Different · s','False green · s','Missed green · s','Sequences','Evidence'],
      [item.early,item.later].map((v,j)=>[j?'Last 30 min':'First 30 min',number(v.known),...['different','falseGreen','missedGreen','cycles'].map(k=>v.known?number(v[k]):'—'),status[v.status]]));
    const diag=table(['Source time','Common · s','Different · s','False green · s','Missed green · s'],
      item.diagnostic.map((v,j)=>[['15 s earlier','Same second','15 s later'][j],number(v.known),
        ...['different','falseGreen','missedGreen'].map(k=>v.known?number(v[k]):'—')]));
    const move=site.moves.filter(m=>m.phase===t&&m.positive);
    const start=data.start+(bin?300*(bin-1):0);
    const band=stamp(start)+'–'+stamp(start+(bin?300:3600));
    const exposures=move.length?table(['Movement','Green · veh·s','Yellow · veh·s','Red · veh·s','Unknown · veh·s','Served · veh'],
      move.map(m=>[directions[m.arm]+' '+turns[m.move],...states.map(k=>sum((bin?[m.windows[bin-1]]:m.windows).map(v=>v[k])).toFixed(2))])):
      '<p>No movement with a positive November share uses P'+t+' at this site. The controller function of this channel remains unverified.</p>';
    return '<h3>'+safe(site.name)+' · Can P'+s+' stand in for P'+t+'?</h3>'+
      '<p><b>No substitution.</b> '+support+' '+missing+'</p>'+counts+
      '<p>Full hour · Nov 24 · '+stamp(data.start)+'–'+stamp(data.start+3600)+' America/New_York. No other phase met the first-half test at this site. Only directly supported reports were used in the existing timed replay.</p>'+
      evidence+'<p>The first half required identical colors and at least two complete red → green → yellow → red sequences with both channels known. The second half checks the same relationship separately. A missing second breaks a sequence.</p>'+
      '<details><summary>Check for coincidental agreement</summary><p>In the last 30 minutes, predict P'+t+' using only P'+s+
      '. Each comparison uses the same seconds where P'+t+' and all three P'+s+' readings were available. A shift is a diagnostic and never changes signal timing.</p>'+diag+'</details>'+
      '<h3>Which movements depend on P'+t+'?</h3><p>Timed CTM · '+band+' America/New_York. Each color column counts vehicle-seconds present in the stop cell. The last column counts modeled vehicles served. Unknown phases receive no service.</p>'+
      exposures+'<p class="muted">The movement table follows the selected map interval. Phase assignments and turn shares are model inputs. Stop-cell occupancy cannot verify the signal color or a permitted turn.</p>';
  }
  function csv(packet){
    const fields=['known','different','falseGreen','missedGreen'];
    const head=['intersection','date_ny','target','source','early_screen','both_halves','consistent_after_recovery',
      ...['early','later'].flatMap(prefix=>[...fields,'cycles','status'].map(k=>prefix+'_'+k)),
      ...['initial','replay'].flatMap(prefix=>[...fields,'bothUnknown','onlyTargetUnknown','sourceGreen'].map(k=>prefix+'_'+k)),
      ...['earlier15','aligned','later15'].flatMap(prefix=>fields.map(k=>'second_half_'+prefix+'_'+k))];
    const rows=packet.sites.flatMap(s=>s.pairs.map(p=>[s.name,'2026-11-24',p.target,p.source,+p.selected,+p.confirmed,+p.consistent,
      ...[p.early,p.later].flatMap(v=>[...fields,'cycles','status'].map(k=>v[k])),
      ...[p.initial,p.replay].flatMap(v=>[...fields,'bothUnknown','onlyTargetUnknown','sourceGreen'].map(k=>v[k])),
      ...p.diagnostic.flatMap(v=>fields.map(k=>v[k]))]));
    return [head,...rows].map(r=>r.map(v=>typeof v==='string'?'"'+v.replaceAll('"','""')+'"':v).join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv};
})();
if(typeof module!=='undefined')module.exports=JointPhases;
