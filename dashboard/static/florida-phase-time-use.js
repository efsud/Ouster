'use strict';
// Account for time by physical location in the two archived November replays.
const FloridaTimeUse=(()=>{
  const eps=1e-6,check=x=>{if(!x)throw Error('Incompatible November time evidence');};
  const near=(a,b)=>check(Math.abs(a-b)<eps);
  const sum=values=>values.reduce((s,v)=>s+v,0);
  const valid=v=>Number.isFinite(v)&&v>=-eps;
  const pair=a=>Array.isArray(a)&&a.length===2&&a.every(valid)&&a[0]<=a[1]+eps;
  const plus=(a,b)=>[a[0]+b[0],a[1]+b[1]];
  const combine=rows=>rows.reduce(plus,[0,0]);
  const shift=(a,x)=>[a[0]+x,a[1]+x];
  const difference=(a,b)=>[a[0]-b[1],a[1]-b[0]];
  const modes=['before','after'];
  const groups=['eastbound','westbound','side'];
  const group=k=>({E:'westbound',W:'eastbound',N:'side',S:'side'})[k[1]];

  // A bin/window and its complement must also respect this source's hour.
  function portion({bins,waiting},start,end){
    check(bins.length&&bins.every(pair)&&pair(waiting)&&Number.isInteger(start)&&
      Number.isInteger(end)&&0<=start&&start<end&&end<=bins.length);
    const selected=combine(bins.slice(start,end)),other=combine(bins.slice(0,start).concat(bins.slice(end)));
    const low=Math.max(0,selected[0],waiting[0]-other[1]);
    const high=Math.min(selected[1],waiting[1]-other[0]);
    check(low<=high+eps);
    return [low,Math.max(low,high)];
  }
  function comparison(records){
    check(records.length>0);
    const road={},outside={},total={};
    for(const k of modes){
      road[k]=sum(records.map(r=>r[k].road));
      outside[k]=combine(records.map(r=>r[k].wait));
      total[k]=shift(outside[k],road[k]);
    }
    return {road:road.before-road.after,wait:difference(outside.before,outside.after),
      before:total.before,after:total.after,saved:difference(total.before,total.after)};
  }
  function analyze(b,mesh,heads){
    check(b.start===heads.start&&b.end-b.start===3600&&mesh.cells.length===217&&mesh.approaches.length===27);
    const profiles={},keys=mesh.approaches.map(a=>a.key);
    check(new Set(keys).size===27);
    for(const k of modes){
      const sources={...heads[k].boundary,...heads[k].sides};
      check(Object.keys(sources).length===15&&Object.keys(sources).every(key=>keys.includes(key)));
      check(b.density[k].length===12);
      const road=Object.fromEntries(keys.map(key=>[key,Array(12).fill(0)]));
      for(const [j,row] of b.density[k].entries()){
        check(row.length===mesh.cells.length);
        for(const [id,c] of mesh.cells.entries()){
          const mass=row[id]*c.dx*c.lanes/1000;
          check(c.id===id&&valid(mass)&&mass<=c.storage+eps&&group(c.approach));
          road[c.approach][j]+=mass/12;
        }
      }
      near(sum(keys.map(key=>sum(road[key]))),heads[k].road);
      for(const a of mesh.approaches){
        const key=a.key,source=sources[key];
        check(!!a.external===!!source&&(!source||source.bins.length===12));
        (profiles[key]??={})[k]={road:road[key],source};
      }
    }
    const windows={};
    for(let start=0;start<12;start++)for(let end=start+1;end<=12;end++){
      const records=keys.map(key=>{
        const x={key};
        for(const k of modes){
          const {road,source}=profiles[key][k];
          x[k]={road:sum(road.slice(start,end)),wait:source?portion(source,start,end):[0,0]};
        }
        return x;
      });
      const window={all:comparison(records)};
      for(const g of groups)window[g]=comparison(records.filter(r=>group(r.key)===g));
      for(const r of records)window[r.key]=comparison([r]);
      for(const k of modes)for(const j of [0,1]){
        near(sum(groups.map(g=>window[g][k][j])),window.all[k][j]);
        if(start===0&&end===12)near(window.all[k][j],heads[k].system[j]);
      }
      windows[start+'-'+end]=window;
    }
    return {start:b.start,windows};
  }
  function format([lo,hi]){
    if(Math.abs(lo-hi)<1e-9){
      if(Math.abs(lo)<1e-9)return '0.00';
      const value=Math.abs(lo)<.005?Math.abs(lo).toPrecision(2):Math.abs(lo).toFixed(2);
      return (lo<0?'−':'')+value;
    }
    const rounded=x=>(x/100).toFixed(2).replace('-','−');
    return rounded(Math.floor(lo*100))+' to '+rounded(Math.ceil(hi*100));
  }
  function view(result,idx,dir,bin,name,stamp){
    const x=result.windows[bin?(bin-1)+'-'+bin:'0-12'];
    const label=bin?stamp(result.start+300*(bin-1))+'–'+stamp(result.start+300*bin)+' Eastern':'Whole hour';
    const rows=[['eastbound','SR-436 eastbound'],['westbound','SR-436 westbound'],
                ['side','Side streets'],['all','Entire network']].map(([k,title])=>{
      const v=x[k];
      return [title,format(v.before),format(v.after),format(v.saved)];
    });
    const a=x[idx+(dir==='eastbound'?'W':'E')];
    const localSide=combine(['N','S'].map(s=>x[idx+s]?.saved).filter(Boolean));
    const describe=([lo,hi])=>{
      if(lo>-.005&&hi<.005)return 'less than 0.005 vehicle-hour difference';
      if(lo>0)return format([lo,hi])+' vehicle-hours less';
      if(hi<0)return format([-hi,-lo])+' vehicle-hours more';
      return 'change uncertain ('+format([lo,hi])+' vehicle-hours saved)';
    };
    return {label,rows,local:name+' '+dir+' approach including its upstream cells and any entrance queue · '+
      describe(a.saved)+'. Local side streets · '+describe(localSide)+'.'};
  }
  return {portion,comparison,analyze,format,view};
})();
if(typeof module!=='undefined')module.exports=FloridaTimeUse;
