/* Display only the existing timed November replay. A missing indication
 * remains missing, even when both upstream gates record passage. */
'use strict';
const PlazaRecovery=(()=>{
  const near=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7;
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=(p,t)=>t==null?'—':clock.format((p.start+t)*1000);
  const fmt=(x,d=2)=>Number.isFinite(x)?x.toFixed(d):'—';
  const range=a=>a[0]===a[1]?String(a[0]):a.join('–');
  function attach(p,data){
    const check=ok=>{if(!ok)throw Error('Incompatible November recovery data');};
    check(p.timing&&p.plazaWaits&&data.version===1&&data.start===p.start&&near(data.free,60/17.8816));
    check(new Date(p.start*1000).toISOString().startsWith('2026-11-24'));
    const samples=p.timing.samples,states=samples.map(r=>r.phase).join('');
    const spans=[...states.matchAll(/\?+/g)];
    check(data.gaps.length===spans.length);
    const sum=(a,b,key)=>samples.slice(a,b).reduce((s,r)=>s+r[key],0);
    for(const [i,g] of data.gaps.entries()){
      const span=spans[i],a=span.index,b=a+span[0].length;
      check(g.a===a&&g.b===b&&g.bin===Math.floor(a/300)+1);
      const row=p.plazaWaits.rows[g.bin-1];
      check(row.known===g.known&&row.scored===g.scored);
      check((states[a-1]??null)===g.before&&(states[b]??null)===g.after);
      const inner=key=>sum(Math.ceil(a/5),Math.floor(b/5),key);
      const outer=key=>sum(Math.floor(a/5),Math.ceil(b/5),key);
      check(g.measuredDuring[0]>=inner('completed')&&g.measuredDuring[1]<=outer('completed')&&
        g.measuredDuring[0]<=g.measuredDuring[1]);
      check(g.observedEntries[0]===inner('observed')&&g.observedEntries[1]===outer('observed'));
      check(inner('entry')<=g.entries+1e-7&&g.entries<=outer('entry')+1e-7&&inner('trips')<1e-7);
      if(g.firstPhase2!==null)check(g.firstPhase2>=b&&states[g.firstPhase2]==='G');
      const releases=[g.firstPhase2,g.firstPhase5].filter(x=>x!==null);
      check(g.firstService===(releases.length?Math.min(...releases):null));
      check(g.firstService===null||g.firstService>=b);
      check(g.ctmCompletions===0);
      if(g.cohort){
        const c=g.cohort,u=row.states.unknown;
        check(near(c.completed,u.modeled)&&near(g.unknownDelaySeconds,u.modelSeconds));
        check(near(c.delay,u.modelSeconds/u.modeled));
        check(c.currentMin<=c.currentMax&&c.currentMax<=g.entries&&c.currentMax<=c.completed);
        check(c.afterReturn[0]>=c.firstAvailableMean&&c.afterReturn[0]<=c.afterReturn[1]);
        check(c.untilReturn[0]>=0&&c.untilReturn[1]<=b-a+1e-7&&c.untilReturn[0]<=c.untilReturn[1]);
        check(c.afterReturn[0]+c.untilReturn[0]<=c.elapsed[1]+1e-7&&
          c.afterReturn[1]+c.untilReturn[1]>=c.elapsed[0]-1e-7);
        check(g.linkage[1].entries===u.observed);
        if(u.observed)check(near(g.linkage[1].meanDelay,u.observedSeconds/u.observed));
      }
    }
    const main=data.gaps.find(g=>g.bin===6);
    check(main?.scored&&main.before==='G'&&main.after==='R'&&main.cohort&&main.linkage.length===3);
    check(near(main.allTrips,p.p.byBin[5].timed.trips));
    check(main.linkage.every(x=>x.entries===x.both[0]&&x.entries===x.both[1]&&x.slow===0));
    check(main.through===main.linkage[1].entries&&main.firstPhase5!==null&&main.firstPhase5<main.firstPhase2);
    check(Math.abs(main.cohort.elapsed[1]-main.cohort.delay-data.free)<1e-5);
    check(main.cohort.afterReturn[1]-main.cohort.afterReturn[0]<.001&&
      main.cohort.untilReturn[1]-main.cohort.untilReturn[0]<.001);
    check(/^R+$/.test(states.slice(main.b,main.firstPhase2)));
    check(near(main.cohort.minimumShareAtOrAfterPhase2,1-main.cohort.prePhase2Trips/main.cohort.currentMin));
    check(near(data.unknownDelayScored,p.plazaWaits.rows.reduce((s,x)=>s+(x.scored?x.states.unknown.modelSeconds:0),0)));
    p.recovery=data;
  }
  function render(p,bin,opened){
    if(!p.recovery)return '';
    const data=p.recovery,main=data.gaps.find(g=>g.bin===6),c=main.cohort;
    const after=main.firstPhase2-main.b,missing=main.b-main.a;
    const t=x=>time(p,x),n=main.linkage.map(x=>x.entries);
    const line=g=>'<tr class="'+(bin===g.bin?'current':'')+'"><td><button data-gap-bin="'+g.bin+
      '">'+t(g.a)+'</button></td><td>'+(g.b-g.a)+'</td><td>'+range(g.measuredDuring)+
      '</td><td>'+g.ctmCompletions+'</td><td>'+t(g.firstPhase2)+'</td><td>'+
      (g.scored?'Included':'Excluded')+'</td></tr>';
    return '<details id="plazaRecovery"'+(opened?' open':'')+'><summary>Why did a '+missing+
      ' s signal gap coincide with '+fmt(c.delay,1)+' s of modeled delay?</summary>'+
      '<div class="row"><h3>Plaza WB · Nov 24 · America/New_York</h3>'+
      '<button data-gap-csv>Export signal gaps · CSV</button></div>'+
      '<p>The timed CTM released no vehicles during this gap. When reporting resumed, phase 2 was red for another '+
      after+' seconds. The CTM assumes westbound through traffic follows phase 2.</p>'+
      '<div class="gapClock" style="grid-template-columns:'+missing+'fr '+after+'fr"><div><b>'+missing+
      ' s unknown</b><span>'+t(main.a)+'</span></div><div><b>'+after+' s reported red</b><span>'+
      t(main.b)+' → '+t(main.firstPhase2)+'</span></div></div>'+
      '<p><b>Observed.</b> '+n[1]+' continuous tracks crossed both gates during the gap, averaging '+
      fmt(data.free+main.linkage[1].meanDelay)+' seconds over 60 m. Moving the phase lookup one second earlier or later gives '+
      n[0]+' or '+n[2]+'. Both gates sit upstream of the signal, so these crossings cannot establish green.</p>'+
      '<p><b>Timed CTM.</b> The '+fmt(c.completed,3)+' vehicle equivalents that entered in the gap and finished in the interval averaged '+
      fmt(c.elapsed[0])+' seconds of travel. About '+fmt(c.untilReturn[0])+' elapsed before reports resumed and '+
      fmt(c.afterReturn[0])+' afterward. Subtracting '+fmt(data.free,3)+' seconds at free speed gives <b>'+
      fmt(c.delay)+' seconds of delay</b> for this group. Its contribution to the whole interval was '+
      fmt(main.unknownDelaySeconds/main.allTrips)+' s/vehicle.</p>'+
      '<p class="muted">A separately controlled turn started discharging at '+t(main.firstPhase5)+
      '. At least '+fmt(Math.floor(10000*c.minimumShareAtOrAfterPhase2)/100,2)+'% of this group finished at or after the first phase 2 discharge. '+
      'The replay keeps every missing indication unknown.</p>'+
      '<div class="scroll"><table><thead><tr><th>Gap start</th><th>Gap s</th><th>Observed completions</th>'+
      '<th>CTM completions</th><th>Next phase 2 discharge</th><th>Delay score</th></tr></thead><tbody>'+
      data.gaps.map(line).join('')+'</tbody></table></div>'+
      '<p class="muted">Select a start time to see the five-minute interval. Both completion columns count traffic reaching the 10 m gate during the gap after crossing 70 m. '+
      'The CSV lists the 70 m entries separately. The first two ranges share eight observed completions. '+
      'The hour starts and ends in a gap. A dash means the following release was outside the record.</p></details>';
  }
  function csv(p){
    const lines=[['start_utc','start_ny','zone','bin','delay_scored','gap_s','before','after','known_s',
      'observed_entries_min','observed_entries_max','observed_completions_min','observed_completions_max',
      'ctm_entries','ctm_completions','first_service_ny','first_phase2_ny','first_phase5_ny',
      'both_min','both_max','both_earlier_min','both_earlier_max','both_later_min','both_later_max',
      'same_gap_mass_min','same_gap_mass_max','traversal_min_s','traversal_max_s','until_return_min_s',
      'until_return_max_s','after_return_min_s','after_return_max_s','earliest_possible_mean_after_s',
      'share_at_or_after_phase2_min','unknown_entry_group_delay_s_per_veh']];
    for(const g of p.recovery.gaps){
      const stamp=t=>t==null?'':'2026-11-24 '+time(p,t),c=g.cohort;
      const both=i=>g.linkage?.[i].both??[null,null];
      lines.push([new Date((p.start+g.a)*1000).toISOString(),stamp(g.a),'America/New_York',g.bin,g.scored,
        g.b-g.a,g.before,g.after,g.known,...g.observedEntries,...g.measuredDuring,g.entries,g.ctmCompletions,
        stamp(g.firstService),stamp(g.firstPhase2),stamp(g.firstPhase5),...both(1),...both(0),...both(2),
        c?.currentMin,c?.currentMax,...(c?.elapsed??[null,null]),...(c?.untilReturn??[null,null]),
        ...(c?.afterReturn??[null,null]),c?.firstAvailableMean,c?.minimumShareAtOrAfterPhase2,c?.delay]);
    }
    return lines.map(line=>line.map(x=>x??'').join(',')).join('\r\n')+'\r\n';
  }
  return {attach,render,csv};
})();
if(typeof module!=='undefined')module.exports=PlazaRecovery;
