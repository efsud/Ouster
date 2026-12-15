/* Optional November sensitivity. The comparison can change what is shown
 * on the map, never the saved through phases or the retained simulation. */
'use strict';
const PlazaClock=(()=>{
  const common=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const {values,tolerance}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const {time,num,sign,fmt,table,row,metricNames}=common;
  const title=t=>t.mode==='continuous'?'Assumed green continuity':'Yellow only';
  function adapt(packet,archive,local){
    return common.adaptTrials(packet,archive,local,'signal assumption',(t,index,check,checkScores)=>{
      check(packet.conditional===true&&packet.csv.includes('"signal_assumption"')&&t.mode===['yellow','continuous'][index]);
      check(!t.scores.later.pass&&t.scores.full.pass===!!index&&t.scores.early.pass===!!index);
      check(t.omissions.length===10);
      for(const [j,o] of t.omissions.entries()){
        check(o.first===j+1&&o.last===j+3);
        checkScores(o.scores,t.rows.filter(r=>r.bin<o.first||r.bin>o.last));
      }
      const totals={2:0,6:0};
      for(const [i,r] of t.rows.entries()){
        check(r.through===(r.direction==='westbound'?2:6));
        check([r.baseGreen,r.replayKnown,r.addGreen,r.addYellow].every(x=>Number.isInteger(x)&&x>=0));
        check(r.baseGreen<=r.replayKnown&&r.replayKnown+r.addGreen+r.addYellow<=300);
        check(r.addYellow===(r.i===4&&r.bin===6?5:0));
        const green=r.through===2?{6:26}:{2:13,3:11,6:10,8:16,11:8};
        check(r.addGreen===(index&&r.i===4?(green[r.bin]??0):0));
        totals[r.through]+=r.addGreen;
        if(index===0){
          for(const k of ['count','delay','queueMean','queue95','trips','backlog']){
            const a=r.phase[k],b=r.timed[k];
            check(a===b||Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<tolerance);
          }
        }else{
          const control=packet.trials[0].rows[i];
          check(r.replayKnown===control.replayKnown&&r.baseGreen===control.baseGreen);
        }
      }
      check(totals[2]===26*index&&totals[6]===58*index);
      if(index)check(t.scores.later.west.change>tolerance&&t.scores.later.plaza.change>tolerance);
    });
  }
  function headline(p){
    const detail=p.mode==='continuous'?
      'Assuming green continued through gaps reduced Plaza WB delay error over the hour. In the last 30 minutes, WB entry error and Plaza WB delay error both rose.':
      'The control assumes yellow for five missing seconds on each through phase. It allows no extra discharge, so traffic is unchanged.';
    return '<b>Nov 24 · '+time(p.start)+'–'+time(p.start+3600)+' America/New_York · Baseline retained.</b> '+
      detail+' These are hypothetical signal states. The three figures below show full-hour mean absolute errors.';
  }
  function focus(p,bin,site,dir,metric){
    const green=p.mode==='continuous';
    const button=(i,b)=>{
      const k=i===4?'delay':'count',r=p.rows.find(v=>v.i===i&&v.direction==='westbound'&&v.bin===b);
      const x=values(r,k,'full');
      const active=site===i&&bin===b&&dir==='westbound'&&metric===k;
      return '<button data-ramp-site="'+i+'" data-ramp-bin="'+b+'" aria-pressed="'+active+'"><span>'+
        (i===4?'Plaza':'Cranes Roost')+' WB · '+time(r.start)+'</span><strong>'+num(x.x,3)+' → '+num(x.y,3)+
        '</strong><small>Recorded '+num(x.obs,i===4?3:0)+(i===4?' s/veh':' veh')+' · Error change '+
        sign(x.change,4)+'</small></button>';
    };
    const z=p.scores.full.plaza;
    return '<h2>'+(green?'Where the full-hour average hides a setback':'What happens if only yellow is assumed?')+'</h2>'+
      '<p>Plaza westbound delay error averaged <b>'+fmt(z)+' s/vehicle</b> across '+z.n+' paired intervals. '+
      (green?'The reduction came from the first interval below. The later interval got slightly worse.':
      'With no green added, neither interval improved.')+'</p>'+
      '<div class="dischargeChoices clockPair">'+button(4,6)+button(4,8)+'</div>'+
      '<p>'+(green?'At Cranes Roost, modeled westbound entries shifted across the 13:46:39 split. The three changes in absolute count error cancel over the hour, but the last two together raise error in the later half.':
      'Cranes Roost also shows no change in the same three intervals.')+'</p>'+
      '<div class="dischargeChoices">'+[6,7,8].map(b=>button(0,b)).join('')+'</div>'+
      '<p class="muted">Choose an interval to see the timed CTM → trial on the map. Error change is the difference in absolute error. Negative means closer to the recording.</p>';
  }
  function signal(current){
    const sum=k=>current.reduce((n,r)=>n+r[k],0),r=current[0];
    const added=sum('addGreen')+sum('addYellow'),unknown=current.length*300-sum('replayKnown');
    return '<br>Through phase '+r.through+' · '+sum('known')+' s for scoring · '+sum('replayKnown')+' s reported in the timed replay · '+
      unknown+' s unknown. '+(added?'Trial assumes <b>'+sum('addGreen')+' s green and '+sum('addYellow')+
      ' s yellow</b>, leaving '+(unknown-added)+' s unknown.':'This trial adds no signal seconds here.');
  }
  function stages(packet,p){
    const head=['WB entry MAE','EB entry MAE','Corridor delay MAE','Plaza WB delay MAE'];
    const trial=t=>t.scores.full;
    const full=(label,s,status,before=false)=>row([label,...metricNames.map(k=>num(s[k][before?'before':'after'],5)),status]);
    const lines=[full('Timed CTM',trial(p),'Retained',true),
      ...packet.trials.map(t=>row([title(t),...metricNames.map(k=>num(trial(t)[k].after,5)),
        t.mode==='continuous'?'Failed later check':'Control'],t===p?'current':'')),
      full('Separate delay estimate',packet.empirical,'Calibration only')];
    const split=(name,s)=>row([name,...metricNames.map(k=>fmt(s[k],5)),
      s.pass?'Passed':p.mode==='yellow'?'No change':'WB entries and Plaza WB delay worsened']);
    const omit=p.omissions.map(o=>row([time(p.start+300*(o.first-1))+'–'+time(p.start+300*o.last),
      ...metricNames.map(k=>sign(o.scores[k].change,5)),o.scores.pass?'Passed':'Failed']));
    return table(['Full hour',...head,'Decision'],lines)+'<h3>'+title(p)+' · Timed CTM → trial</h3>'+
      table(['Nov 24',...head,'Check'],[split('First 30 min',p.scores.early),split('Last 30 min',p.scores.later),split('Full hour',p.scores.full)])+
      '<details><summary>Does the result depend on one 15-minute period?</summary>'+
      '<p>Each row leaves three consecutive intervals out of the scores. Simulation and support rules are fixed. Negative changes mean lower error. The windows overlap.</p>'+
      table(['Omitted · NY',...head.map(k=>'Δ '+k),'Check'],omit)+'</details>';
  }
  function sensitivity(p){
    return title(p)+' passed '+p.omissions.filter(o=>o.scores.pass).length+
      ' of 10 checks omitting 15 minutes. These checks reuse the November recording. Neither case advanced to December.';
  }
  return {adapt,headline,focus,signal,stages,sensitivity,title};
})();
if(typeof module!=='undefined')module.exports=PlazaClock;
