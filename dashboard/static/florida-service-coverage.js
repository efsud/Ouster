/* Read-only full-hour movement coverage, independent of the schedule
 * and map interval selectors. The two model clocks have separate warm-ups. */
'use strict';
const FloridaService=(()=>{
  const directions={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
  const movements=['Through','Left','Right'];
  const bands=['recorded','retained','repeated'];
  const colors=['green','yellow','red','unknown'];
  const check=b=>{if(!b)throw Error('Movement clock archive is inconsistent');};
  const equal=(x,y)=>check(Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<1e-6);
  const sum=xs=>xs.reduce((a,b)=>a+b,0);
  const active=(s,id)=>sum(s.arms.filter(a=>a.modeled).map(a=>
    a.phases.reduce((n,p,j)=>n+Number(p===id&&a.counts[j]>0),0)));

  function verify(packet,dashboard){
    check(packet.version===1&&packet.sites.length===7);
    check(new Date(packet.start*1000).toISOString().slice(0,10)==='2026-11-24');
    if(dashboard)check(packet.start===dashboard.start&&dashboard.simulation===true);
    let windows=0,arms=0,moves=0;
    for(const [i,s] of packet.sites.entries()){
      const selected=s.review.selected,site=dashboard?.sites[i];
      check(Number.isInteger(selected.cycle)&&selected.cycle>=40&&selected.cycle<=360);
      check(s.arms.map(a=>a.code).join('')==='WENS'&&/^[A-Za-z ]+$/.test(s.name));
      if(dashboard)check(site?.name===s.name&&site.cycle===selected.cycle);
      for(const key of bands){
        const rows=s.clocks[key];
        check(rows.length===8);
        for(const [p,b] of rows.entries()){
          check(p+1===b.id&&colors.every(k=>Number.isInteger(b[k])&&b[k]>=0));
          check(sum(colors.map(k=>b[k]))===3600);
          if(site&&key!=='retained'){
            const r=(key==='recorded'?site.original:site.options.hold)[p];
            for(const k of colors)equal(r[k],b[k]);
          }
        }
      }
      const expected=s.clocks.repeated.filter(p=>active(s,p.id)>0);
      check(expected.map(p=>p.id).join()===s.active.join());
      check(selected.noGreen.join()===expected.filter(p=>!p.green).map(p=>p.id).join());
      check(selected.incomplete.join()===expected.filter(p=>p.unknown).map(p=>p.id).join());
      check(Number.isInteger(selected.incompleteSeconds)&&selected.incompleteSeconds>=0&&selected.incompleteSeconds<=selected.cycle);
      check((selected.incompleteSeconds===0)===(selected.incomplete.length===0));
      for(const [j,b] of s.clocks.recorded.entries()){
        const r=s.clocks.retained[j];
        check(r.green>=b.green&&r.red>=b.red&&r.yellow>=b.yellow&&r.unknown<=b.unknown);
      }
      const {counts,parts}=s.review;
      let parent={count:Infinity,disjoint:Infinity};
      for(const k of ['all','eligible','green','complete','seam']){
        const z=counts[k];
        check(Number.isInteger(z.count)&&Number.isInteger(z.disjoint)&&z.count>=z.disjoint&&z.disjoint>=0);
        check(z.count<=parent.count&&z.disjoint<=parent.disjoint);
        check(z.count===sum(Object.values(parts).map(b=>b[k].count)));
        parent=z;
      }
      windows+=counts.all.count;
      for(const a of s.arms){
        const key=i+a.code;
        check(a.counts.length===3&&a.counts.every(x=>Number.isInteger(x)&&x>=0));
        check(a.modeled===(sum(a.counts)>0));
        if(!a.modeled){
          check(key==='2S'&&!a.phases&&!a.retained&&!a.repeated);
          continue;
        }
        arms++;moves+=a.counts.filter(n=>n>0).length;
        check(a.phases.length===3&&a.phases[0]===a.phases[2]);
        if(site)check(a.phases.join()===site.phases[a.code].join());
        for(const k of ['retained','repeated']){
          const r=a[k],m=r.measures;
          for(const field of ['served','arrivals','backlog','entered','offered','heldBySupply','outsideS','trips']){
            check(m[field].length===3&&m[field].every(x=>Number.isFinite(x)&&x>=-1e-6));
          }
          check(m.delaySeconds.length===3&&m.delaySeconds.every(Number.isFinite));
          check(r.initial>=0&&r.capacity>0&&r.meanStock>=0&&r.meanStock<=r.capacity+1e-6&&r.queue>=0&&r.queue<=60+1e-6);
          if(a.external)equal(r.initial+sum(m.arrivals)-sum(m.entered),sum(m.backlog));
          else equal(sum(m.arrivals)+sum(m.backlog)+r.initial,0);
          if(sum(m.trips)>1e-6)equal(r.delay,sum(m.delaySeconds)/sum(m.trips));
          else check(r.delay===null);
          for(const [j,p] of a.phases.entries()){
            check(Number.isInteger(p)&&p>=1&&p<=8);
            equal(m.served[j]+m.heldBySupply[j],m.offered[j]);
            check(m.trips[j]<=m.served[j]+1e-6);
            if(!a.counts[j]||!s.clocks[k][p-1].green)equal(m.served[j],0);
            if(!a.counts[j])equal(m.arrivals[j]+m.entered[j],0);
            equal(m.arrivals[j],a.retained.measures.arrivals[j]);
            if(k==='repeated'&&site){
              const rows=dashboard.timed.reference.bins[key];
              equal(m.served[j],sum(rows.map(b=>b[movements[j].toLowerCase()])));
              equal(sum(m.backlog),rows.at(-1).backlog);
            }
          }
        }
      }
    }
    check(arms===27&&moves===75&&windows===190);
    return packet;
  }
  function rows(site,arm){
    return movements.map((move,j)=>{
      const n=arm.counts[j],p=arm.phases?.[j]??null;
      const clocks=bands.map(k=>p?site.clocks[k][p-1]:null);
      const status=!arm.modeled?'No approach split':!n?'Zero share':
        !clocks[2].green?'No repeating green':'Positive share';
      return {move,n,p,status,clocks,shared:p?active(site,p):null,share:p?n/sum(arm.counts):null,
        retained:arm.retained?.measures.served[j]??null,repeated:arm.repeated?.measures.served[j]??null};
    });
  }
  function csv(packet){
    const fields=['arrivals','entered','served','trips','delaySeconds','backlog','outsideS','offered','heldBySupply'];
    const lines=[['local_date','zone','site','approach','movement','status','classified_tracks','modeled_fraction',
      'assigned_phase','positive_movements_sharing_phase',...bands.flatMap(k=>colors.map(c=>k+'_'+c+'_s')),
      ...['retained','repeated'].flatMap(k=>fields.map(f=>k+'_'+f+(f==='outsideS'||f==='delaySeconds'?'_veh_s':'_veh')))]];
    for(const s of packet.sites)for(const a of s.arms)for(const [j,m] of rows(s,a).entries()){
      lines.push(['2026-11-24','America/New_York',s.name,directions[a.code],m.move,m.status,m.n,m.share,m.p,m.shared,
        ...m.clocks.flatMap(r=>colors.map(c=>r?.[c]??null)),
        ...['retained','repeated'].flatMap(k=>fields.map(f=>
          !a.modeled||(!a.external&&['arrivals','backlog','outsideS'].includes(f))?null:a[k].measures[f][j]))]);
    }
    return lines.map(r=>r.map(x=>x==null?'':String(x)).join(',')).join('\r\n')+'\r\n';
  }
  function review(packet,i,code){
    const s=packet.sites[i],a=s.arms.find(v=>v.code===code);
    const f=x=>x==null?'—':(x>0&&x<.005?'<0.005':x.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}));
    const pair=(x,y)=>f(x)+' → '+f(y);
    const summary=rows(s,a).map(m=>[m.move,m.n,m.p?'P'+m.p:'—',...m.clocks.map(x=>x?x.green+' / '+x.unknown:'—'),pair(m.retained,m.repeated)]);
    let note='No classified movements on this approach. It is absent from both model runs.';
    if(a.modeled){
      const no=rows(s,a).filter(m=>m.status==='No repeating green');
      const b=a.retained,c=a.repeated;
      note=no.length?'The repeated pattern omits green for '+no.map(m=>m.move.toLowerCase()).join(' and ')+'. ':'';
      note+='Delay on completed trips '+pair(b.delay,c.delay)+' s/vehicle. Mean queue '+pair(b.queue,c.queue)+' m. ';
      if(a.external)note+='Waiting outside at hour end '+pair(sum(b.measures.backlog),sum(c.measures.backlog))+' vehicles. ';
      const percent=r=>r.meanStock<r.capacity&&r.meanStock/r.capacity>.99995?'>99.99':f(100*r.meanStock/r.capacity);
      note+='Average occupied storage '+percent(b)+' → '+percent(c)+'%. Values show retained replay → repeating reference.';
    }
    const inventory=packet.sites.map(z=>{
      const {counts,selected}=z.review;
      const list=selected.noGreen.map(p=>'P'+p).join(' and ')||'None';
      const cell=k=>counts[k].count+' / '+counts[k].disjoint;
      return [z.name,z.active.length,cell('eligible'),cell('green'),cell('complete'),list];
    });
    return {title:s.name+' · '+directions[code],summary,note,inventory};
  }
  return {verify,rows,csv,review};
})();
if(typeof module!=='undefined')module.exports=FloridaService;
