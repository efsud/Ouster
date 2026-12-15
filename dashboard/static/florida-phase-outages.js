/* Optional standalone November forecast diagnostic. It cannot update the CTM. */
'use strict';
const FloridaOutages=(()=>{
  const $=id=>document.getElementById(id);
  const stamp=t=>new Date(t*1000).toLocaleTimeString('en-GB',{timeZone:'America/New_York',hourCycle:'h23'});
  const ratio=(x,n,suffix='')=>n?(x/n).toFixed(1)+suffix:'—';
  const pct=(x,n)=>ratio(100*x,n,'%');
  const fraction=(x,n)=>n?x+' / '+n:'—';
  const grid=(headers,rows)=>'<table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  let report,pending,context;
  function timeline(recorded,estimate,mode){
    const colors={G:'#258672',Y:'#e9b133',R:'#c75544','?':'url(#silent)'};
    const at=j=>115+j*780/1200,t=j=>stamp(report.start+report.trainEnd+j);
    let svg='<svg viewBox="0 0 940 98" role="img" aria-label="Recorded colors and forecast during a simulated outage">'+
      '<defs><pattern id="silent" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#e4e7e4"/>'+
      '<path d="M5 0L0 5" stroke="#a5b3ac"/></pattern></defs><g font-size="12" fill="#163e40">';
    [recorded,estimate].forEach((states,i)=>{
      svg+='<text x="1" y="'+(21+30*i)+'">'+(i?'Forecast only':'Recorded')+'</text>';
      for(let a=0,b;a<states.length;a=b){
        b=a+1;while(states[b]===states[a])b++;
        svg+='<rect x="'+at(a)+'" y="'+(5+30*i)+'" width="'+(at(b)-at(a))+'" height="23" fill="'+colors[states[a]]+'"><title>'+
          t(a)+' · '+({G:'Green',R:'Red',Y:'Yellow','?':'Unknown'})[states[a]]+' · '+(b-a)+' s</title></rect>';
      }
    });
    for(let j=0;j<=1200;j+=300){
      if(mode==='rolling'&&j>0&&j<1200)svg+='<path d="M'+at(j)+' 0v64" stroke="#102f30" stroke-dasharray="4,2"/>';
      svg+='<text text-anchor="middle" x="'+at(j)+'" y="82">'+t(j)+'</text>';
    }
    $('silentBands').innerHTML=svg+'</g></svg>';
  }
  function draw(){
    const {idx,dir,prior}=context,site=report.sites[idx];
    const mode=$('silentMode').value,method=$('silentMethod').value,p=dir==='westbound'?2:6;
    const windows=mode==='long'?[site.long]:site.rolling;
    const values=windows.map(w=>w.scores[method][p]);
    const sum=k=>values.reduce((n,x)=>n+x[k],0);
    const projected=site.bands[mode][method][p].flatMap(([n,s])=>Array(n).fill(s));
    const truth=prior.flatMap(([n,s])=>Array(n).fill(s[p-1])).slice(report.trainEnd);
    if(truth.length!==1200||projected.length!==1200)throw Error('Unexpected phase window');
    timeline(truth,projected,mode);
    $('silentSite').textContent=site.name+' · '+(p===2?'Westbound':'Eastbound')+' · Phase '+p;
    const available=windows.filter(w=>w.training[method]).length;
    $('silentResult').textContent=available?
      'On '+sum('scored')+' of '+sum('known')+' known seconds the forecast gave a color. It agreed on '+pct(sum('agree'),sum('scored'))+
      '. False green occupied '+sum('falseGreen')+' s and missed green '+sum('missedGreen')+' s.'+
      (available<windows.length?' No forecast in '+(windows.length-available)+' of the four windows.':''):
      'No forecast. '+windows.map(w=>w.training.n).join(' / ')+' complete paired cycles available. At least three and a recent phase 2 start are needed.';
    $('silentNumbers').innerHTML=grid(['Window start','Usable cycles','Chosen cycle','Seconds scored','Agreed','False green · s','Missed green · s',
      'Matched starts / observed','Start MAE · s','Duration MAE · s','Durations'],windows.map((w,i)=>{
        const a=values[i],t=w.training[method];
        return [stamp(report.start+w.cutoff),w.training.n,t?t.cycle+' s':'—',fraction(a.scored,a.known),pct(a.agree,a.scored),
          t?a.falseGreen:'—',t?a.missedGreen:'—',t?fraction(a.matchedStarts,a.actualStarts):'—',
          ratio(a.startAbs,a.matchedStarts),ratio(a.durationAbs,a.durations),a.durations];
      }));
    const q=report.summary[mode][method];
    $('silentSummary').textContent='Seven sites · Phases 2 and 6 · Coverage '+pct(q.scored,q.known)+
      '. Color agreement on that coverage '+pct(q.agree,q.scored)+'. '+pct(q.falseGreen,q.predictedGreen)+
      ' of forecast green seconds with a known reference were actually red or yellow. '+q.withinFive+' of '+q.actualStarts+
      ' recorded starts were predicted within 5 s, counting abstentions in the denominator.';
    $('silentSites').innerHTML=grid(['Site · both directions','Coverage','Color agreement','False green · s',
      'Missed green · s','Starts within 5 s / observed','Start MAE · s','Duration MAE · s'],report.sites.map((s,i)=>{
      const windows=mode==='long'?[s.long]:s.rolling;
      const values=windows.flatMap(w=>Object.values(w.scores[method]));
      const total=k=>values.reduce((n,v)=>n+v[k],0);
      return ['<button data-location="'+i+'"></button>',pct(total('scored'),total('known')),
        pct(total('agree'),total('scored')),total('scored')?total('falseGreen'):'—',total('scored')?total('missedGreen'):'—',
        fraction(total('withinFive'),total('actualStarts')),ratio(total('startAbs'),total('matchedStarts')),ratio(total('durationAbs'),total('durations'))];
    }));
    for(const button of $('silentSites').querySelectorAll('button')){
      const i=+button.dataset.location;
      button.textContent=report.sites[i].name;
      if(idx===i)button.closest('tr').classList.add('current');
      button.onclick=()=>{$('site').value=String(i);$('site').dispatchEvent(new Event('change'));};
    }
    const pair=$('silentPair').value;
    $('silentPairs').innerHTML=grid(['Phase IDs '+pair,'Full cycles','Both active','Shared green','Equal green budget','Complete overlap pairs',
      'Same start','Same end','Equal duration','Median start lag · s','Median end lag · s'],['early','late'].map((key,i)=>{
      const z=site[key].pairs[pair],a=z.startLag,b=z.endLag,g=z.greenDifference;
      return [i?'Later 20 min':'Earlier 39 min 50 s',z.complete,z.both,fraction(z.overlap,z.both),fraction(z.equalGreen,z.both),
        a.n,fraction(a.same,a.n),fraction(b.same,b.n),fraction(g.same,g.n),a.median??'—',b.median??'—'];
    }));
  }
  async function show(day,idx,dir,period,sites){
    const visible=day==='nov';
    $('outages').hidden=!visible;
    $('outageLink').hidden=visible;
    if(!visible){
      $('openOutages').href='/florida-phase-study.html?date=nov&site='+idx+'&dir='+dir+'#outages';
      return;
    }
    context={idx,dir,prior:period.evidence[idx].prior};
    try{
      if(!report){
        pending??=fetch('/florida-simulation-phase-outages.local.json',{cache:'no-store'}).then(async res=>{
          if(!res.ok)throw Error('Missing export');
          const data=await res.json();
          if(data.version!==1||data.start!==period.start||data.trainEnd!==2400||data.sites.length!==7||
            !data.sites.every((s,i)=>s.name===sites[i].name))throw Error('Different study');
          $('silentPair').replaceChildren(...Object.keys(data.sites[0].early.pairs).map(pair=>new Option(pair,pair)));
          $('silentPair').value='2-6';
          for(const id of ['silentMode','silentMethod','silentPair'])$(id).onchange=draw;
          return data;
        });
        report=await pending;
      }
      draw();$('outageReady').hidden=false;$('outageStatus').hidden=true;
    }catch{
      $('outageReady').hidden=true;$('outageStatus').hidden=false;
      $('outageStatus').textContent='The optional local November forecast comparison is unavailable. The measured phase study is unaffected.';
      pending=null;
    }
  }
  return {show};
})();
