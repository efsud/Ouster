'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const E=FloridaErrors,fmt=v=>Number.isFinite(v)?v.toFixed(1):'—';
  const signed=v=>Number.isFinite(v)?(v>0?'+':'')+fmt(v):'—';
  const time=t=>new Date(t*1000).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const tag=(name,text,cls)=>{const e=document.createElement(name);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
  let report,hourly,figureError,focusBin=null;
  function table(id,columns,rows){
    const t=tag('table'),h=t.createTHead().insertRow();
    for(const title of columns){const th=tag('th',title);th.scope='col';h.append(th);}
    const body=t.createTBody();
    for(const values of rows){
      const tr=body.insertRow();
      values.forEach((v,j)=>{const c=tag(j?'td':'th');if(!j)c.scope='row';
        if(v instanceof Node)c.append(v);else c.textContent=v;tr.append(c);});
    }
    $(id).replaceChildren(t);
  }
  function data(){return report[$('period').value];}
  function card(rows,k,label,unit){
    const ref=$('reference').value,score=E.summary(rows,k,ref),before=E.summary(rows,k,ref,true);
    const a=tag('article');
    a.append(tag('h3',label),tag('strong',fmt(score.mae)),tag('span',' '+unit),
      tag('small','Mean absolute error · '+score.n+' scored five-minute intervals'),
      tag('small','Before fit '+fmt(before.mae)+' · Signed bias '+signed(score.bias)));
    return a;
  }
  function matrix(){
    const r=data(),ref=$('reference').value,sites=[...new Set(r.rows.map(x=>x.site))];
    $('scores').replaceChildren(card(r.rows,'count','Entry count','veh / 5 min'),card(r.rows,'delay','Control delay','s / veh'));
    $('window-label').textContent=E.date(r.start)+' – '+time(r.end)+' · America/New_York';
    const missing=r.delay.eligible-r.delay.n;
    $('assessment').textContent=(ref==='observed'?'Observed tracks supply the primary reference. ':'Matched tracks change the reference on the same observed-support mask. ')+
      missing+' of '+r.delay.eligible+' observation-eligible delay intervals had less than one completed modeled vehicle.';
    table('matrix',['Intersection','Eastbound count','Eastbound delay','Westbound count','Westbound delay'],sites.map(site=>{
      const row=[site];
      for(const direction of ['Eastbound','Westbound'])for(const k of ['count','delay']){
        const subset=r.rows.filter(x=>x.site===site&&x.direction===direction),s=E.summary(subset,k,ref);
        const boundary=k==='count'&&subset[0].boundary;
        const b=tag('button',boundary?'Boundary input':s.n?fmt(s.mae):'Unscored');
        b.type='button';b.setAttribute('aria-label',site+' '+direction+' '+k+' intervals');
        b.append(tag('small',boundary?'See input check':s.n+'/12 intervals'));
        b.classList.toggle('chosen',$('site').value===site&&$('direction').value===direction);
        b.onclick=()=>{$('site').value=site;$('direction').value=direction;focusBin=null;show();$('intervals').scrollIntoView();};
        row.push(b);
      }
      return row;
    }));
  }
  function errorPlot(rows,metric,reference,title){
    const svg=(name,attrs,text)=>{
      const element=document.createElementNS('http://www.w3.org/2000/svg',name);
      for(const [key,value] of Object.entries(attrs))element.setAttribute(key,value);
      if(text!==undefined)element.textContent=text;
      return element;
    };
    const fig=tag('figure'),chart=svg('svg',{viewBox:'0 0 440 150',role:'img','aria-label':title+' by five-minute interval'});
    const values=rows.map(r=>E.status(r,metric)==='scored'?r.differences[reference][metric]:null);
    fig.append(tag('figcaption',title));
    if(!values.some(Number.isFinite)){
      fig.append(tag('p',rows[0].boundary&&metric==='count'?'Entry counts supply the boundary demand.':'No scored intervals for this measure.'));
      return fig;
    }
    const limit=Math.ceil(Math.max(1,...values.filter(Number.isFinite).map(Math.abs)));
    const at=i=>54+i*32,axis=67,scale=48/limit;
    for(const tick of [-limit,0,limit]){
      const y=axis-tick*scale;
      chart.append(svg('line',{x1:36,x2:422,y1:y,y2:y,stroke:tick?'#dbe3df':'#556b62'}));
      chart.append(svg('text',{x:31,y:y+4,'text-anchor':'end'},String(tick)));
    }
    rows.forEach((r,i)=>{
      const v=values[i],x=at(i);
      if(Number.isFinite(v)){
        const mark=svg('rect',{x:x-9,y:v>=0?axis-Math.max(1,v*scale):axis,width:18,height:Math.max(1,Math.abs(v)*scale),
          fill:v>=0?'#965126':'#375e85'});
        mark.append(svg('title',{},time(r.start)+' · '+signed(v)));chart.append(mark);
      }else{
        const label=svg('text',{x,y:133,'text-anchor':'middle'},'×');
        label.append(svg('title',{},E.status(r,metric)));chart.append(label);
      }
      if([0,3,6,9,11].includes(i))chart.append(svg('text',{x,y:148,'text-anchor':'middle'},time(r.start).slice(0,5)));
    });
    fig.append(chart,tag('small','New York time · × unscored'));return fig;
  }
  function details(){
    const site=$('site').value,dir=$('direction').value,ref=$('reference').value;
    const rows=data().rows.filter(r=>r.site===site&&r.direction===dir);
    $('detail-title').textContent=site+' · '+dir;
    $('pairs').replaceChildren(FloridaCTMFigures.pairedPlot(rows,'count',ref,'Entry count (vehicles / 5 min)',time),
      FloridaCTMFigures.pairedPlot(rows,'delay',ref,'Mean approach delay (seconds / vehicle)',time));
    $('plots').replaceChildren(errorPlot(rows,'count',ref,'Entry error (vehicles / 5 min)'),
      errorPlot(rows,'delay',ref,'Delay error (seconds / vehicle)'));
    function error(r,k){
      const status=E.status(r,k),diff=r.differences[ref][k];
      const e=tag('strong',status==='scored'?signed(diff):'—',diff>0?'positive':'negative');
      e.title=status;return e;
    }
    table('detail',['Interval starts (NY)','Count ref.','Count model','Count error','Delay ref.','Delay model','Delay error','Ref. trips','Model trips','Coverage / exclusions'],
      rows.map(r=>{
        const c=E.status(r,'count'),d=E.status(r,'delay');
        const note=tag('span',c==='scored'&&d==='scored'?'Both scored':c===d?c:'Count · '+c+' / delay · '+d);
        note.append(tag('small',r.observed.coveredSeconds+'/300 frame s · '+r.knownSeconds+'/300 phase s · '+r.completed+'/'+r.stopCrossings+' paired stop crossings'));
        return [time(r.start),fmt(r[ref].count),fmt(r.model.count),error(r,'count'),fmt(r[ref].delay),fmt(r.model.delay),error(r,'delay'),r[ref].n,fmt(r.model.trips),note];
      }));
  }
  function show(){
    matrix();details();
    if(focusBin!==null)$('detail').querySelectorAll('tbody tr')[focusBin]?.classList.add('from-map');
    const p=data();
    $('timing').href='/florida-simulation.html?model=fit-'+$('period').value+'#ctm-map';
    const saved=hourly?.[$('period').value];
    if(FloridaCTMFigures.matches(saved,p))FloridaCTMFigures.render($('hourly-cards'),saved,p.timing.sites,$('figure-scope').value,$('reference').value);
    else $('hourly-cards').textContent=figureError || (hourly?'Hourly comparisons do not match this recording.':'Loading recorded and modeled KPIs…');
    $('mass').textContent='Maximum vehicle-balance residual in this replay: '+p.audit.massResidual.toExponential(2)+' vehicles. Ending stock includes '+fmt(p.audit.originBacklog)+' vehicles waiting outside the modeled network.';
  }
  async function init(){
    const response=await fetch('/florida-simulation-validation.local.json',{cache:'no-store'});
    if(!response.ok)throw Error('This installation has no saved validation report. Run the physical CTM calibration and check commands in docs/florida-physical-ctm-validation.md.');
    report=await response.json();
    if(report.version!==1||report.check.rows.length!==168||report.train.rows.length!==168)throw Error('Incomplete CTM validation report.');
    for(const name of new Set(report.check.rows.map(r=>r.site)))$('site').add(new Option(name,name));
    $('site').value='Hattaway Dr';
    const args=new URLSearchParams(location.search);
    if(['train','check'].includes(args.get('recording')))$('period').value=args.get('recording');
    const fromMap=report.check.timing.sites.find(s=>s.id===args.get('site'));
    if(fromMap && ['Eastbound','Westbound'].includes(args.get('direction'))){
      $('site').value=fromMap.name;$('direction').value=args.get('direction');
      if(/^(?:[0-9]|1[01])$/.test(args.get('bin')??''))focusBin=Number(args.get('bin'));
    }
    $('fit').textContent='The November 24 fit selected '+(report.capacity?report.capacity.toLocaleString()+' vehicles/hour/lane of effective arterial capacity':'the original physical parameters')+
      '. The grid tested 1,300–2,300 vehicles/hour/lane. The objective gives equal weight to count and delay errors relative to the original November replay. '+(report.capacity===2300||report.capacity===1300?'The selected value is at the edge of this range. ':'')+'Only the November recording enters the calibration objective.';
    table('grid',['Arterial capacity (veh/h/lane)','Calibration count MAE','Calibration delay MAE','Relative joint loss'],
      report.candidates.map(c=>[c.capacity??'Original diagram',fmt(c.count.mae),fmt(c.delay.mae),c.loss?.toFixed(3)??'Ineligible']));
    $('download').onclick=()=>{
      const url=URL.createObjectURL(new Blob([E.csv(report)],{type:'text/csv;charset=utf-8'}));
      const link=tag('a');link.href=url;link.download='sr436-five-minute-errors.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    for(const id of ['site','direction','reference','period','figure-scope'])$(id).onchange=()=>{if(['site','direction','period'].includes(id))focusBin=null;show();};
    $('status').textContent='';$('report').hidden=false;show();
    if(focusBin!==null)requestAnimationFrame(()=>$('intervals').scrollIntoView());
    try{hourly=await FloridaCTMFigures.load();}catch(e){figureError=e.message;}
    show();
  }
  init().catch(e=>{$('status').textContent=e.message;});
})();
