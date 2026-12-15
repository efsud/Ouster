'use strict';
// All calculations use the archived map rows. No changes to the gate decisions.
const GateChecks = (() => {
  const metrics = typeof module !== 'undefined' ? require('./florida-gate-metrics.js') : GateMetrics;
  const sum = values => values.reduce((a,b)=>a+b,0);
  const mean = values => values.length ? sum(values)/values.length : null;
  const n = (v,d=2) => Number.isFinite(v) ? v.toFixed(d) : '—';
  const qty = v => v.toLocaleString('en-US');
  const share = (v,total) => total ? n(100*v/total,1)+'%' : '—';

  // A stop-only flag keeps the published count on the original strip. Use
  // the same strip at both lines here to measure intact delay traversals.
  function reach(approach,bin=-1) {
    const mapped = approach.flags.entry || approach.flags.stop;
    const rows = approach[mapped?'road':'legacy'].rows.filter((r,j)=>bin===-1||j===bin);
    const count = key => sum(rows.map(r=>r[key]));
    const entries=count('count'), exits=count('stop'), complete=count('n');
    return {mapped,entries,exits,complete,pct:share(complete,exits),
      pass:exits ? 2*complete>=exits : null, split:mapped&&!approach.flags.entry};
  }

  function errors(rows,metric,mode,equalSite=false) {
    const groups = new Map();
    let count=0;
    for(const row of rows){
      const v=metrics.values(row,metric,mode);
      if(v.delta===null) continue;
      if(!groups.has(row.i))groups.set(row.i,[]);
      groups.get(row.i).push(v);count++;
    }
    const sites=[...groups.values()];
    const avg = fn => equalSite ? mean(sites.map(g=>mean(g.map(fn)))) : mean(sites.flat().map(fn));
    return {count,sites:sites.length,before:avg(v=>Math.abs(v.oldError)),after:avg(v=>Math.abs(v.newError)),
      biasBefore:avg(v=>v.oldError),biasAfter:avg(v=>v.newError)};
  }

  function comparisons(rows,mode,grid,tr){
    const show=(name,metric,select)=>{
      const selected=rows.filter(select);
      const a=errors(selected,metric,mode), b=errors(selected,metric,mode,true);
      const pair=(x,y)=>x===null?'—':n(x)+' → '+n(y);
      return tr([name,a.count,a.sites,pair(a.biasBefore,a.biasAfter),pair(a.before,a.after),pair(b.before,b.after)]);
    };
    return grid(['Whole hour','Pairs','Sites','Signed mean','MAE per bin','MAE per site'],[
      show('EB entries · veh/5 min','count',r=>r.direction==='eastbound'),
      show('WB entries · veh/5 min','count',r=>r.direction==='westbound'),
      show('All delay · s/veh','delay',()=>true),
      show('Delay without input approaches','delay',r=>!r.boundary),
      show('Delay without both end sites','delay',r=>r.i!==0&&r.i!==6),
      show('Delay at Renaissance and Plaza','delay',r=>r.assumed),
      show('Delay at the other five sites','delay',r=>!r.assumed)
    ]);
  }

  async function compatible(checks,report){
    if(checks?.version!==1||!globalThis.crypto?.subtle) return false;
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(report.csv));
    const hash=Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('');
    return checks.comparison===hash && report.geometry.length===7 && report.geometry.every((_,i)=>
      ['eastbound','westbound'].every(d=>checks.approaches?.[i+'-'+d]?.hours?.nov&&checks.approaches[i+'-'+d].hours.dec));
  }

  function localCase(info,gate){
    if(!info||info.gate!==gate)return '';
    if(info.added){
      const a=info.added;
      return 'Cranes Roost · Of '+a.n+' additional sampled entries under the mapped strip, '+a.sample_left+
        ' were classified as left turns, '+a.sample_unknown+' were unclassified and '+a.sample_through+' as through traffic. Speed alone cannot identify a turn.';
    }
    if(info.timing){
      const t=info.timing;
      return 'Cranes Roost · At 13:36:39, changing the clock moved mean delay for '+t.shared+' shared trips from '+n(t.raw)+' to '+n(t.adjusted)+
        ' s/vehicle. The adjusted sample included '+t.more+' more trips averaging '+n(t.newDelay)+' s/vehicle, raising the overall mean to '+n(t.full)+'.';
    }
    if(info.lost){
      const m=info.lost;
      return 'Essex · The mapped strip excluded '+m.n+' apparent left turns, including '+m.complete+' complete trips averaging '+n(m.delay)+
        ' s/vehicle. The mix of turns changes the delay reference.';
    }
    if(info.repeats){
      const [old,road]=info.repeats;
      return 'Boston · Counting every forward crossing adds '+old+' sampled entries on the original strip and '+road+
        ' on the road strip. Repeated crossings cannot explain the large entry difference. Vehicle identity remains uncertain.';
    }
    return '';
  }

  function partition(m){
    return [
      ['No raw point beyond 70 m',m.no_upstream,'#57727e'],
      ['Upstream point without a qualifying crossing',m.beyond,'#d29b4b'],
      ['Raw crossing with a break before the downstream sample',m.pair-m.continuous,'#ba5736'],
      ['Raw crossing with continuous same-class observations',m.continuous,'#147767']
    ];
  }

  const range=([a,b])=>a===b?qty(a):qty(a)+'–'+qty(b);

  function overlapText(row){
    if(!row.continuous)return 'There were no continuous raw crossings in this selection.';
    const [lo,hi]=row.unlisted;
    const shared=range([row.continuous-hi,row.continuous-lo]);
    return 'Among '+qty(row.continuous)+' continuous raw '+(row.continuous===1?'crossing':'crossings')+
      ', the sampled entry list already includes '+shared+' local '+(shared==='1'?'ID':'IDs')+
      '. The number absent from that list is '+range(row.unlisted)+'. These bounds cannot establish additional vehicles or delay.';
  }

  function overlapTable(evidence,bin,slot,grid,tr){
    const $=id=>document.getElementById(id);
    const row=bin<0?evidence.hour:evidence.bins[bin];
    $('overlapFinding').textContent=overlapText(row);
    $('overlapTiming').textContent='The sample timing check flagged '+range(row.timedContinuous)+' of the '+
      qty(row.continuous)+' continuous cases. Of '+qty(row.absent)+' incomplete cases without a raw point beyond 70 m, '+
      qty(row.absentNoPrior)+' also had no earlier sample under the same local ID.';
    const renderRow=(label,v,active=false)=>tr([label,qty(v.incomplete),qty(v.absent),qty(v.continuous),
      range(v.unlisted),range(v.timedContinuous),range(v.timedUnlisted)],active?'current':'');
    const rows=[renderRow('Whole hour',evidence.hour,bin<0)];
    if(bin>=0)rows.push(renderRow(slot+(row.flagged?' · flagged':' · unflagged'),row,true));
    for(const [k,label] of [['through','Through'],['other','Other movements'],['unknown','Unclassified']]){
      if(evidence.movement[k])rows.push(renderRow(label+' · hour',evidence.movement[k]));
    }
    for(const key of ['clear','flagged']){
      const v=evidence.groups[key];
      if(v)rows.push(renderRow((key==='clear'?'Unflagged':'Flagged')+' intervals · '+v.nBins,v));
    }
    const labels=['Group','Incomplete','No point beyond 70 m','Continuous','Continuous, absent from entries',
      'Continuous with timing flag','Absent and continuous with timing flag'];
    $('overlapTable').innerHTML=grid(labels,rows);
    for(const row of $('overlapTable').querySelectorAll('tbody tr')){
      [...row.cells].forEach((cell,i)=>{cell.dataset.label=labels[i];});
    }
  }

  const factorText=v=>v?(v[0]/v[1]).toFixed(4):'—';
  function factorVerdict(r){
    if(r.status==='unsupported')return 'Insufficient data';
    if(r.status==='zero-entry conflict')return 'Zero-entry conflict';
    if(r.status==='incompatible')return 'No common factor';
    return r.unity?'Includes 1':'Possible, excludes 1';
  }
  function factorEvidence(r,cap){
    const local=seconds=>new Date(seconds*1000).toLocaleTimeString('en-GB',{
      timeZone:'America/New_York',hourCycle:'h23'});
    const window=w=>{
      const day=w.period==='nov'?'Nov 24':'Nov 13';
      return day+' '+local(w.origin+300*(w.first-1))+'–'+local(w.origin+300*w.last)+
        ' had '+qty(w.entries)+' entries and '+qty(w.downstream)+' downstream crossings.';
    };
    if(r.status==='unsupported')return 'Each selected period needs at least one usable interval.';
    if(r.zero)return window(r.zero)+' Downstream crossings exceed storage even with no entries to scale.';
    if(!r.upper)return 'No entries were recorded in usable windows. Storage alone can cover the downstream totals.';
    const low=r.left?window(r.left)+' The factor must be at least ('+r.left.downstream+' − '+
      n(cap,1)+') / '+r.left.entries+' ≈ '+factorText(r.lower)+'.':'The factor must be nonnegative.';
    const high=(r.left&&r.left.period===r.right.period&&r.left.first===r.right.first&&
      r.left.last===r.right.last?'In that window, it':window(r.right)+' The factor')+
      ' can be at most ('+r.right.downstream+' + '+n(cap,1)+') / '+r.right.entries+
      ' ≈ '+factorText(r.upper)+'.';
    return low+' '+high;
  }

  function storageSensitivity(r,cap){
    const test=r?.storageTest;
    if(!test||!Array.isArray(test.minimum)||test.minimum.length!==2||
       !['compatible','incompatible','zero-entry conflict'].includes(r.status)||
       !Number.isFinite(cap)||!Number.isFinite(test.extra))return '';
    const [num,den]=test.minimum;
    const base=Math.round(10*cap),extra=Math.round(10*test.extra);
    if(!Number.isSafeInteger(num)||!Number.isSafeInteger(den)||num<0||den<1||
       !Number.isSafeInteger(test.unchanged)||test.unchanged*den<num||
       base<0||extra!==base+87||test.possible!==(10*num<=extra*den)||
       (r.status==='compatible')!==(10*num<=base*den)||r.unity!==(10*test.unchanged<=base))return '';
    const verdict=test.possible?'enough to allow a constant factor':'still too little for a constant factor';
    return 'For the selected period, unchanged counts need space for '+qty(test.unchanged)+
      ' vehicle equivalents. With one fixed percentage adjustment to entries, the minimum is about '+n(num/den)+
      '. A hypothetical extra 60 m lane would increase storage to '+n(test.extra,1)+', '+verdict+'.';
  }
  function influenceText(r){
    const v=r.influence;
    if(!v||!r.storageTest||r.status!=='incompatible'||
       ![v.usable,v.unsupported,v.current,v.extra].every(x=>Number.isSafeInteger(x)&&x>=0)||
       v.usable+v.unsupported!==r.bins||v.usable===0||v.current>v.usable||v.extra>v.current)return '';
    const names={am:'Nov 13 morning',pm:'Nov 13 afternoon',nov:'Nov 24'};
    const keys=Object.keys(names);
    if(!keys.every(k=>Array.isArray(v.periods?.[k])&&v.periods[k].length===2&&
      v.periods[k].every(s=>s==='possible'||s==='conflict')))return '';
    const exceptions=keys.filter(k=>v.periods[k][0]==='possible').map(k=>names[k]);
    const missing=v.unsupported?' Another '+v.unsupported+' omissions leave insufficient data.':'';
    return ' Removing one five-minute interval at a time, the conflict remains in '+v.current+
      ' of '+v.usable+' checks at current storage and '+v.extra+' of '+v.usable+' with the extra lane.'+
      missing+' At current storage,'+(exceptions.length?' omitting '+exceptions.join(' or ')+
      ' makes a common factor possible.':' the conflict persists whichever single recording is omitted.');
  }
  function factorView(data,cap,periods,guard,grid,tr){
    const $=id=>document.getElementById(id);
    $('gateProportion').hidden=!data;
    if(!data)return;
    const rows=guard?data.guard:data.timing;
    const common=rows.all;
    $('factorPlace').textContent=$('place').textContent+' · '+(guard?'Extra exclusions on':'Timing exclusions only');
    const unit=' The 60 m segment holds '+n(cap,1)+' vehicle equivalents under the modeled lane and density assumptions.';
    $('factorFinding').textContent=(common.status==='unsupported'?'Some periods have no usable interval.':
      common.status==='compatible'?'A common factor is mathematically possible. This cannot establish a calibration.':
      'No single percentage change to the entry counts reconciles all three periods.')+unit;
    const head=['Period','5 min bins','Windows tested','Minimum factor','Maximum factor','Result'];
    const labels=[...periods,['all','All three periods']];
    const last=$('factorTable').querySelector('button[aria-pressed="true"]')?.dataset.factor;
    $('factorTable').innerHTML=grid(head,labels.map(([key,label])=>{
      const item=rows[key],active=item.status!=='unsupported'&&!item.zero;
      return tr(['<button data-factor="'+key+'">'+label+'</button>',item.bins,item.windows,
        active?factorText(item.lower):'—',active?(item.upper?factorText(item.upper):'Unbounded'):'—',factorVerdict(item)]);
    }));
    const lines=[...$('factorTable').querySelectorAll('tbody tr')];
    const pick=key=>{
      for(const line of lines){
        const btn=line.querySelector('button'),current=btn.dataset.factor===key;
        line.classList.toggle('current',current);btn.setAttribute('aria-pressed',current);
      }
      $('factorEvidence').textContent=factorEvidence(rows[key],cap);
      const note=$('factorStorage');
      if(note){
        const limit=storageSensitivity(rows[key],cap);
        note.textContent=limit+(limit&&key==='all'?influenceText(rows[key]):'');
        note.hidden=!note.textContent;
      }
    };
    for(const line of lines){
      [...line.cells].forEach((cell,i)=>{cell.dataset.label=head[i];});
      const btn=line.querySelector('button');
      btn.onclick=()=>pick(btn.dataset.factor);
    }
    pick(labels.some(([key])=>key===last)?last:'all');
  }

  function peakView(peaks,grid,tr,proportion,capacity){
    const $=id=>document.getElementById(id);
    $('peakStorage').hidden=!peaks;
    $('gateProportion').hidden=true;
    $('equalWindows').hidden=!peaks?.timing?.nov?.windows;
    if(!peaks)return;
    const periods=[['am','Nov 13 · 07–09'],['pm','Nov 13 · 16–18'],['nov','Nov 24 · 13:16:39–14:16:39']];
    const labels=['Period','Intervals','70 m → 10 m','Excess at 10 m','Excess at 70 m','Total per 5 min'];
    $('peakStoragePlace').textContent=$('place').textContent+' · Vehicle equivalents beyond modeled storage';
    const draw=()=>{
      const selection=peaks[$('peakGuard').checked?'guard':'timing'];
      factorView(proportion,capacity,periods,$('peakGuard').checked,grid,tr);
      $('peakStorageTable').innerHTML=grid(labels,periods.map(([key,title])=>{
        const r=selection[key];
        return tr([title,r.bins+' / '+r.available,r.bins?qty(r.entries)+' → '+qty(r.downstream):'—',
          n(r.downstream_excess,1),n(r.entry_excess,1),n(r.per_bin)]);
      }));
      if(!$('equalWindows').hidden){
        const width=$('windowMinutes').value,side=$('windowGate').value;
        const head=['Period','Starts with excess','Disjoint with excess','Median excess','Largest excess','Storage needed'];
        $('windowPlace').textContent=$('place').textContent+' · '+width+' minutes · '+
          ($('peakGuard').checked?'Extra exclusions on':'Timing exclusions only');
        $('windowTable').innerHTML=grid(head,periods.map(([key,title])=>{
          const w=selection[key].windows[width],a=w[side];
          if(!w.starts)return tr([title,'No windows','—','—','—','—']);
          return tr([title,a.positive+' of '+w.starts,a.disjoint+' of '+w.disjoint,
            n(a.median,2),n(a.max,1),n(w.storage,1)]);
        }));
        for(const row of $('windowTable').querySelectorAll('tbody tr')){
          [...row.cells].forEach((cell,i)=>{cell.dataset.label=head[i];});
        }
      }
      for(const row of $('peakStorageTable').querySelectorAll('tbody tr')){
        [...row.cells].forEach((cell,i)=>{cell.dataset.label=labels[i];});
      }
    };
    for(const id of ['peakGuard','windowMinutes','windowGate'])$(id).onchange=draw;
    draw();
  }

  function storageView(s,bin,stamp,grid,tr){
    const $=id=>document.getElementById(id);
    $('gateStorage').hidden=!s;
    peakView(s?.peaks,grid,tr,s?.proportion,s?.capacity);
    if(!s)return;
    const titles=['November 24','Intervals','Sampled','Frame pairs','Flexible totals','Storage needed'];
    const variants=[['Full hour',s.all],['Visibility and timing checks',s.screened],['Also exclude clock corrections',s.strict]];
    $('storageTable').innerHTML=grid(titles,variants.map(([label,z])=>tr([label,z.kept.length+' / 12',
      n(z.sampled,1),n(z.pairs,1),n(z.envelope,1),n(z.required,1)])));
    for(const row of $('storageTable').querySelectorAll('tbody tr')){
      [...row.cells].forEach((cell,i)=>{cell.dataset.label=titles[i];});
    }
    const z=s.strict;
    const finding=!z.kept.length?'No intervals passed all checks.':
      z.envelope>0?'Even with flexible gate totals, the strict selection leaves at least '+n(z.envelope,1)+
        ' vehicle equivalents unexplained by storage.':
      'With flexible gate totals, storage could account for the strict selection. This cannot establish count accuracy.';
    $('storageFinding').textContent=$('place').textContent+' · The modeled 60 m segment holds '+n(s.capacity,1)+' vehicle equivalents. '+finding;
    $('storageBins').innerHTML=s.bins.map((v,j)=>{
      const state=s.strict.kept.includes(j+1)?'strict':s.screened.kept.includes(j+1)?'corrected':'excluded';
      return '<button type="button" class="'+state+'" aria-pressed="'+(bin===j)+'" data-stock="'+j+
        '" aria-label="'+stamp(j)+' · '+state+'">'+stamp(j)+'</button>';
    }).join('');
    const describe=()=>{
      const [e,x,pe,px]=s.bins[bin];
      const lo=Math.min(x,px)-Math.max(e,pe),hi=Math.max(x,px)-Math.min(e,pe);
      const one=Math.max(0,lo-s.capacity,-hi-s.capacity);
      return stamp(bin)+' · Sampled entries and exits '+e+' → '+x+'. Frame pairs '+pe+' → '+px+
        '. Flexible exit minus entry range '+lo+' to '+hi+'. With any starting stock, this interval alone leaves at least '+
        n(one,1)+' unexplained. '+(z.kept.includes(bin+1)?'Included in all rows.':s.screened.kept.includes(bin+1)?
          'Excluded from the last row because of a clock correction.':'Only the full hour includes this interval.');
    };
    $('storageSelected').textContent=bin<0?'Choose a five-minute start to see both sets of counts.':describe();
  }

  function render({checks,day,period,idx,dir,bin,mode,gate,time,grid,tr}){
    const $=id=>document.getElementById(id);
    const nov=day==='nov', date=nov?'Nov 24':'Dec 10', slot=bin<0?'whole hour':time(period.start+bin*300);
    const record=checks?.approaches[idx+'-'+dir], hour=record?.hours[day];
    const a=period.sites[idx].directions[dir], v=reach(a,bin);
    const gateInfo=record?.gates[gate];
    storageView(nov&&record?.storage,bin,j=>time(period.start+j*300),grid,tr);
    $('reachTitle').textContent='Observed paths · '+date+' · '+slot;
    $('reachNumbers').innerHTML=[['At 70 m',qty(v.entries)],['At 10 m',qty(v.exits)],['Both gates',qty(v.complete)],['Complete share',v.pct]]
      .map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('');
    $('reachMeter').style.width=(v.exits?100*v.complete/v.exits:0)+'%';
    $('reachMeter').style.background=v.pass?'#117b70':'#b94725';
    const strip=v.mapped?'mapped road':'original sensor';
    $('reachText').textContent='Of '+qty(v.exits)+' downstream crossings, '+qty(v.complete)+' had an intact entry on the '+strip+
      ' strip. Trips are grouped by exit time. '+(v.split?'The count chart keeps the original strip. ':'')+
      (hour&&bin<0?hour.visible+' of 12 bins met the 50% visibility check. ':'')+
      (bin>=0?'Entries and exits may fall in different bins. ':'')+'Clock and signal checks apply separately.';
    $('reachContext').hidden=!hour||bin>=0;
    if(hour&&bin<0){
      const access=hour.near===null?'Access outside the mapped corridor is unknown.':
        hour.near+' mapped access '+(hour.near===1?'point overlaps':'points overlap')+' this area within the mapping allowance.';
      $('reachContext').textContent='The downstream count minus entries is '+qty(v.exits-v.entries)+
        '. The modeled segment holds '+n(hour.capacity,1)+' vehicles. '+access+
        ' Side movements, incomplete detection and uncertain geometry can all affect the difference.';
    }
    const missing=nov?(bin<0?record?.missing:record?.missing?.bins?.[bin]):null;
    $('overlap').hidden=true;
    $('reachMissing').hidden=!missing;
    $('reachSplit').hidden=!missing||missing.pair===undefined||!missing.incomplete;
    if(missing){
      const span=dir==='westbound'?'up to the downstream crossing':'anywhere in the hour';
      const extra=missing.shorter?'Moving the entry to 50 or 30 m gives '+qty(missing.shorter[0])+' or '+qty(missing.shorter[1])+
        ' complete paths. These shorter paths cannot replace a 60 m delay.':'A vehicle can change IDs or enter locally.';
      $('reachMissing').textContent=missing.incomplete?'For '+qty(missing.no_upstream)+' of '+qty(missing.incomplete)+
        ' incomplete tracks, no raw vehicle point under the same local ID and session lay beyond 70 m '+span+'. '+extra:
        'Every downstream crossing in this interval had an intact observed entry.';
      if(!$('reachSplit').hidden){
        if(record?.overlap){
          overlapTable(record.overlap,bin,slot,grid,tr);
          $('overlap').hidden=false;
        }
        const parts=partition(missing);
        $('reachSegments').innerHTML=parts.map(([label,count,color])=>
          '<span style="background:'+color+';width:'+100*count/missing.incomplete+'%" title="'+label+' · '+qty(count)+'"></span>').join('');
        $('reachKeys').innerHTML=parts.map(([label,count,color])=>
          '<div><i style="background:'+color+'"></i>'+label+' <b>'+qty(count)+'</b></div>').join('');
        $('reachOverlap').textContent=qty(missing.shared)+' of the '+qty(missing.incomplete)+
          ' incomplete downstream IDs also appear at the sampled entry somewhere in the hour. Counts can overlap. No crossings or delays have been added.';
      }
    }
    $('sampling').hidden=!(nov&&gateInfo);
    if(nov&&gateInfo){
      const note=localCase(checks.cases?.[idx+'-'+dir],gate);
      $('localCase').hidden=!note;
      $('localCase').textContent=note;
      const c=gateInfo;
      $('samplingLabel').textContent='Sampling and clock checks · Nov 24 · '+gate+' m · whole hour';
      $('samplingText').textContent='At the mapped gate, adjacent raw frames gave '+qty(c.direct)+' crossings and half-second samples gave '+qty(c.half)+
        ' before rounding. '+qty(c.direct_only)+' appeared only in raw pairs and '+qty(c.half_only)+' only in samples. Of the raw-only cases, '+
        c.no_sample_bracket+' lacked a pair of sampled points around the line. '+c.short_pre_visibility+' of those had under half a second of continuous visibility before crossing.';
      $('clockText').textContent='On the '+(c.road?'mapped':'original')+' strip, the receipt clock gave '+qty(c.unadjusted)+' events and the adjusted clock gave '+
        qty(c.corrected)+'. '+qty(c.corrected_exposed_brackets)+' adjusted crossing brackets touched a sensor time break. '+
        (c.six_supported?'Both clipping shares reached 2% in '+c.six_passes+' of '+c.six_supported+' supported six-bin subsets. ':'')+
        'These checks do not establish absolute clock alignment.';
    }
    $('continuous').hidden=!gateInfo;
    if(gateInfo){
      $('continuousTable').innerHTML=grid(['Peak','Outside strip / continuous','Share','Bins with paths','Small clock step / gaps'],
        ['am','pm'].map(p=>{
          const r=gateInfo.peaks[p];
          return tr([p.toUpperCase(),qty(r.clean_clipped)+' / '+qty(r.clean),share(r.clean_clipped,r.clean),
            r.bins_clean+' of 24',r.sensor_continuous+' / '+(r.sensor_continuous+r.sensor_break+r.edge)]);
        }));
    }
    const trace=nov&&mode==='demand'&&dir==='westbound'&&checks?.trace;
    $('signalTrace').hidden=!trace;
    if(trace){
      const essex=period.rows.filter(r=>r.i===3&&r.direction==='westbound'&&[2,3].includes(r.bin));
      $('traceRows').innerHTML=grid(['Essex WB · local start','Observed trips','Observed delay','CTM delay before → after','CTM exits after','Link storage used after'],
        essex.map(r=>tr(['<button data-trace="'+r.bin+'">'+time(r.start)+'</button>',r.revised.n,n(r.revised.delay),
          n(r.baseline.delay)+' → '+n(r.boston.delay),n(r.boston.trips),n(trace[r.bin-1].linkPct,1)+'%'],idx===3&&bin+1===r.bin?'focus':'')));
      const headers=[...$('traceRows').querySelectorAll('th')].map(x=>x.textContent);
      for(const row of $('traceRows').querySelectorAll('tbody tr')){
        [...row.cells].forEach((cell,i)=>{cell.dataset.label=headers[i];});
      }
    }
  }
  return {reach,errors,comparisons,render,compatible,localCase,partition,overlapText,factorVerdict,factorEvidence,storageSensitivity,influenceText};
})();
if(typeof module!=='undefined')module.exports=GateChecks;
