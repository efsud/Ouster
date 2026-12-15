/* Compare shares among completions, with partial five-second buckets bounded. */
'use strict';
const PlazaRelease=(()=>{
  const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=(p,row)=>stamp.format((p.start+row.release)*1000);
  const both=r=>!!(r.observed?.share&&r.modeled?.share);
  const faster=r=>both(r)&&r.modeled.share[0]>r.observed.share[1]+1e-8;
  function attach(p,study){
    const check=test=>{if(!test)throw Error('Incompatible Plaza discharge data');};
    check(study.version===1&&p.timing&&study.start===p.start);
    const signal=p.timing.samples.map(s=>s.phase).join('');
    const periods=[...signal.matchAll(/G+/g)];
    check(periods.length===study.rows.length);
    for(const [i,r] of study.rows.entries()){
      const m=periods[i],t=m.index,b=1+Math.floor(t/300);
      check(t===r.release&&r.bin===b&&r.length===m[0].length);
      const reason=!t||!['R','Y'].includes(signal[t-1])?'Unseen onset':
        m[0].length<30?'Short or interrupted green':null;
      check(r.reason===reason);
      if(reason){check(!r.full&&!both(r));continue;}
      const run=p.timing.runs.find(x=>x.release===t);
      check(r.bracketed===!!run&&r.full===(!!run?.full&&t+30<=300*b));
      for(const [key,field] of [['observed','completed'],['modeled','trips']]){
        const group=r[key],a=group.mass;
        const sum=(lo,hi)=>p.timing.samples.slice(lo,hi).reduce((s,x)=>s+x[field],0);
        const whole=sum(Math.ceil(t/5),Math.floor((t+30)/5));
        const possible=sum(Math.floor(t/5),Math.ceil((t+30)/5));
        check(a.length===2&&a.every(Number.isFinite)&&a[0]>=whole-1e-7&&a[1]<=possible+1e-7&&a[0]<=a[1]);
        if(key==='observed')check(a[0]===whole&&a[1]===possible);
        for(const [k,max] of [['share',1],['mean',30]]){
          const v=group[k];
          if(a[0]<1-1e-8)check(v===null);
          else check(v.length===2&&v.every(Number.isFinite)&&v[0]>=0&&v[0]<=v[1]&&v[1]<=max+1e-8);
        }
      }
      check(r.queue===null||[0,20,40,60].includes(r.queue));
      check([r.clockSeparated,r.throughSeparated,r.allSeparated].every(x=>typeof x==='boolean'));
    }
    p.release=study.rows;
  }
  function label(xs){
    const [a,b]=xs.map(x=>(100*x).toFixed(1));
    return (a===b?a:a+'–'+b)+'%';
  }
  function plot(r){
    const bar=(k,attr)=>{
      const x=r[k].share;
      return '<i class="'+attr+'" style="left:'+100*x[0]+'%;width:'+100*(x[1]-x[0])+'%"></i>';
    };
    return '<div class="releaseRow"><span>'+r.stamp+'</span>'+
      '<span class="releaseTrack" aria-hidden="true">'+bar('observed','obsBand')+bar('modeled','modelBand')+'</span>'+
      '<span>'+label(r.observed.share)+'</span><span>'+label(r.modeled.share)+'</span></div>';
  }
  function render(p,bin,open=false){
    if(!p.release)return '';
    const rows=p.release.filter(r=>bin?r.bin===bin:r.full);
    const scored=rows.filter(both),earlier=scored.filter(faster);
    const missing=rows.filter(r=>!both(r)).map(r=>time(p,r)+' · '+(r.reason||'Low completion volume'));
    const scope=bin?'Green starts in the selected five minutes. A 30 s window can extend into the next interval.':
      'Green starts with a complete preceding red or yellow period and 30 seconds of green in one fully reported, scored interval.';
    const result=scored.length?
      '<p>Of the 60 m traversals completed in the first 30 seconds of green, what share finished in the first 10? '+
      'The CTM gives a higher share across the full range in <b>'+earlier.length+' of '+scored.length+(scored.length===1?' window':' windows')+'</b>.</p>'+
      '<div class="releaseRow releaseHead"><span>Green start</span><span>0%<span style="float:right">100%</span></span>'+
      '<span>Measured</span><span>CTM</span></div>'+
      scored.map(r=>plot({...r,stamp:time(p,r)})).join('')+
      '<p class="muted">Ranges allow for every five-second bucket that crosses a time boundary. '+
      'The CTM also records discharge in the first five seconds. The ranges describe timing uncertainty, before accounting for missed tracks.</p>'+
      '<p>As a stress test, put all incomplete downstream detections from the affected five-minute intervals into the first 10 seconds of a single window. Repeat for each window. '+
      'The modeled share still exceeds the measured upper bound in <b>'+earlier.filter(r=>r.allSeparated).length+
      ' of '+scored.length+'</b>. This extreme case shows how coverage limits the comparison.</p>':
      '<p>No supported green start in this interval.</p>';
    return '<details id="plazaRelease"'+(open?' open':'')+'><summary>How quickly did vehicles cross the 10 m gate after green?</summary>'+
      '<div class="row"><p class="muted">'+scope+'</p><button type="button" data-release>All green periods · CSV</button></div>'+
      result+(missing.length?'<p class="muted">'+missing.join('<br>')+'</p>':'')+
      '<p class="muted">Some arrivals never stopped. This comparison cannot establish the field discharge rate or a start-up delay.</p></details>';
  }
  function csv(p){
    const hdr=['start_utc','start_ny_time','bin','green_seconds','exclusion','complete_subset','preceding_period_known',
      'ctm_stock_60m_veh','ctm_queue_m',...['measured','ctm'].flatMap(k=>
        ['completions_30s','early_fraction','mean_time_s'].flatMap(v=>['low','high'].map(t=>k+'_'+v+'_'+t))),
      'incomplete_detections_in_affected_bins','ctm_higher','ctm_higher_clock_1s','ctm_higher_movement_screen','ctm_higher_all_incomplete_early'];
    const fields=o=>['mass','share','mean'].flatMap(k=>o?.[k]??[null,null]);
    const lines=p.release.map(r=>[new Date((p.start+r.release)*1000).toISOString(),time(p,r),r.bin,r.length,
      r.reason??(both(r)?'':'Low completion volume'),r.full,r.bracketed,r.stock,r.queue,
      ...fields(r.observed),...fields(r.modeled),r.incomplete,both(r)?faster(r):null,
      ...['clockSeparated','throughSeparated','allSeparated'].map(k=>both(r)?r[k]:null)]);
    return [hdr,...lines].map(row=>row.join(',')).join('\r\n')+'\r\n';
  }
  return {attach,render,csv};
})();
if(typeof module!=='undefined')module.exports=PlazaRelease;
