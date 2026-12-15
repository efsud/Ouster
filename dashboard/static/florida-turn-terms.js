/* Contributions to a change in absolute delay error, in seconds per vehicle. */
'use strict';
const TurnTerms=(()=>{
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  function split(x,y,observed){
    const n=x.trips,m=y.trips,a=x.delaySeconds,b=y.delaySeconds;
    if(!(n>0&&m>0&&Number.isFinite(observed)))throw Error('Missing paired delay');
    const first=a/n-observed,last=b/m-observed;
    const factor=(first+last)/(Math.abs(first)+Math.abs(last)||1);
    const terms=x.moves.map((u,i)=>{
      const v=y.moves[i];
      return [(v.delaySeconds-u.delaySeconds)*(.5/n+.5/m)*factor,
        (u.trips-v.trips)*(a+b)/(2*n*m)*factor];
    });
    const change=Math.abs(last)-Math.abs(first);
    if(terms.length!==3||!(Math.abs(sum(terms.flat())-change)<1e-8))throw Error('Unbalanced movement terms');
    return {terms,change};
  }
  function rows(p){
    if(p.study!=='right')throw Error('Expected right-turn study');
    const mask=new Set(p.scores.full.delay.mask);
    const result=p.rows.map(r=>{
      const arm=r.i+(r.direction==='westbound'?'E':'W'),bin=r.bin;
      const scored=mask.delete(arm+'/'+bin);
      const local=p.evidence[r.i].turns[arm[1]].early.cap!==null;
      return {arm,bin,local,...(scored?split(r.phase,r.timed,r.ref.delay):{terms:null,change:null})};
    });
    const scored=result.filter(r=>r.terms),s=p.scores.full.delay;
    if(mask.size||scored.length!==s.n||Math.abs(sum(scored.map(r=>r.change))/s.n-s.change)>1e-8)
      throw Error('Unbalanced comparison');
    return result;
  }
  function render(p,site,dir,bin){
    const all=rows(p).filter(r=>r.terms),arm=site+(dir==='westbound'?'E':'W');
    const selected=all.filter(r=>r.arm===arm&&(!bin||r.bin===bin));
    const fmt=v=>(v>0?'+':'')+v.toFixed(6);
    const line=(title,data,denom=data.length)=>{
      const vals=[0,1,2].map(i=>sum(data.map(r=>sum(r.terms[i]))));
      return '<tr><th scope="row">'+title+'</th><td>'+data.length+'</td>'+
        [...vals,sum(vals)].map(v=>'<td>'+(denom?fmt(v/denom):'—')+'</td>').join('')+'</tr>';
    };
    return '<details id="turnTerms"><summary>Which movements changed delay error?</summary>'+
      '<p>Negative values reduce mean absolute error. Each row splits the change into contributions from simulated movements, in seconds per vehicle.</p>'+
      '<div class="scroll"><table><thead><tr><th>Scope</th><th>Pairs</th><th>Through</th><th>Left</th><th>Right</th><th>Total</th></tr></thead><tbody>'+
      line(p.sites[site]+' · '+dir+(bin?' · selected interval':' · hour'),selected)+
      line('Approaches with a speed limit',all.filter(r=>r.local),all.length)+
      line('Other approaches',all.filter(r=>!r.local),all.length)+line('Corridor · hour',all)+
      '</tbody></table></div><p>The selected row averages eligible intervals at this approach. The two approach groups divide by all scored intervals across both directions, so they add to the corridor result. Changes can travel between intersections. The recording gives a combined delay target for each approach.</p>'+
      '<button id="termCsv">Download movement contributions · CSV</button></details>';
  }
  function csv(p){
    const fields=['through','left','right'].flatMap(m=>[m+'_time',m+'_completions']);
    return [['intersection','direction','bin','local_limit','scored',...fields,'delay_mae_change_s_per_vehicle'],
      ...rows(p).map(r=>[p.sites[+r.arm[0]],r.arm[1]==='E'?'westbound':'eastbound',r.bin,+r.local,+!!r.terms,
        ...(r.terms?r.terms.flat():Array(6).fill(null)),r.change])].map(row=>row.join(',')).join('\r\n')+'\r\n';
  }
  return {split,rows,render,csv};
})();
if(typeof module!=='undefined')module.exports=TurnTerms;
