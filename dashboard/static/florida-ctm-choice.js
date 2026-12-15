/* Read-only comparison of the November experiments and the published reference.
 * A row always represents the original 60 m approach. Never substitute a
 * shorter Hattaway traversal or a missing December simulation. */
'use strict';
const CtmChoice=(()=>{
  const {values,tolerance}=typeof module!=='undefined'?require('./florida-westbound-metrics.js'):WestboundMetrics;
  const {num,time}=typeof module!=='undefined'?require('./florida-discharge-review.js'):DischargeReview;
  const labels={west:'WB entries',east:'EB entries',delay:'Corridor delay',plaza:'Plaza WB delay'};
  const windows={full:'Full hour',early:'First 30 min',later:'Last 30 min'};
  const keys=Object.keys(labels),metrics=['count','delay'];
  const check=x=>{if(!x)throw Error('Incompatible CTM decision evidence');};
  const close=(x,y)=>check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=tolerance);
  function scores(rows,span){
    const by={west:[],east:[],delay:[],plaza:[]};
    for(const r of rows){
      if(span==='early'&&r.bin>6||span==='later'&&r.bin<=6)continue;
      for(const k of metrics){
        const v=values(r,k,'full');
        check((v.old===null)===(v.next===null));
        if(v.next===null)continue;
        const error=Math.abs(v.next);
        if(k==='count')by[r.direction==='westbound'?'west':'east'].push(error);
        else{
          by.delay.push(error);
          if(r.i===4&&r.direction==='westbound')by.plaza.push(error);
        }
      }
    }
    return Object.fromEntries(keys.map(k=>{
      const a=by[k];
      check(a.length>0);
      return [k,{n:a.length,mae:a.reduce((s,v)=>s+v,0)/a.length}];
    }));
  }
  function failures(base,result){
    const why=[];
    for(const k of keys){
      check(base[k].n===result[k].n);
      const delta=result[k].mae-base[k].mae;
      if(k==='plaza'?delta>=-tolerance:delta>tolerance)why.push(k);
    }
    return why;
  }
  function adapt(west,local,ramps,clock){
    const out={};
    for(const date of ['nov','dec']){
      const base=west.periods[date],adj=local.periods[date],a=base.audit.timed;
      check(new Date(base.start*1000).toISOString().slice(0,10)===(date==='nov'?'2026-11-24':'2026-12-10'));
      check(base.rows.length===168&&adj.start===base.start&&a.cells===217);
      close(a.initial+a.entered-a.exited-a.final,a.massResidual);
      check(Math.abs(a.massResidual)<1e-6);
      const seen=new Set();
      for(const b of base.rows){
        check(Number.isInteger(b.bin)&&b.bin>=1&&b.bin<=12&&Number.isInteger(b.i)&&b.i>=0&&b.i<7);
        check(['eastbound','westbound'].includes(b.direction)&&b.start===base.start+300*(b.bin-1));
        check(!b.boundary||b.reasons.count.includes('demand input'));
        for(const gate of [b.ref,b.ref.countGate])check(Number.isInteger(gate.n)&&Number.isInteger(gate.stop)&&gate.n>=0&&gate.stop>=gate.n);
        seen.add([b.i,b.direction,b.bin].join('/'));
      }
      check(seen.size===168);
      const items=[];
      function add(id,title,source,params){
        const timed=id==='timed',adjusted=id==='adjusted',trial=!timed&&!adjusted;
        const mass=trial?source.maxError:a.maxError;
        check(mass>=0&&mass<1e-6&&source.rows.length===168);
        const rows=source.rows.map((r,j)=>{
          const b=base.rows[j];
          for(const k of ['start','bin','i','direction','known','boundary','assumed'])check(b[k]===r[k]);
          check(JSON.stringify(r.ref)===JSON.stringify(b.ref)&&JSON.stringify(r.reasons)===JSON.stringify(b.reasons));
          if(!timed)for(const k of metrics)check(r.phase[k]===b.timed[k]);
          if(adjusted){
            check(r.timed.count===b.timed.count&&r.applied===(r.timed.delay!==b.timed.delay));
            check(!r.applied||(r.i===4&&r.direction==='westbound'));
          }
          return timed?{...b,phase:b.timed}:r;
        });
        const results={};
        for(const span of Object.keys(windows)){
          const s=scores(rows,span);
          const fail=timed?[]:failures(items[0].results[span].s,s);
          results[span]={s,fail};
          const saved=trial?source.scores[span]:span==='full'?(timed?base.scores.full:adj.scores.full):null;
          if(saved){
            for(const k of keys){
              if(timed&&k==='plaza')continue;
              check(saved[k].n===s[k].n);
              close(saved[k].after,s[k].mae);
              if(!timed)close(saved[k].before,items[0].results[span].s[k].mae);
            }
            if(trial)check(saved.pass===!fail.length);
          }
        }
        items.push({id,title,params,rows,results,mass,trial});
      }
      add('timed','Timed CTM',base);
      add('adjusted','Earlier delay adjustment',adj,{mode:'local',gate:70});
      if(date==='nov'){
        check(ramps.start===base.start&&clock.start===base.start&&ramps.retained==='timed'&&clock.retained==='timed');
        check(ramps.trials.length===2&&clock.trials.length===2);
        for(const [j,r] of ramps.trials.entries()){
          check(r.periods===j+1&&r.duration>0);
          add('ramp_'+r.periods,num(r.duration)+' s release ramp',r,{mode:'discharge',ramp:r.periods});
        }
        for(const [j,r] of clock.trials.entries()){
          check(r.mode===['yellow','continuous'][j]);
          add(r.mode,j?'Assume continued green':'Yellow only',r,{mode:'clock',assumption:r.mode});
        }
        check(items.slice(2).every(v=>v.results.later.fail.length));
      }
      out[date]={date,start:base.start,sites:west.geometry.map(g=>g.name),items};
    }
    return out;
  }
  function render(pack,span,state){
    const {items,date,start}=pack,nov=date==='nov',base=items[0].results[span].s;
    const name=nov?'Nov 24':'Dec 10';
    const hours=time(start+(span==='later'?1800:0))+'–'+time(start+(span==='early'?1800:3600));
    const title='<b>'+name+' · '+hours+' · America/New_York</b>';
    const head=keys.map((k,i)=>'<th scope="col">'+labels[k]+'<small>'+(i<2?'veh/5 min':'s/veh')+' · '+base[k].n+' pairs</small></th>').join('');
    const rows=items.map(v=>{
      const {s,fail}=v.results[span];
      const link=v.params?'?'+new URLSearchParams({date,dir:state.dir,site:state.site,bin:state.bin,metric:state.metric,...v.params})+'#overview':null;
      const title=link?'<a href="'+link+'">'+v.title+'</a>':v.title;
      const status=!v.trial?(v.id==='timed'?'Retained':'Separate estimate'):
        v.id==='yellow'?'Control · unchanged':fail.length?'Failed · '+fail.map(k=>labels[k]).join(', '):'Passed this window';
      return '<tr><th scope="row">'+title+'</th>'+keys.map(k=>{
        const diff=s[k].mae-base[k].mae;
        const tone=Math.abs(diff)<=tolerance?'':diff>0?'bad':'ok';
        return '<td class="'+tone+'">'+num(s[k].mae,4)+'</td>';
      }).join('')+'<td>'+status+'</td></tr>';
    }).join('');
    const plazaHalf=span=>items.slice(0,2).map(v=>num(v.results[span].s.plaza.mae,2)).join(' → ');
    const story=nov?'Assuming green continued through missing reports reduced Plaza’s full-hour delay error. In the last 30 minutes, westbound count error and Plaza delay error rose. Both slower releases at the start of green also increased westbound count error. No trial advanced to December.':
      'No physical trial passed the November checks. On this previously reviewed December hour, the earlier adjustment raised Plaza’s westbound delay error in the first half ('+plazaHalf('early')+' s/veh) and lowered it in the second ('+plazaHalf('later')+' s/veh).';
    const controls=Object.entries(windows).map(([id,t])=>'<button data-choice-span="'+id+'" aria-pressed="'+(id===span)+'">'+t+'</button>').join('');
    return '<p>'+story+'</p><div class="row">'+title+'<div class="choiceTimes">'+controls+'</div></div>'+
      '<div class="choiceHint muted">Scroll across for delay errors and the decision →</div><div class="scroll" tabindex="0" aria-label="Mean absolute errors by model"><table><thead><tr><th scope="col">Mean absolute error</th>'+head+
      '<th scope="col">Result in this window</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      '<p>Lower is better. Each pair covers five minutes at one intersection in one direction. The CSV reports signed errors (model minus recorded). A trial must lower Plaza westbound delay error without raising either count error or corridor delay error. All runs keep the same pairs. The largest vehicle balance error is below one millionth of a vehicle.</p>'+
      '<p>The earlier adjustment changes only the reported Plaza delay. It used the whole November hour, including the last 30 minutes. Hattaway westbound lacks enough complete 60 m tracks for a score. Shorter segments stay separate.</p>'+
      '<div class="row"><span class="muted">Select a row link to see that comparison on the map. The time buttons above affect this table only.</span>'+
      '<button data-choice-csv>Export '+name+' · 168 rows · CSV</button></div>';
  }
  function csv(pack){
    const {items,sites,date}=pack;
    const head=['date_ny','zone','start_ny','end_ny','start_epoch_s','bin','intersection','direction','observed_entries','observed_delay_s_per_vehicle',
      'frame_s','signal_s_for_scoring','assumed_phase_mapping','boundary_input','count_gate_completed','count_gate_downstream','delay_gate_completed_60m','delay_gate_downstream',
      'count_scored','count_exclusions','delay_scored','delay_exclusions','adjustment_applied'];
    const columns=['entries','entry_error','delay_s_per_vehicle','delay_error_s_per_vehicle'];
    for(const item of items)for(const k of columns)head.push(item.id+'_'+k);
    const data=[head];
    items[0].rows.forEach((r,j)=>{
      const row=[date==='nov'?'2026-11-24':'2026-12-10','America/New_York',time(r.start),time(r.start+300),r.start,r.bin,
        sites[r.i],r.direction,r.ref.count,r.ref.delay,r.ref.covered,r.known,r.assumed,r.boundary,r.ref.countGate.n,r.ref.countGate.stop,r.ref.n,r.ref.stop];
      for(const k of metrics){
        const v=values(r,k,'full');
        row.push(v.next!==null,[...new Set(v.why)].join(' | '));
      }
      row.push(items[1].rows[j].applied);
      for(const item of items)for(const k of metrics){
        const v=values(item.rows[j],k,'full');
        row.push(v.y,v.next);
      }
      data.push(row);
    });
    return data.map(r=>r.map(x=>x==null?'':'"'+String(x).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n';
  }
  return {adapt,render,csv,failures};
})();
if(typeof module!=='undefined')module.exports=CtmChoice;
