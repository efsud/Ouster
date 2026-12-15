'use strict';
const FloridaCTMFigures=(()=>{
  const measures={
    volume:['Approach entries','veh/h','Counts crossings at successive gates. Two outer approaches supply boundary demand.'],
    control:['Approach delay','s/vehicle','Excess traversal time across the same 60 m approach, averaged over completed trips.'],
    stopped:['Stopped delay','s/vehicle','Recorded slow time compared with time in modeled cells at or below 2.5 m/s.'],
    queue:['95th-percentile queue','m','Visible queue compared with contiguous congested through cells. The model footprint ends at 60 m.'],
    upstreamAog:['Upstream arrivals on green','%','Observed paired through arrivals compared with model through entries projected to the stop gate.'],
    split:['Split failures','% of cycles','Visible residual queue compared with modeled residual queue at green end.'],
    discharge:['Queued discharge','veh/green lane-hour','Tracked queue departures compared with modeled through flow during queued green seconds.']
  };
  const fmt=v=>Number.isFinite(v)?v.toLocaleString('en-US',{maximumFractionDigits:1}):'Unavailable';
  const el=(name,txt)=>{const e=document.createElement(name);if(txt!==undefined)e.textContent=txt;return e;};
  let product;
  function load(){
    return product??=fetch('/florida-simulation-figures.local.json',{cache:'no-store'}).then(r=>{
      if(!r.ok)throw Error('The local hourly comparison file is unavailable.');return r.json();
    }).then(p=>{if(p.version!==1)throw Error('Unsupported comparison format.');return p;}).catch(e=>{product=undefined;throw e;});
  }
  function matches(item,period){return item && item.sourceHash===period.sourceHash && item.start===period.start && item.end===period.end;}
  function render(host,item,sites,scope,mode){
    const set=item.comparisons[mode][scope];
    const cards=Object.entries(measures).map(([key,[name,unit,definition]])=>{
      const row=set[key],fig=el('figure'),title=el('figcaption',name+' ('+unit+')');
      const max=Math.max(1,...[row.model,row.reference].filter(Number.isFinite),unit.startsWith('%')?100:0),min=Math.min(0,...[row.model,row.reference].filter(Number.isFinite));
      fig.append(title);
      for(const [label,value,cls] of [[mode==='observed'?'Observed tracks':'With matched tracks',row.reference,'reference'],['CTM replay',row.model,'model']]){
        const line=el('div'),bar=el('div'),ink=el('i');
        line.className='kpi-bar-row';bar.className='bar-rail';ink.className=cls;
        if(Number.isFinite(value)){
          ink.style.left=100*(Math.min(0,value)-min)/(max-min)+'%';
          ink.style.width=100*Math.abs(value)/(max-min)+'%';
        }
        bar.append(ink);line.append(el('span',label),bar,el('strong',fmt(value)));fig.append(line);
      }
      const info=el('details'),names=row.contributors.map(v=>{const [id,d]=v.split('|');return sites.find(s=>s.id===id).name+' '+(d==='eastbound'?'EB':'WB');});
      info.append(el('summary',names.length+' contributing approaches'),el('p',names.join(' · ')||'No eligible observations.'));
      fig.append(el('small',definition),info);return fig;
    });
    host.replaceChildren(...cards);
  }

  function pairedPlot(rows,metric,ref,title,time){
    const svg=(name,attrs,txt)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',name);
      for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!==undefined)e.textContent=txt;return e;};
    const fig=el('figure'),chart=svg('svg',{viewBox:'0 0 440 164',role:'img','aria-label':title+' by five-minute interval'}),palette=['#87521c','#20596c'];
    const signalGap=rows.map(r=>r[metric+'Reasons'].includes('insufficient known through signal'));
    const values=rows.map(r=>[r[metric+'Reasons'].some(why=>why!=='insufficient known through signal')?null:r[ref][metric],r.model[metric]]);
    const finite=values.flat().filter(Number.isFinite);
    fig.append(el('figcaption',title));
    if(!finite.length){fig.append(el('p','No values for this approach.'));return fig;}
    const min=Math.min(0,...finite),max=Math.max(1,...finite),x=i=>42+33*i,y=v=>133-110*(v-min)/(max-min);
    for(const tick of [min,(min+max)/2,max]){
      chart.append(svg('line',{x1:38,y1:y(tick),x2:413,y2:y(tick),stroke:'#d7ded9'}));
      chart.append(svg('text',{x:34,y:y(tick)+3,'text-anchor':'end'},fmt(tick)));
    }
    for(let series=0;series<2;series++){
      for(let i=0;i<rows.length;i++){
        const value=values[i][series];if(!Number.isFinite(value))continue;
        if(i&&Number.isFinite(values[i-1][series]))chart.append(svg('line',{x1:x(i-1),y1:y(values[i-1][series]),x2:x(i),y2:y(value),stroke:palette[series],'stroke-width':2,'stroke-dasharray':series?'5 3':'none'}));
        const marker=series?svg('rect',{x:x(i)-2.6,y:y(value)-2.6,width:5.2,height:5.2,fill:palette[series]}):svg('circle',{cx:x(i),cy:y(value),r:3,fill:signalGap[i]?'#fffefa':palette[series],stroke:palette[series],'stroke-width':1.4});
        marker.append(svg('title',{},time(rows[i].start)+' · '+(series?'CTM':'Reference')+' '+fmt(value)));chart.append(marker);
      }
    }
    for(const i of [0,3,6,9,11])chart.append(svg('text',{x:x(i),y:156,'text-anchor':'middle'},time(rows[i].start).slice(0,5)));
    fig.append(chart,el('small','● '+(ref==='observed'?'Observed tracks':'Includes matched tracks')+' · ○ phase coverage below threshold · dashed blue squares show CTM replay · America/New_York'));
    if(metric==='count'&&rows[0].boundary)fig.append(el('small','Outer entry count supplies demand. Model entries may wait outside the boundary.'));
    return fig;
  }
  return {load,matches,render,pairedPlot};
})();
