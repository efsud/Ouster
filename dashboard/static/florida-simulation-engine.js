/* Deterministic, one-second, finite-storage CTM for the Florida timing study.
 * Shared by the dashboard worker and offline scenario tests. All flows are vehicles/step.
 */
'use strict';
const FloridaSimulation = (() => {
  const seconds = 3600, warmup = 600, wave = 4.5, jam = 0.145, floorGreen = 15;
  const turns = ['shared', 'left', 'right'];
  const sum = values => values.reduce((a,b) => a+b, 0);
  const quotient = (a,b) => b > 0 ? a/b : null;
  const mod = (a,b) => ((a%b)+b)%b;
  const expand = runs => runs.flatMap(([n,state]) => Array(n).fill(state));

  function limits(site) {
    const p = site.template;
    return {min:-Math.max(0,p.runs[p.main][0]-floorGreen),max:Math.max(0,p.runs[p.side][0]-floorGreen)};
  }
  function clock(site, offset=0, split=0, replay=false) {
    const p=site.template, range=limits(site);
    if (!Number.isInteger(offset) || Math.abs(offset)>p.cycle || !Number.isInteger(split) ||
        split<range.min || split>range.max) throw Error(site.name+' timing edit exceeds its cycle or transferable green.');
    const schedule = expand(p.runs.map(([n,s],i) => [n+(i===p.main?split:0)-(i===p.side?split:0),s]));
    if (schedule.length!==p.cycle) throw Error('Green transfer changed cycle length');
    const recorded = replay ? expand(site.replay) : null;
    if (recorded && recorded.length!==seconds) throw Error('Recorded clock does not span one hour');
    return t => recorded && t>=0 ? recorded[t] : schedule[mod(t-p.anchor-offset,p.cycle)];
  }

  function network(input, physics=input.physics??{}) {
    const capacity=physics.arterialCapacityVph;
    const eastOnly=physics.eastOnly===true;
    if(eastOnly && !(physics.referenceCapacityVph>0 && Number.isFinite(physics.referenceCapacityVph)))
      throw Error('Directional run requires the frozen westbound capacity');
    if(capacity!==undefined && (!Number.isFinite(capacity) || capacity<=0))
      throw Error('A fitted capacity must be positive and finite');
    const cells=[], approaches=[], byKey=new Map(), edges=[], sources=[];
    function section(a, length, lanes, group, inside, start) {
      // Keep free speed and jam density fixed. Infer the backward-wave speed
      // from the fitted per-lane capacity of the triangular diagram.
      const fitted=eastOnly&&a.arm==='E'?physics.referenceCapacityVph:capacity;
      const q=a.main && fitted!==undefined ? fitted/3600 : null;
      if(q!==null && q>=jam*a.speed)throw Error('Capacity exceeds the free-flow branch');
      const w=q===null ? wave : q/(jam-q/a.speed);
      const count=Math.max(1,Math.floor(length/Math.max(15,a.speed,w))), dx=length/count;
      if (dx<Math.max(a.speed,w)) throw Error('Cell is shorter than the one-second CFL distance');
      const ids=[];
      for(let j=0;j<count;j++){
        const id=cells.length;
        cells.push({id,approach:a.key,group,inside,start:start+j*dx,end:start+(j+1)*dx,
          dx,lanes,speed:a.speed,wave:w,capacity:a.speed*w*jam*lanes/(a.speed+w),storage:dx*lanes*jam});
        ids.push(id);
      }
      return ids;
    }
    function add(from,to,m,options={}) { edges.push({from,to,m,weight:1,...options}); }
    input.sites.forEach((site,i)=>{
      for(const [arm,spec] of Object.entries(site.approaches)){
        const main='WE'.includes(arm), total=sum(spec.turnCounts);
        if (!total || spec.rate.some(v=>v==null)) {
          if (main) throw Error(site.name+' lacks a supported arterial turn or demand profile.');
          continue;
        }
        const a={...spec,key:i+arm,i,arm,main,mix:spec.turnCounts.map(v=>v/total),groupsByMove:[],stop:[],inside:[]};
        a.index=approaches.length;approaches.push(a);byKey.set(a.key,a);
        const head=a.length-60;
        // Inventory lanes apply to the link only. Keep the final 60 m turn pockets.
        const linkLanes=physics.inventoryLinks && a.main && a.linkLanes!=null ? a.linkLanes : a.groups.shared;
        if(!Number.isInteger(linkLanes)||linkLanes<1)throw Error('Invalid lane inventory');
        const upstream=head>0?section(a,head,linkLanes,'link',false,-10-a.length):[];
        const groups={};
        for(const [group,lanes] of Object.entries(a.groups)){
          groups[group]=section(a,60,lanes,group,true,-70);
          a.inside.push(...groups[group]);
        }
        for(let m=0;m<3;m++){
          const chain=groups[turns[m]] || groups.shared;
          a.groupsByMove[m]=chain;
          for(let j=1;j<upstream.length;j++)add(upstream[j-1],upstream[j],m);
          if(upstream.length)add(upstream.at(-1),chain[0],m,{enter:a.index});
          for(let j=1;j<chain.length;j++)add(chain[j-1],chain[j],m);
          a.stop[m]=chain.at(-1);
        }
        a.head=a.mix.map((_,m)=>upstream[0]??a.groupsByMove[m][0]);
        a.direct=!upstream.length;
        a.external=!main||(i===0&&arm==='W')||(i===input.sites.length-1&&arm==='E');
      }
    });
    for(const a of approaches){
      for(let m=0;m<3;m++){
        const dest=a.destinations[m];
        const downstream=dest==='E'?byKey.get((a.i+1)+'W'):dest==='W'?byKey.get((a.i-1)+'E'):null;
        const opt={leave:a.index,phase:a.phases[m],site:a.i};
        if(downstream){
          downstream.mix.forEach((weight,newMove)=>{
            if(weight>0)add(a.stop[m],downstream.head[newMove],m,{...opt,weight,newMove,enter:downstream.direct?downstream.index:undefined});
          });
        }else add(a.stop[m],-1,m,opt);
        if(a.external && a.mix[m]>0){
          const id=sources.length;
          sources.push({a,m});
          add(-1,a.head[m],m,{source:id,enter:a.direct?a.index:undefined});
        }
      }
    }
    return {cells,approaches,edges,sources};
  }

  function metrics(){
    return {volume:0, delay:0, trips:0, slow:0, greenArr:0, arrivals:0, fails:0, cycles:0,
      queuedExits:0,laneGreen:0,queue:[],unclassified:0};
  }
  function summarize(rows){
    const z=metrics();
    for(const r of rows)for(const k of Object.keys(z)){
      if(k==='queue')z.queue.push(...r.queue);else z[k]+=r[k];
    }
    z.queue.sort((a,b)=>a-b);
    const i=.95*(z.queue.length-1),lo=Math.floor(i),hi=Math.ceil(i);
    return {volume:rows.length?z.volume:null,control:quotient(z.delay,z.trips),
      stopped:quotient(z.slow,z.trips),queue:z.queue.length?z.queue[lo]+(z.queue[hi]-z.queue[lo])*(i-lo):null,
      upstreamAog:quotient(100*z.greenArr,z.arrivals),split:quotient(100*z.fails,z.cycles),
      discharge:quotient(3600*z.queuedExits,z.laneGreen),eligibleTrips:z.trips,arrivals:z.arrivals,
      cycles:z.cycles,queueSamples:z.queue.length,unknownProjected:z.unclassified,approaches:rows.length};
  }

  function simulate(input,edits={},mode='baseline',options={}){
    const {cells,edges,approaches,sources}=network(input,options.physics);
    // Optional arterial discharge hypotheses. Defaults preserve the reference replay.
    const {laneRelease=0,startupSeconds=0,eastOnly=false}=options.physics??input.physics??{};
    if(!Number.isFinite(laneRelease)||laneRelease<0||laneRelease>1||
       !Number.isInteger(startupSeconds)||startupSeconds<0||startupSeconds>4)
      throw Error('Invalid shared-lane release or startup time');
    const signalCells=[];
    if(laneRelease||startupSeconds)for(const a of approaches.filter(a=>a.main && (!eastOnly||a.arm==='W'))){
      for(const id of new Set(a.stop)){
        const moves=[0,1,2].filter(m=>a.stop[m]===id);
        signalCells.push({a,id,moves,prior:['?','?','?'],wait:[0,0,0]});
      }
    }
    const firstBin=options.firstBin??0,lastBin=options.endBin??12;
    if(!Number.isInteger(firstBin)||!Number.isInteger(lastBin)||firstBin<0||lastBin>12||lastBin<=firstBin)throw Error('Invalid replay interval');
    const begin=firstBin*300,end=lastBin*300;
    // Relocate a measurement to an existing cell interface. Vehicle fluxes, storage and signals are identical.
    const gate=options.measurementGate;
    if(gate){
      const a=approaches.find(a=>a.key===gate.approach);
      if(!a?.main || !(gate.upstreamMetres>10 && gate.upstreamMetres<70))throw Error('Invalid inner arterial gate');
      const target=-gate.upstreamMetres;
      const starts=a.groupsByMove.map(group=>group.find(id=>Math.abs(cells[id].start-target)<1e-7));
      if(starts.some(id=>id===undefined))throw Error('Gate must coincide with a cell boundary on every movement');
      for(const e of edges){
        if(e.enter===a.index)delete e.enter;
        if(e.from>=0 && cells[e.from].approach===a.key && e.to===starts[e.m])e.enter=a.index;
      }
      a.measurementLength=gate.upstreamMetres-10;
    }
    const fixed=input.sites.map(site=>clock(site));
    const active=input.sites.map(site=>{
      const edit=edits[site.id]||{};
      return clock(site,['offset','both'].includes(mode)?edit.offset??0:0,
        ['split','both'].includes(mode)?edit.split??0:0,mode==='replay');
    });
    const n=new Float64Array(cells.length*3),dn=n.slice(),total=new Float64Array(cells.length);
    const send=total.slice(),receive=total.slice(),requests=total.slice(),scale=total.slice();
    const released=new Float64Array(3*cells.length);
    const demand=new Float64Array(edges.length),reservoir=new Float64Array(sources.length);
    // First moments travel with the same share of tagged vehicles as each cell flux.
    // Only cohorts entering the 60 m footprint during this hour qualify.
    const tagged=n.slice(),age=n.slice(),slow=n.slice();
    const tagDelta=n.slice(),ageDelta=n.slice(),slowDelta=n.slice();
    const entries=approaches.map(()=>new Float64Array(3)), exits=approaches.map(()=>new Float64Array(3));
    const stats=approaches.map(metrics), lastGreenEnd=approaches.map(()=>null), previous=approaches.map(()=>'?');
    let arrived=0,left=0,error=0,initial=0,measurementInput=0,measurementExit=0;
    const fiveMinute={};
    if(options.fiveMinute){
      for(const a of approaches.filter(a=>a.main)){
        fiveMinute[a.key]=Array.from({length:12},()=>({count:0,trips:0,delaySeconds:0}));
      }
    }
    // Integrate beginning-of-step vehicle stock over each measured five minutes.
    const density=options.cellDensity ? Array.from({length:12},()=>Array(cells.length).fill(0)) : null;
    let colors=[];
    for(let t=begin-warmup;t<end;t++){
      if(t===begin){initial=sum(n)+sum(reservoir);measurementInput=arrived;measurementExit=left;}
      const clocks=t<begin?fixed:active;
      colors=clocks.map(f=>f(t));
      dn.fill(0);requests.fill(0);tagDelta.fill(0);ageDelta.fill(0);slowDelta.fill(0);
      for(let i=0;i<approaches.length;i++){entries[i].fill(0);exits[i].fill(0);}
      const densityBin=density && t>=begin ? density[Math.floor(t/300)] : null;
      for(const c of cells){
        const i=c.id;total[i]=n[3*i]+n[3*i+1]+n[3*i+2];
        if(densityBin)densityBin[i]+=total[i];
        if(c.inside && t>=begin){
          const low=total[i]>0 && c.wave*(c.storage-total[i])/total[i]<=2.5;
          for(let k=3*i;k<3*i+3;k++){age[k]+=tagged[k];if(low)slow[k]+=tagged[k];}
        }
        send[i]=Math.min(c.speed*total[i]/c.dx,c.capacity);
        receive[i]=Math.max(0,Math.min(c.capacity,c.wave*(c.storage-total[i])/c.dx));
      }
      for(const [j,{a,m}] of sources.entries()){
        const v=a.rate[Math.max(firstBin,Math.floor(t/300))]*a.mix[m];
        reservoir[j]+=v; arrived+=v;
      }
      // Partial blocking at a multi-lane stop cell. Green movements may use
      // some unused sending capacity, capped by their own stock and free speed.
      // The receiving constraints and route weights still apply downstream.
      for(const {a,id,moves,prior,wait} of signalCells){
        let active=0;
        for(const m of moves){
          const color=colors[a.i][a.phases[m]-1];
          if(color==='G' && (prior[m]==='R'||prior[m]==='Y'))wait[m]=startupSeconds;
          if(color!=='G')wait[m]=0;
          const k=3*id+m;
          released[k]=color==='G' && !wait[m]?n[k]:0;
          active+=released[k];
          if(wait[m])wait[m]--;
          prior[m]=color;
        }
        if(active>0){
          const c=cells[id],proportional=send[id]/total[id];
          const independent=Math.min(c.speed/c.dx,send[id]/active);
          const share=c.lanes>1?laneRelease:0;
          const rate=proportional+share*(independent-proportional);
          for(const m of moves)released[3*id+m]*=rate;
        }
      }
      for(let j=0;j<edges.length;j++){
        const e=edges[j],i=e.from;

        let v=i<0?reservoir[e.source]:total[i]>0?send[i]*n[3*i+e.m]/total[i]*e.weight:0;
        if(signalCells.length && e.leave!==undefined && approaches[e.leave].main && (!eastOnly||approaches[e.leave].arm==='W'))
          v=released[3*i+e.m]*e.weight;
        if(e.phase && colors[e.site][e.phase-1]!=='G')v=0;
        demand[j]=v;if(e.to>=0)requests[e.to]+=v;
      }
      for(let i=0;i<cells.length;i++)scale[i]=requests[i]>0?Math.min(1,receive[i]/requests[i]):1;
      for(let j=0;j<edges.length;j++){
        const e=edges[j],v=demand[j]*(e.to<0?1:scale[e.to]),m=e.newMove??e.m;
        if(e.from<0)reservoir[e.source]-=v;else dn[3*e.from+e.m]-=v;
        if(e.to<0)left+=v;else dn[3*e.to+m]+=v;
        const src=3*e.from+e.m,dst=3*e.to+m;
        if(e.from>=0 && cells[e.from].inside && v>0){
          const fraction=v/n[src], cohort=tagged[src]*fraction, travel=age[src]*fraction, crawl=slow[src]*fraction;
          tagDelta[src]-=cohort;ageDelta[src]-=travel;slowDelta[src]-=crawl;
          if(e.leave!==undefined){
            const a=approaches[e.leave],r=stats[e.leave],delaySeconds=travel-cohort*(a.measurementLength??60)/a.speed;
            r.trips+=cohort;r.delay+=delaySeconds;r.slow+=crawl;
            if(options.fiveMinute && a.main && t>=begin){
              const bin=fiveMinute[a.key][Math.floor(t/300)];
              bin.trips+=cohort;bin.delaySeconds+=delaySeconds;
            }
          }else{
            tagDelta[dst]+=cohort;ageDelta[dst]+=travel;slowDelta[dst]+=crawl;
          }
        }
        if(e.enter!==undefined){entries[e.enter][m]+=v;if(t>=begin)tagDelta[dst]+=v;}
        if(e.leave!==undefined)exits[e.leave][e.m]+=v;
      }
      for(const a of approaches){
        const i=a.index,r=stats[i],color=colors[a.i][a.phases[0]-1], entry=entries[i];
        if(t<begin)continue;
        const count=sum(entry);
        r.volume+=count;
        if(options.fiveMinute && a.main)fiveMinute[a.key][Math.floor(t/300)].count+=count;
        const expected=t+1+(a.measurementLength??60)/a.speed;
        if(expected<end){
          const projected=clocks[a.i](Math.floor(expected))[a.phases[0]-1];
          if(projected!=='?'){r.arrivals+=entry[0];if(projected==='G')r.greenArr+=entry[0];}
          else r.unclassified+=entry[0];
        }
        let queue=0;
        const through=a.groupsByMove[0];
        for(let j=through.length-1;j>=0;j--){
          const c=cells[through[j]];
          if(total[c.id]<=c.capacity*c.dx/c.speed+1e-10)break;
          queue+=c.dx;
        }
        r.queue.push(queue);
        if(color==='G'){
          r.laneGreen+=cells[a.stop[0]].lanes;
          if(queue>0)r.queuedExits+=exits[i][0];
        }
        if(color==='?')lastGreenEnd[i]=null;
        else if(color!=='G'&&previous[i]==='G'){
          if(lastGreenEnd[i]!==null){r.cycles++;if(queue>0)r.fails++;}
          lastGreenEnd[i]=t;
        }
        previous[i]=color;
      }
      for(let j=0;j<n.length;j++){
        n[j]+=dn[j];tagged[j]+=tagDelta[j];age[j]+=ageDelta[j];slow[j]+=slowDelta[j];
      }
      for(const c of cells){
        const k=c.id*3;
        if(Math.min(n[k],n[k+1],n[k+2]) < -1e-8 || n[k]+n[k+1]+n[k+2]>c.storage+1e-8)
          throw Error('CTM exceeded physical storage');
      }
      error=Math.max(error,Math.abs(sum(n)+sum(reservoir)+left-arrived));
    }
    if(error>1e-5)throw Error('CTM vehicle balance failed');
    // Compute each bin directly. Differencing cumulative sums loses precision
    // when a blocked approach discharges only a microscopic fraction of a vehicle.
    for(const bins of Object.values(fiveMinute))for(const b of bins){
      b.delay=b.trips>=1 ? b.delaySeconds/b.trips : null;
    }
    const subset=fn=>summarize(approaches.filter(fn).map(a=>stats[a.index]));
    if(density)for(const row of density)for(const c of cells)row[c.id]*=1000/(300*c.dx*c.lanes);
    const groupResults={};
    for(const [key,members] of Object.entries(options.kpiGroups??{})){
      const ids=new Set(members);
      if(members.some(id=>!approaches.some(a=>a.main && a.key===id)))throw Error('Unknown KPI approach');
      groupResults[key]=subset(a=>ids.has(a.key));
    }
    return {...(density?{cellDensity:density}:{}),...(options.kpiGroups?{groupResults}:{}),
      // Optional read-only series for five-minute comparisons on common seconds.
      ...(options.queueSeries?{queueSeries:Object.fromEntries(approaches.map(a=>[a.key,stats[a.index].queue]))}:{}),
      ...(options.fiveMinute?{fiveMinute}:{}),corridor:subset(a=>a.main),eastbound:subset(a=>a.arm==='W'),westbound:subset(a=>a.arm==='E'),
      local:Object.fromEntries(approaches.map(a=>[a.key,{...summarize([stats[a.index]]),
        backlog:sources.reduce((v,src,j)=>v+(src.a===a?reservoir[j]:0),0)}])),
      audit:{initial,entered:arrived-measurementInput,exited:left-measurementExit,final:sum(n)+sum(reservoir),
        originBacklog:sum(reservoir),massResidual:error,cells:cells.length}};
  }
  return {network,clock,limits,simulate,floorGreen,warmup};
})();
if(typeof module!=='undefined' && module.exports) module.exports=FloridaSimulation;
