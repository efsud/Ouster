'use strict';
(() => {
  const $=id=>document.getElementById(id), E=FloridaSimulation;
  const modes=['baseline','offset','split','both'], headings=['Baseline','Offset only','Green split only','Both edits'];
  const measures=[
    ['volume','Approach entries','veh/h','Sum of simulated crossings of the entry gates, 70 m upstream of each origin. A trip can enter several approaches.'],
    ['control','Control delay','s/veh','Mean simulated travel time from the 70 m entry gate to the 10 m stop gate minus free-flow travel time over 60 m. Vehicle mass entering and leaving during the hour carries its accumulated travel time.'],
    ['stopped','Stopped delay proxy','s/veh','Mean time the completed vehicle mass spent in cells with a fundamental-diagram speed at or below 2.5 m/s.'],
    ['queue','95th-percentile queue','m','95th percentile of all approach-seconds of contiguous above-critical through-lane density upstream of the stop gate, capped at 60 m.'],
    ['upstreamAog','Upstream arrivals on green','%','Through volume entering at the upstream gate, projected forward by 60 m at free-flow speed. Percentage reaching a known green indication. The trajectory reference uses its paired sample.'],
    ['split','Split failure proxy','%','Percentage of complete cycles with a residual density-based through queue at green end. Gaps break the cycle sequence.'],
    ['discharge','Queue discharge proxy','veh/green lane-h','Through departures during queued green seconds divided by all available through green lane-hours. Individual stop-and-release episodes are unavailable in the CTM.']
  ];
  const arms={W:'Eastbound SR-436',E:'Westbound SR-436',N:'From north',S:'From south'};
  const num=(v,p=1)=>Number.isFinite(v)?v.toLocaleString('en-US',{minimumFractionDigits:p,maximumFractionDigits:p}):'Unavailable';
  const delta=(v,base,p=1)=>Number.isFinite(v)&&Number.isFinite(base)?((v-base)>0?'+':'')+num(v-base,p):'';
  function el(name,text,cls){
    const e=document.createElement(name);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;
  }
  function table(host,cols,rows){
    const tb=el('table'),thead=tb.createTHead(),h=thead.insertRow();
    for(const title of cols){const th=el('th',title);th.scope='col';h.append(th);}
    const body=tb.createTBody();
    for(const row of rows){
      const tr=body.insertRow();
      row.forEach((v,j)=>{const c=el(j===0?'th':'td');if(!j)c.scope='row';
        if(v instanceof Node)c.append(v);else c.textContent=v??'Unavailable';tr.append(c);});
    }
    $(host).replaceChildren(tb);
  }
  function value(v,b,change,unit=''){
    const cell=el('span',num(v),'num'),d=delta(v,b);
    if(change && d)cell.append(el('small',d+(unit==='%'?' pp':''),'delta'));return cell;
  }
  function option(select,label,id){select.add(new Option(label,id));}
  let input,mesh,results,worker,version=0,loaded=false,busy=false;
  const cellMap=FloridaCellMap.create();
  const plaza=FloridaPlazaGap.create(cellMap);
  const boston=FloridaBostonGap.create(cellMap);
  let figures,reportPeriod,figureError;
  function updateFigures(){
    const saved=figures?.[$('window').value.slice(4)];
    const box=$('hourly-cards');
    if(!reportPeriod)box.textContent='Select a calibrated recording above to compare the seven hourly KPIs.';
    else if(FloridaCTMFigures.matches(saved,reportPeriod))FloridaCTMFigures.render(box,saved,input.sites,$('figure-scope').value,$('figure-ref').value);
    else box.textContent=figureError || (figures?'Hourly comparisons do not match this recording.':'Loading hourly comparisons…');
  }
  FloridaCTMFigures.load().then(p=>{figures=p;cellMap.setAxes(p.sideAxes);updateFigures();}).catch(e=>{figureError=e.message;updateFigures();});
  $('figure-scope').onchange=updateFigures;$('figure-ref').onchange=updateFigures;
  function notice(text,error=false){$('notice').textContent=text;$('notice').classList.toggle('error',error);}
  function editValues(){
    return Object.fromEntries(input.sites.map((s,i)=>[s.id,{offset:$('offset-'+i).valueAsNumber,split:$('split-'+i).valueAsNumber}]));
  }
  function setBusy(v){busy=v;$('run').disabled=v||!input;}
  function displayResults(){
    if(!results)return;
    const scope=$('scope').value;
    table('arterial',['Measure',...headings],measures.map(([key,title,unit])=>[title+' ('+unit+')',
      ...modes.map((m,j)=>value(results[m][scope][key],results.baseline[scope][key],j,unit))]));
    const fit=results.replay[scope],ref=input.reference[scope];
    $('fit-note').textContent='Baseline check for this traffic selection · Phase replay gives '+num(fit.control)+' s/vehicle of control delay. The trajectory reference gives '+num(ref.control)+' s/vehicle. Compare timing effects as model estimates.';
    const sideKey=$('side').value;
    const sideRows=input.sites.flatMap((s,i)=>['N','S'].map(arm=>{
      const a=s.approaches[arm],id=i+arm,base=results.baseline.local[id];
      const name=el('span',s.name);name.append(el('small',arms[arm]+(a.street?' · '+a.street:''),'sub'));
      if(!base)return [name,...headings.map(()=>'Insufficient movement data')];
      return [name,...modes.map((m,j)=>{
        const r=results[m].local[id];
        if(sideKey!=='pair')return value(r[sideKey],base[sideKey],j);
        const pair=el('span');
        for(const [key,unit] of [['control','s/veh'],['queue','m']]){
          const line=el('span',num(r[key])+' '+unit+(j?' ('+delta(r[key],base[key])+')':''),'pair-line');
          pair.append(line);
        }
        return pair;
      })];
    }));
    table('side-results',[$('side').selectedOptions[0].text,...headings],sideRows);
    table('fidelity',['Measure','Trajectory reference','Phase replay','Fixed baseline','Baseline − replay'],measures.map(([key,title,unit])=>{
      const ref=input.reference[scope][key],r=results.replay[scope][key],f=results.baseline[scope][key];
      const v=el('span',num(ref)),contributors=[];
      for(const s of input.sites)for(const arm of ['W','E']){
        if(scope!=='corridor'&&arm!==(scope==='eastbound'?'W':'E'))continue;
        if(Number.isFinite(s.approaches[arm].reference?.[key]))contributors.push(s.name+' '+(arm==='W'?'EB':'WB'));
      }
      v.append(el('small',contributors.length+' reference approaches','sub'));v.title=contributors.join(', ');
      return [title+' ('+unit+')',v,num(r),num(f),delta(f,r)+(unit==='%'?' pp':'')];
    }));
    table('balance',['Scenario','Starting stock','New demand','Exits','Ending stock','Of which waiting outside','Max balance error (veh)'],
      ['replay',...modes].map((m,i)=>{const a=results[m].audit;return [i?headings[i-1]:'Phase replay',num(a.initial),num(a.entered),
        num(a.exited),num(a.final),num(a.originBacklog),a.massResidual.toExponential(1)];}));
  }
  function drawBudget(site,base,edited){
    const b=FloridaPhaseBudget.preview(site,base,edited);
    const pair=(x,y)=>x===y?String(x):x+' → '+y;
    const gap=b.phases.some(r=>r.missingChange);
    $('budgetTitle').textContent=site.name+' · What-if timing for all eight phase IDs';
    $('budgetFinding').textContent=FloridaPhaseBudget.summary(b);
    $('budgetFinding').classList.toggle('caution',gap);
    const start=new Date((input.start+site.template.anchor)*1000).toLocaleTimeString('en-GB',
      {timeZone:'America/New_York',hourCycle:'h23'});
    const assumed=site.approaches.W.assumed||site.approaches.E.assumed;
    $('budgetCoverage').textContent='Source cycle at '+start+' America/New_York · '+b.base.cycle+
      ' s. Seconds with at least one missing phase report · '+pair(b.base.incomplete,b.edit.incomplete)+
      '. Seconds with all eight phases explicitly red · '+pair(b.base.allRed,b.edit.allRed)+
      '. '+(assumed?'Through phase assignments are assumed.':'Through phase assignments are provisional.');
    const heads=['Phase ID','Modeled movement','Green (s)','Change (s)','Yellow (s)','Unknown (s)'];
    table('budgetTable',heads,b.phases.map(r=>['P'+r.id,r.role,
      pair(r.before.green,r.after.green),(r.delta>0?'+':'')+r.delta,
      pair(r.before.yellow,r.after.yellow),pair(r.before.unknown,r.after.unknown)]));
    for(const [index,row] of [...$('budgetTable').querySelectorAll('tbody tr')].entries()){
      const r=b.phases[index];
      row.classList.toggle('changed',!!r.delta);
      row.cells[5].classList.toggle('gap',!!r.missingChange);
      [...row.cells].forEach((cell,j)=>{cell.dataset.label=heads[j];});
    }
    $('greenBudget').hidden=false;
  }
  function drawTimeline(){
    $('greenBudget').hidden=true;
    if(!input)return;
    const i=Number($('preview').value),site=input.sites[i],plan=site.template;
    const offset=$('offset-'+i).valueAsNumber,split=$('split-'+i).valueAsNumber;
    const box=$('timeline');box.replaceChildren();
    if(!$('offset-'+i).checkValidity()||!$('split-'+i).checkValidity()){
      box.textContent='Enter timing values within the indicated range.';return;
    }
    const base=E.clock(site),edited=E.clock(site,offset,split);
    drawBudget(site,base,edited);
    const greenPhases=slot=>Array.from(plan.runs[slot][1],(s,j)=>s==='G'?j+1:null).filter(Boolean);
    box.append(el('p','Transfer intervals · SR-436 phase '+greenPhases(plan.main).join(' + ')+' and side-street phase '+greenPhases(plan.side).join(' + ')+'. Cycle '+plan.cycle+' s.'));
    for(const p of new Set([...greenPhases(plan.main),...greenPhases(plan.side)])){
      for(const [label,clock] of [['Baseline',base],['Both edits',edited]]){
        const row=el('div',null,'striprow'), strip=el('div',null,'strip'),labelText=label+' · phase '+p;
        let last='',span,g=0;
        for(let t=0;t<plan.cycle;t++){
          const color=clock(plan.anchor+t)[p-1];if(color==='G')g++;
          if(color!==last){span=el('span',null,color==='?'?'missing':color);span.dataset.n=0;strip.append(span);last=color;}
          span.dataset.n=Number(span.dataset.n)+1;
        }
        for(const s of strip.children)s.style.flex=s.dataset.n+' 0 0';
        strip.setAttribute('role','img');strip.setAttribute('aria-label',labelText+', '+g+' seconds green in '+plan.cycle+' seconds');
        strip.title=strip.getAttribute('aria-label');row.append(el('span',labelText),strip);box.append(row);
      }
    }
  }
  function drawCells(){
    const i=Number($('cell-site').value);
    table('cells',['Approach','Lane group','Cell','Upstream / downstream (m from origin)','Length (m)','Lanes','Storage (veh)','Next cells or exits'],
      mesh.cells.filter(c=>Number(c.approach.slice(0,-1))===i).map(c=>[arms[c.approach.at(-1)],c.group,c.id,
        num(c.start)+' / '+num(c.end),num(c.dx),c.lanes,num(c.storage),[...new Set(mesh.edges.filter(e=>e.from===c.id).map(e=>e.to<0?'exit':e.to))].join(', ')]));
  }
  function controls(){
    $('edits').replaceChildren();$('preview').replaceChildren();$('cell-site').replaceChildren();
    for(const [i,s] of input.sites.entries()){
      option($('preview'),s.name,i);option($('cell-site'),s.name,i);
      const tr=$('edits').insertRow(), name=el('th',s.name);name.scope='row';tr.append(name);
      tr.insertCell().textContent=s.template.cycle+' s';const lim=E.limits(s);
      for(const [key,lo,hi] of [['offset',-s.template.cycle,s.template.cycle],['split',lim.min,lim.max]]){
        const n=el('input');n.type='number';n.required=true;n.step=1;n.min=lo;n.max=hi;n.id=key+'-'+i;
        n.value=i===input.sites.length-1?(key==='offset'?10:Math.min(5,hi)):0;
        n.setAttribute('aria-label',s.name+' '+(key==='offset'?'green start offset':'green transfer')+' in seconds');tr.insertCell().append(n);
      }
      tr.insertCell().textContent=lim.min+' to +'+lim.max+' s';
      const assumed=s.approaches.W.assumed||s.approaches.E.assumed;
      tr.insertCell().append(el('span',assumed?'Assumed movement assignment':'Provisional replay assignment',assumed?'assumed':''));
    }
    const preview=new URLSearchParams(location.search).get('preview');
    $('preview').value=preview!==null&&/^[0-6]$/.test(preview)?preview:input.sites.length-1;
    drawTimeline();drawCells();
    table('sources',['Site / approach','Road & OSM way','Lane groups','Through / left / right phase','Through phase coverage','Demand & geometry'],
      input.sites.flatMap(s=>Object.entries(s.approaches).map(([arm,a])=>[s.name+' · '+arms[arm],
        (a.street||'Unnamed / unavailable')+' · '+(a.way||'unavailable'),Object.entries(a.groups).map(([k,n])=>n+' '+k).join(', ')+' · '+a.laneBasis,
        a.phases.join(' / ')+' · '+(a.assumed?'assumed':'through provisional, turns assumed'),
        num(100*a.coverage)+'% · '+s.polls+' polls',
        'WE'.includes(arm)?'Arterial approach · '+num(a.length)+' m':
        (a.rate[0]===null?'Insufficient movement data':sumCounts(a)+' classified tracks/h · flat hourly inflow')+' · assumed 60 m'])));
    table('access',['Adjacent intersections','Eastbound access points (in / out)','Westbound access points (in / out)'],
      input.sites.slice(0,-1).map((s,i)=>[s.name+' → '+input.sites[i+1].name,...['eastbound','westbound'].map(d=>{
        const rows=input.access.filter(m=>m.pair===i&&m.direction===d);
        return rows.filter(m=>m.inflow).length+' / '+rows.filter(m=>m.outflow).length;})]));
    table('mouths',['Downstream site','Direction','OSM way / node','Mapped use','Location','Approximate shared cell'],
      input.access.map(m=>{
        const east=m.direction==='eastbound',i=m.pair+(east?1:0),a=input.sites[i],b=input.sites[i+(east?-1:1)];
        const dx=(a.origin.lng-b.origin.lng)*97600,dy=(a.origin.lat-b.origin.lat)*111000;
        const local=((m.position[1]-a.origin.lng)*97600*dx+(m.position[0]-a.origin.lat)*111000*dy)/Math.hypot(dx,dy);
        const cell=mesh.cells.find(c=>c.approach===i+(east?'W':'E') && ['link','shared'].includes(c.group) && c.start<=local && local<c.end);
        return [a.name,m.direction,m.way+' / '+m.node,[m.inflow?'entry':'',m.outflow?'exit':''].filter(Boolean).join(' & '),
          m.position.map(x=>x.toFixed(6)).join(', '),cell?cell.id:'Outside modeled link'];
      }));
    $('model-summary').textContent=mesh.cells.length+' finite-storage cells, 1-second steps, and a common 10-minute warm-up. Outer arterial boundaries use the recorded five-minute entry counts. Side-street demand uses classified movement totals spread across the hour. Side-street phase assignments and turn permissions are assumptions.';
    if(input.fitStart)$('model-summary').textContent+=' Calibrated replay uses observed outer gate counts and frozen November 24 turn shares and arterial capacity.';
  }
  const sumCounts=a=>a.turnCounts.reduce((x,y)=>x+y,0);
  function run(){
    if(!input||busy||!$('editor').reportValidity())return;
    const edits=editValues(),snapshot=JSON.stringify(edits);setBusy(true);notice('Running phase replay and four timing scenarios…');
    const generation=version;
    worker.onmessage=({data})=>{
      if(generation!==version)return;
      setBusy(false);
      if(data.error){notice(data.error,true);return;}
      results=data.result;cellMap.setResults(results);displayResults();$('pending').textContent=JSON.stringify(editValues())!==snapshot?'You have new edits to compare.':'';
      notice('Comparison ready · all seven intersections · simulated outcomes.');
    };
    worker.postMessage({input:loaded?undefined:input,edits});loaded=true;
  }
  async function load(){
    const current=++version;worker?.terminate();results=null;input=null;reportPeriod=null;loaded=false;setBusy(false);cellMap.setData(null,null);plaza.reset();boston.reset();updateFigures();
    ['arterial','side-results','fidelity','balance','sources','cells','access','mouths','fit-note','timeline','edits','stamp','pending','model-summary','preview','cell-site'].forEach(id=>$(id).replaceChildren());
    $('greenBudget').hidden=true;
    notice('Loading recording…');
    try{
      const selection=$('window').value,calibrated=selection.startsWith('fit-');
      const asset=calibrated?'validation':selection;
      const response=await fetch('/florida-simulation-'+asset+'.local.json',{cache:'no-store'});
      if(!response.ok)throw Error('The aggregate for this recording is unavailable. Build it locally using scripts/build_florida_simulation.py.');
      const product=await response.json();if(current!==version)return;
      const data=calibrated?product[selection.slice(4)].timing:product;
      reportPeriod=calibrated?product[selection.slice(4)]:null;
      input=data;mesh=E.network(input);cellMap.setData(input,mesh);updateFigures();controls();
      if(selection==='fit-check'){
        plaza.load(reportPeriod,mesh,()=>current===version);
        boston.load(reportPeriod,mesh,()=>current===version);
      }
      const format=(t)=>new Date(t*1000).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
      $('stamp').textContent=format(data.start)+' – '+format(data.end)+' · America/New_York';
      if(location.hash==='#greenBudget')$('greenBudget').scrollIntoView();
      worker=new Worker('/florida-simulation-worker.js');
      worker.onerror=()=>{setBusy(false);notice('The simulation worker could not run. Reload the tab to retry.',true);};
      run();
    }catch(e){if(current===version)notice(e.message,true);}
  }
  for(const [,name,,method] of measures)$('definitions').append(el('dt',name),el('dd',method));
  $('editor').addEventListener('submit',e=>{e.preventDefault();run();});
  $('editor').addEventListener('input',e=>{if(e.target.type==='number'){$('preview').value=e.target.id.split('-')[1];drawTimeline();$('pending').textContent='Edits pending. Compare schedules to update results.';}});
  $('reset').onclick=()=>{for(const n of $('editor').querySelectorAll('input'))n.value=0;drawTimeline();$('pending').textContent='Edits cleared. Compare schedules to update results.';};
  $('preview').onchange=drawTimeline;$('cell-site').onchange=drawCells;
  $('side').onchange=displayResults;$('scope').onchange=displayResults;$('window').onchange=load;
  const requested=new URLSearchParams(location.search).get('model');
  if(requested==='fit-check'||requested==='fit-train')$('window').value=requested;
  load();
})();
