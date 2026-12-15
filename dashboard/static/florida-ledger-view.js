/* A read-only explanation for the fixed November trials. */
'use strict';
const LedgerView=(()=>{
  const ledger=typeof module!=='undefined'?require('./florida-error-ledger.js'):ErrorLedger;
  const number=(n,k=3)=>Number.isFinite(n)?n.toLocaleString('en-US',{minimumFractionDigits:k,maximumFractionDigits:k}):'—';
  const signed=n=>!Number.isFinite(n)?'—':Math.abs(n)<1e-10?'≈ 0':
    (n<0?'−':'+')+(Math.abs(n)<.001?Math.abs(n).toExponential(2):number(Math.abs(n),4));
  const delta=n=>'<span class="'+(!Number.isFinite(n)||Math.abs(n)<1e-8?'muted':n<0?'ok':'bad')+'">'+signed(n)+'</span>';
  const esc=x=>x.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const table=(head,rows,selected=-1)=>'<div class="scroll"><table><thead><tr>'+
    head.map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map((r,i)=>'<tr'+(selected===i?' class="current"':'')+'><th scope="row">'+r[0]+'</th>'+
      r.slice(1).map((v,j)=>'<td data-label="'+head[j+1]+'">'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  function equation(q){
    if(!q.delay.n)return '<p class="muted">There is no paired delay score for this selection. Missing measurements stay blank.</p>';
    const tile=(title,n)=>'<div><span>'+title+'</span><strong>'+delta(n)+'</strong></div>';
    return '<div class="ledgerEquation">'+tile('Excess time term',q.timeTerm)+'<b>+</b>'+
      tile('Completions term',q.massTerm)+'<b>=</b>'+tile('Change in delay error',q.delay.change)+'</div>';
  }
  function whyDelay(r){
    const describe=(v,noun)=>Math.abs(v)<1e-8?'the same '+noun:
      (v<0?'less ':'more ')+noun;
    const movement=describe(r.b.seconds-r.a.seconds,'excess time');
    const trips=Math.abs(r.b.n-r.a.n)<1e-8?'the same number of completions':
      (r.b.n<r.a.n?'fewer':'more')+' completions';
    const observed=Math.abs(r.delay.change)<1e-8?'The absolute error is unchanged at the scoring tolerance.':
      'The delay per vehicle moves '+(r.delay.change<0?'closer to':'farther from')+' the recorded value.';
    const quotient=x=>number(x.seconds,2)+' ÷ '+number(x.n,2)+' ≈ '+number(x.seconds/x.n,2);
    return '<p>The trial predicts '+movement+' and '+trips+'. '+observed+
      '</p><p class="muted">Excess seconds ÷ completed vehicles · Timed CTM '+quotient(r.a)+' · Trial '+quotient(r.b)+
      ' s/vehicle. The two terms above average the effect of changing each quantity first and second.</p>';
  }
  function reading(data,i,direction,bin){
    const {q,measures,first,last,delayContribution,countContribution}=ledger.select(data,i,direction,bin);
    const trial=data.trial==='right'?'Right-turn trial':data.trial==='graph'?'Graph CTM':'Shared lanes',east=direction==='eastbound';
    const label=esc(data.sites[i])+' · '+(east?'Eastbound':'Westbound')+' · '+ledger.clock(first.start)+
      '–'+ledger.clock(last.start+300)+' America/New_York';
    const numbers=table(['Measure','Pairs','Recorded','Timed CTM',trial,'Error before','Error after','Change in error'],
      measures.map(([name,n,x,a,b,m])=>[name,n,number(x),number(a),number(b),number(m.before),number(m.after),delta(m.change)]));
    const why=[];
    if(first.boundary)why.push('This count supplies boundary demand and cannot earn prediction credit.');
    for(const [key,title] of [['count','Entry'],['delay','Delay']]){
      if(bin&&first[key].why.length&&!(first.boundary&&key==='count'))
        why.push(title+' excluded for '+esc(first[key].why.join(', '))+'.');
    }
    const basis=bin?'Errors are absolute differences from the recording for this interval.':
      'Values are means of eligible five-minute intervals. Error is the mean absolute error across those intervals.';
    const window=k=>[number(first[k].initial),number(last[k].end)].join(' → ');
    const area=east?'eastbound':'westbound';
    const distance=bin?'this interval':'these intervals';
    return '<h3>'+label+'</h3><p>'+basis+' Negative changes mean lower error.</p>'+numbers+
      '<p class="muted">Completed trips and excess time use the delay sample. Entries use a separate gate check. '+
      'A blank means there was no eligible pair. '+why.join(' ')+'</p>'+
      '<h3>What changed the delay error? <small>Seconds per vehicle</small></h3>'+equation(q)+
      (q.delay.n?bin?whyDelay(first):'<p>Delay divides excess time above free flow by completed traffic over the final 60 m. '+
        'The two terms share the effect of changing both quantities. They add up before rounding. '+
        'Averages use each interval’s own denominator.</p>':'')+
      '<p class="ledgerContext">Contribution from '+distance+' to the full-hour change in mean absolute error '+
        '· Corridor delay '+delta(delayContribution)+' s/vehicle · '+area+' entries '+delta(countContribution)+' vehicles per five minutes.</p>'+
      '<p class="muted">Traffic still inside the 60 m zone, start → end · Timed CTM '+window('a')+' · '+
        trial+' '+window('b')+' vehicles. This includes all modeled intervals. Only entries since the hour began are tracked. '+
        'A vehicle can enter in one interval and finish in another.</p>';
  }
  function influence(data,i){
    const omit=ledger.omissions(data),sites=omit.slice(0,7),periods=omit.slice(7),q=data.whole;
    const values=[...sites.map(r=>[esc(r.label),...['delay','east','west'].map(k=>delta(r.contributions[k]))]),
      ['All seven sites',delta(q.delay.change),delta(q.east.change),delta(q.west.change)]];
    const n=(rows,k)=>rows.filter(r=>r.remaining[k].change!==null&&
      (k==='delay'?r.remaining[k].change< -1e-8:r.remaining[k].change<=1e-8)).length;
    const omissions=(label,rows)=>[label,...['delay','east','west'].map(k=>n(rows,k)+' of '+rows.length)];
    return '<h3>Contributions across the corridor · Both directions, full hour</h3>'+
      '<p>Each site contributes its sum of changes in absolute error divided by the number of eligible pairs for that column. '+
      'The denominators are '+q.delay.n+' for delay, '+q.east.n+' for eastbound entries and '+q.west.n+' for westbound entries.</p>'+
      table(['Intersection','Delay · s/veh','EB count · veh','WB count · veh'],values,i)+
      '<p>Delay error fell on '+q.improved+' pairs. The error in completed traffic rose on '+
      q.moreCompletionError+' of those pairs. The error in total excess time rose on '+q.moreExcessError+'.</p>'+
      '<h3>Does the conclusion depend on a single site or time window?</h3>'+
      table(['Score recalculated without','Delay improved','EB count protected','WB count protected'],
        [omissions('One intersection',sites),omissions('15 consecutive minutes',periods)])+
      '<p class="muted">The 15-minute windows overlap. We removed observations from the arithmetic only. '+
      'The traffic still evolved through every interval. Count protection allows an increase of at most 10⁻⁸ vehicles per five minutes. These checks cannot qualify a rejected trial.</p>';
  }
  return {reading,influence};
})();
if(typeof module!=='undefined')module.exports=LedgerView;
