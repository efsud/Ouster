/* Sensitivity of the *separate* delay estimate. This module reads November
 * aggregates. It cannot change any archived score, phase or simulated flow. */
'use strict';
const PlazaBias=(()=>{
  const {values}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const plaza=r=>r.i===4&&r.direction==='westbound';
  const sum=(rows,f)=>rows.reduce((s,r)=>s+f(r),0);
  const mean=(rows,f)=>rows.length?sum(rows,f)/rows.length:null;
  const eligible=(r,k)=>values(r,k,'full').change!==null;
  const inBlock=(r,lo,hi)=>r.bin>=lo&&r.bin<=hi;
  const close=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-8;
  function check(ok){if(!ok)throw Error('Inconsistent November Plaza delay comparison');}
  function fit(rows){
    const good=rows.filter(r=>plaza(r)&&eligible(r,'delay'));
    const residual=good.map(r=>r.ref.delay-r.phase.delay).sort((a,b)=>a-b);
    const n=good.length,j=Math.floor(n/2);
    check(n>0);
    return {training:good.map(r=>r.bin),shift:(residual[j]+residual[n-1-j])/2};
  }
  function compare(rows,kind,first,last){
    check(['published','omission','half','forward'].includes(kind)&&first>=1&&first<=last&&last<=12);
    const train=rows.filter(r=>kind==='published'||(kind==='omission'?!inBlock(r,first,last):r.bin<first));
    const {training,shift}=fit(train);
    const test=rows.filter(r=>inBlock(r,first,last));
    const detail=test.filter(plaza).map(r=>{
      const raw=r.phase.delay,observed=r.ref.delay,paired=eligible(r,'delay');
      const applied=r.known===300&&Number.isFinite(raw);
      const estimate=applied?Math.max(0,raw+shift):raw;
      const before=paired?Math.abs(raw-observed):null,after=paired?Math.abs(estimate-observed):null;
      const change=paired?after-before:null;
      const reasons=values(r,'delay','full').why;
      const status=!paired?'Excluded':!applied?'Incomplete signal':
        Math.abs(change)<1e-8?'Unchanged':change<0?'Lower error':'Higher error';
      return {start:r.start,bin:r.bin,known:r.known,observed,raw,applied,estimate,
        paired,reasons,before,after,change,status};
    });
    const pairs=detail.filter(r=>r.paired);
    const scores=(rr,k)=>{
      const good=rr.filter(r=>eligible(r,k));
      const raw=r=>Math.abs(r.phase[k]-r.ref[k]);
      const before=mean(good,raw),after=mean(good,r=>k==='delay'&&plaza(r)?
        pairs.find(x=>x.bin===r.bin).after:raw(r));
      return {n:good.length,before,after};
    };
    const results={plaza:scores(test.filter(plaza),'delay'),delay:scores(test,'delay')};
    for(const dir of ['east','west'])results[dir]=scores(test.filter(r=>r.direction===dir+'bound'),'count');
    const d=results.delay;
    if(d.n)check(close((d.after-d.before)*d.n,sum(pairs,r=>r.change)));
    return {kind,first,last,training,shift,detail,scores:results};
  }
  function inspect(local,archive){
    const p=local.periods.nov,base=archive.periods.nov;
    check(base.start===p.start&&new Date(p.start*1000).toISOString().startsWith('2026-11-24'));
    const rows=p.rows;
    check(rows.length===168&&base.rows.length===168);
    const ids=new Set();
    rows.forEach((r,j)=>{
      const b=base.rows[j];
      for(const k of ['start','i','direction','bin','known','assumed','boundary'])check(r[k]===b[k]);
      check(r.start===p.start+300*(r.bin-1)&&Number.isInteger(r.bin)&&inBlock(r,1,12));
      check(r.known>=0&&r.known<=300&&['westbound','eastbound'].includes(r.direction));
      check(JSON.stringify(r.ref)===JSON.stringify(b.ref)&&JSON.stringify(r.reasons)===JSON.stringify(b.reasons));
      ids.add([r.i,r.direction,r.bin].join('/'));
      check(r.phase.count===b.timed.count&&r.timed.count===b.timed.count&&r.phase.delay===b.timed.delay);
      check(r.applied===(plaza(r)&&r.known===300&&Number.isFinite(r.phase.delay)));
      check(r.applied?close(r.timed.delay,Math.max(0,r.phase.delay+local.fit.shift)):r.timed.delay===r.phase.delay);
    });
    check(ids.size===168);
    const published=compare(rows,'published',1,12);
    check(published.detail.every((r,j)=>r.bin===j+1));
    check(published.training.length===local.fit.n&&close(published.shift,local.fit.shift));
    for(const [k,s] of Object.entries(published.scores)){
      const official=(p.scores.full||p.scores)[k];
      for(const key of ['before','after','n'])check(close(s[key],official[key]));
      check(official.lost===0&&official.gained===0);
    }
    const fixed=compare(rows,'half',7,12);
    const forward=[4,7,10].map(b=>compare(rows,'forward',b,b+2));
    const omissions=Array.from({length:10},(_,i)=>compare(rows,'omission',i+1,i+3));
    check(local.fit.folds.map(f=>f.lo).join() === '1,4,7,10');
    for(const f of local.fit.folds){
      const simulated=omissions[f.lo-1];
      const s=simulated.scores.plaza;
      check(close(simulated.shift,f.shift)&&s.n===f.n&&close(s.before*s.n,f.before)&&close(s.after*s.n,f.guarded));
    }
    const pooled={};
    for(const k of Object.keys(fixed.scores)){
      const n=sum(forward,x=>x.scores[k].n);
      check(n>0);
      const avg=key=>sum(forward,x=>x.scores[k][key]*x.scores[k].n)/n;
      pooled[k]={n,before:avg('before'),after:avg('after')};
    }
    return {published,fixed,forward,omissions,pooled};
  }
  const ny=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=s=>ny.format(s*1000);
  function csv(study){
    const lines=[['study','test_start_bin','test_end_bin','training_bins','training_n','median_s_per_veh',
      'start_utc','start_ny','zone','bin','known_s','paired','exclusions','observed','timed_ctm',
      'adjustment_applied','estimate','absolute_before','absolute_after','absolute_change','status']];
    for(const a of [study.published,study.fixed,...study.forward,...study.omissions]){
      for(const r of a.detail)lines.push([a.kind,a.first,a.last,a.training.join(' | '),a.training.length,a.shift,
        new Date(r.start*1000).toISOString(),'2026-11-24 '+time(r.start),'America/New_York',r.bin,r.known,
        r.paired,r.reasons.join(' | '),r.observed,r.raw,r.applied,r.estimate,r.before,r.after,r.change,r.status]);
    }
    return lines.map(line=>line.map(v=>v==null?'':'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  const num=v=>Number.isFinite(v)?v.toFixed(3):'—';
  const fmt=s=>num(s.before)+' → '+num(s.after);
  const shift=v=>(v>0?'+':'')+num(v);
  const range=s=>time(s.detail[0].start)+'–'+time(s.detail.at(-1).start+300);
  const tr=(cells,css='')=>'<tr class="'+css+'">'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
  const grid=(head,rows)=>'<div class="scroll"><table><thead><tr>'+
    head.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  function render(study,bin){
    const {fixed:f,forward,pooled,omissions,published}=study;
    const s=f.scores,shifts=omissions.map(o=>o.shift);
    const parts=f.detail.filter(x=>x.paired);
    const n=status=>parts.filter(x=>x.status===status).length;
    const strip=published.detail.map(r=>{
      const record=f.detail.find(x=>x.bin===r.bin);
      const role=!r.paired?'Excluded':!record?'Fit':record.applied?'Adjusted':'Held';
      return '<button class="bias'+role+'" data-bias-bin="'+r.bin+'" aria-pressed="'+(bin===r.bin)+
        '" title="Show '+time(r.start)+' on the map"><b>'+time(r.start)+'</b>'+role+'</button>';
    }).join('');
    return '<div class="row"><h3>Could earlier observations predict the adjustment?</h3>'+
      '<button data-bias-csv>Export checks · CSV</button></div>'+
      '<p>Using only '+f.training.length+' eligible intervals from the first half gave a correction of <b>'+
      shift(f.shift)+' s/vehicle</b>. In the second half, Plaza westbound mean absolute error (MAE) in delay fell from <b>'+
      num(s.plaza.before)+' to '+num(s.plaza.after)+' s/vehicle</b> across '+s.plaza.n+' intervals. '+
      n('Lower error')+' improved, '+n('Higher error')+' worsened and '+
      (s.plaza.n-n('Lower error')-n('Higher error'))+' stayed unchanged.</p>'+
      '<div class="biasStrip">'+strip+'</div>'+
      '<p class="muted">Nov 24 · America/New_York. The first six intervals supply the fit. In the last six, “Held” keeps the CTM delay when phase reports are incomplete. '+
      'Select a time to locate it on the map. The main map keeps the saved full-hour adjustment of '+shift(published.shift)+' s/vehicle.</p>'+
      '<h3>Last 30 minutes · Same observations</h3>'+
      grid(['Start','Known s','Measured','CTM','Early estimate','Absolute error','Outcome'],
        f.detail.map(r=>tr([time(r.start),r.known,num(r.observed),num(r.raw),num(r.estimate),
          r.paired?fmt(r):'—',r.paired?r.status:r.reasons.join(' · ')],bin===r.bin?'current':'')))+
      '<p>Delays are in seconds per vehicle. Corridor delay MAE was '+fmt(s.delay)+' across '+s.delay.n+
      ' pairs. Entry MAE held at '+num(s.west.before)+' westbound and '+num(s.east.before)+
      ' eastbound in vehicles per five minutes. This check leaves every simulated flow and queue unchanged.</p>'+
      '<h3>What happens when we repeat the check every 15 minutes?</h3>'+
      grid(['Test interval','Earlier pairs','Adjustment','Plaza pairs','Plaza MAE','Corridor pairs','Corridor MAE'],
        forward.map(x=>tr([range(x),x.training.length,shift(x.shift),x.scores.plaza.n,fmt(x.scores.plaza),x.scores.delay.n,fmt(x.scores.delay)]))
          .concat(tr(['Pooled by pair','—','—',pooled.plaza.n,fmt(pooled.plaza),pooled.delay.n,fmt(pooled.delay)])))+
      '<p class="muted">Each row learns the median measured minus CTM delay from every eligible earlier interval. '+
      'The first fit used one pair. Only the adjustment used earlier data alone. The model and signal rule had already been developed with these recordings. Accuracy on another day remains uncertain.</p>'+
      '<p class="muted">Omitting each possible 15-minute block from the full fit gave adjustments from '+
      shift(Math.min(...shifts))+' to '+shift(Math.max(...shifts))+
      ' s/vehicle. Those ten blocks overlap and can use later data. This range describes sensitivity to the training sample.</p>';
  }
  return {fit,compare,inspect,csv,render};
})();
if(typeof module!=='undefined')module.exports=PlazaBias;
