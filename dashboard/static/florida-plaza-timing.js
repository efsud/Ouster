/* November only. Real and modeled arrivals are counted independently.
 * The clock on this page is always America/New_York. */
'use strict';
const PlazaTiming=(()=>{
  const sum=(rows,k)=>rows.reduce((s,r)=>s+r[k],0);
  const fmt=v=>Number.isFinite(v)?v.toFixed(1):'—';
  const at=(p,t)=>new Date((p.start+t)*1000);
  const local=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hourCycle:'h23',
    hour:'2-digit',minute:'2-digit',second:'2-digit'});
  const time=(p,t)=>local.format(at(p,t));
  function attach(p,data){
    function valid(ok){if(!ok)throw Error('Incompatible Plaza timing diagnostics');}
    const near=(a,b)=>valid(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-6);
    valid(data.version===1&&p.start===data.start&&data.samples.length===720);
    const refs=p.rows.filter(r=>r.i===4&&r.direction==='westbound');
    valid(refs.length===12);
    const phases=[];
    data.samples.forEach((x,i)=>{
      valid(x.t===i*5&&/^[RYG?]{5}$/.test(x.phase));
      valid([x.observed,x.completed].every(Number.isInteger));
      valid([x.observed,x.completed,x.entry,x.trips].every(v=>Number.isFinite(v)&&v>=0));
      phases.push(x.phase);
    });
    const signal=phases.join('');
    refs.forEach((r,j)=>{
      const rows=data.samples.slice(j*60,j*60+60);
      valid(r.bin===j+1&&sum(rows,'observed')===r.ref.count&&sum(rows,'completed')===r.ref.n);
      near(sum(rows,'entry'),r.phase.count);
      near(sum(rows,'trips'),p.p.byBin[j].timed.trips);
      valid(signal.slice(j*300,j*300+300).replaceAll('?','').length===r.known);
    });
    const segments=[...signal.matchAll(/(?<=G)[RY]+(?=G)/g)]
      .filter(m=>Math.ceil(m.index/5)<Math.floor((m.index+m[0].length)/5));
    valid(segments.length===data.runs.length);
    data.runs.forEach((r,i)=>{
      const m=segments[i],j=Math.floor(r.release/300);
      valid(r.onset===m.index&&r.release===m.index+m[0].length);
      valid(r.first===Math.ceil(r.onset/5)*5&&r.end===Math.floor(r.release/5)*5);
      valid(r.full===(j===Math.floor(r.onset/300)&&refs[j].known===300&&
        !refs[j].reasons.delay.length&&Number.isFinite(refs[j].phase.delay)));
      const rows=data.samples.slice(r.first/5,r.end/5);
      near(sum(rows,'entry'),r.modeled);
      valid(sum(rows,'observed')===r.observed&&r.both===(r.modeled>=1&&r.observed>0));
      if(r.both){
        const mean=k=>rows.reduce((v,x)=>v+x[k]*(r.release-x.t-2.5),0)/sum(rows,k);
        near(mean('observed'),r.observedLead);
        valid(Number.isFinite(r.modelLead)&&Math.abs(mean('entry')-r.modelLead)<=2.500001);
      }
    });
    p.timing=data;
  }
  function overview(p){
    const windows=p.timing.runs.filter(r=>r.full),supported=windows.filter(r=>r.both);
    if(!supported.length)return '<p>No paired timing windows.</p>';
    const mean=k=>fmt(sum(supported,k)/supported.length);
    const max=Math.max(10,Math.ceil(Math.max(...supported.flatMap(r=>[r.observedLead,r.modelLead]))/10)*10);
    const dots=windows.map(r=>{
      const d=r.observedLead-r.modelLead;
      const x=v=>(100-100*v/max)+'%';
      const marks=r.both?'<i style="left:'+x(r.observedLead)+'"></i><b style="left:'+x(r.modelLead)+'"></b>':'';
      const spread=r.both?fmt(Math.abs(d))+' s '+(d>0?'earlier':d<0?'later':'apart'):'Low support';
      const label=r.both?fmt(r.observedLead)+' / '+fmt(r.modelLead):'—';
      const description=r.observed+' measured entries and '+fmt(r.modeled)+' CTM entries';
      return '<button type="button" data-cycle="'+(1+Math.floor(r.release/300))+'" title="'+description+
        '"><span>'+time(p,r.release)+'</span><span class="barTiming">'+marks+'</span><span>'+label+'</span><span>'+
        spread+'</span></button>';
    });
    return '<p>Measured traffic reached the 70 m gate <b>'+mean('observedLead')+' seconds before green</b> on average. '+
      'The CTM gave <b>'+mean('modelLead')+' seconds</b>. Each of the '+supported.length+
      ' supported windows counts equally. Choose a green start to see the five-minute traffic pattern.</p>'+
      '<div class="scroll"><div class="releaseTiming"><div><span>Green start</span><span>'+max+
      ' s before<span style="float:right">Green</span></span><span>Measured / CTM (s)</span>'+
      '<span>Measured arrival</span></div>'+dots.join('')+'</div></div>'+
      '<p class="muted">Only red or yellow periods bounded by green within one fully reported, scored five-minute interval appear here. '+
      'A window needs at least one entry on each side. Whole five-second buckets give a ±2.5 s range for measured arrival times, before clock uncertainty.</p>';
  }
  function chart(p,bin){
    const start=(bin-1)*300,rows=p.timing.samples.slice(start/5,start/5+60);
    const signal=rows.map(r=>r.phase).join(''),colors={R:'#b55436',Y:'#efbb48',G:'#238779','?':'#777f81'};
    const labels={R:'Red',Y:'Yellow',G:'Green','?':'Unknown'};
    const max=Math.max(4,Math.ceil(Math.max(...rows.flatMap(x=>[x.observed,x.completed,x.entry,x.trips]))/2)*2);
    const height=n=>n/max*75;
    const out=['<svg viewBox="0 0 1040 296" role="img" aria-label="Phase 2 and paired measured and modeled counts in five-second intervals">'];
    const text=(x,y,label,align='start')=>out.push('<text x="'+x+'" y="'+y+'" text-anchor="'+align+'">'+label+'</text>');
    text(8,25,'Phase 2');
    for(const m of signal.matchAll(/([GYR?])\1*/g)){
      const c=m[0][0],x=100+m.index*3,w=m[0].length*3;
      out.push('<rect x="'+x+'" y="11" width="'+w+'" height="19" fill="'+colors[c]+'"><title>'+
        labels[c]+' · '+time(p,start+m.index)+' · '+m[0].length+' s</title></rect>');
      if(w>30)out.push('<text x="'+(x+w/2)+'" y="25" fill="#fff" text-anchor="middle">'+c+'</text>');
    }
    for(let k=0;k<=5;k++){
      const x=100+180*k;
      out.push('<path d="M'+x+' 30v227" stroke="#cbd9d5" stroke-dasharray="3 3"/>');
      text(x,281,time(p,start+k*60),'middle');
    }
    for(const [title,gate,obs,model,base] of [['Entries','70 m','observed','entry',129],
      ['Complete','10 m','completed','trips',257]]){
      text(7,base-44,title);text(7,base-26,gate);
      for(const n of [0,max/2,max]){
        const y=base-height(n);
        text(91,y+4,n,'end');
        out.push('<path d="M100 '+y+'h900" stroke="'+(n?'#e2ebe8':'#a6bcb5')+'"/>');
      }
      rows.forEach((s,i)=>{
        const x=100+i*15;
        for(const [v,shift,col] of [[s[obs],1,'#143f41'],[s[model],7.5,'#b36329']])
          out.push('<rect x="'+(x+shift)+'" y="'+(base-height(v))+'" width="6" height="'+height(v)+'" fill="'+col+'"/>');
        out.push('<rect x="'+x+'" y="'+(base-75)+'" width="15" height="75" fill="transparent"><title>'+
          time(p,s.t)+' · '+title+' · Measured '+s[obs]+' · CTM '+s[model].toFixed(2)+'</title></rect>');
      });
    }
    out.push('</svg>');
    const matched=p.timing.runs.filter(r=>r.full&&r.both&&Math.floor(r.release/300)===bin-1);
    const lines=matched.map(r=>'<b>'+time(p,r.release)+' green</b> · '+r.observed+' measured entries averaged '+
      fmt(r.observedLead)+' s before green. The '+fmt(r.modeled)+' modeled entries averaged '+fmt(r.modelLead)+' s.');
    const ref=p.rows.find(r=>r.i===4&&r.direction==='westbound'&&r.bin===bin);
    const scope=ref.reasons.delay.length?'Excluded from delay scoring · '+ref.reasons.delay.join(', '):
      ref.known<300?'Scored with '+(300-ref.known)+' s of missing reports':'Scored · Complete local reports';
    return '<div class="row"><span>'+time(p,start)+'–'+time(p,start+300)+' · '+scope+'</span>'+
      '<button type="button" data-cycle="0">Full hour</button></div>'+
      '<div class="scroll">'+out.join('')+'</div><p>'+lines.join('<br>')+'</p>'+
      '<p class="muted">Vehicles per five seconds. Upper bars count all entries. Lower bars count completed 60 m traversals at the downstream gate. '+
      'These populations differ. The phase strip uses G, Y, R and grey for unknown. Hover for details.</p>';
  }
  function render(p,bin){
    if(!p.timing)return '';
    return '<div class="row"><h2>Plaza westbound · When did traffic arrive?</h2>'+
      '<button type="button" data-timing>Five-second counts · CSV</button></div>'+
      '<p class="timingKey"><i></i> Measured &nbsp; <b></b> Physical CTM &nbsp; · &nbsp; Nov 24 &nbsp; · &nbsp; America/New_York</p>'+
      (bin?chart(p,bin):overview(p))+
      '<p class="muted">Phase 2 is an assumed through movement. The time remaining before green measures arrival timing. '+
      'A vehicle can still wait after green or leave on a turn. No arrivals here are used as model inputs.</p>';
  }
  function csv(p){
    const hdr='start_utc,start_ny,bin,phase2_assumed_1s_sequence,measured_entries,ctm_entries,measured_completions,ctm_completions';
    const date=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
    return [hdr,...p.timing.samples.map(r=>[at(p,r.t).toISOString(),date.format(at(p,r.t))+' '+time(p,r.t),
      1+Math.floor(r.t/300),r.phase,r.observed,r.entry,r.completed,r.trips].join(','))].join('\r\n')+'\r\n';
  }
  return {attach,render,csv};
})();
if(typeof module!=='undefined')module.exports=PlazaTiming;
