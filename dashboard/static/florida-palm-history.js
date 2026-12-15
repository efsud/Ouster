'use strict';
// Read the publisher's fixed-schema CSV. Its fields are timestamps, numbers and
// the two strip names. Missing numeric fields are deliberately empty.
const PalmHistory=(()=>{
  function read(text){
    const [header,...lines]=text.trimEnd().split(/\r?\n/);
    const names=header.split(','),hours=new Map();
    for(const needed of ['start_new_york','end_new_york','entry_gate_m','strip','entries','ctm_entries','through_phase_seconds']){
      if(!names.includes(needed))throw Error('Saved gate export lacks '+needed);
    }
    for(const line of lines){
      const values=line.split(',');
      if(values.length!==names.length)throw Error('Incomplete saved gate row');
      const row=Object.fromEntries(names.map((name,i)=>[name,values[i]]));
      const start=Date.parse(row.start_new_york)/1000, end=Date.parse(row.end_new_york)/1000;
      if(!Number.isInteger(start)||start%300!==0||end-start!==300)throw Error('Invalid saved gate interval');
      const hour=3600*Math.floor(start/3600);
      if(!hours.has(hour))hours.set(hour,[]);
      hours.get(hour).push({row,bin:(start-hour)/300});
    }
    return hours;
  }
  const empty=()=>({count:null,n:null,delay:null,covered:null});
  function packet(hours,start,geometry){
    const rows=hours.get(start);
    if(!rows?.length)throw Error('No intervals in selected hour');
    const known=Array(12).fill(null), saved=Array(12).fill(false), positions=Array(12).fill(null);
    const gates=Object.fromEntries([30,50,70].map(g=>[g,{observed:Array.from({length:12},empty),mapped:Array.from({length:12},empty),model:Array(12).fill(null)}]));
    for(const {row,bin} of rows){
      const g=gates[row.entry_gate_m],strip=row.strip;
      if(!g||!['mapped','observed'].includes(strip))throw Error('Unknown saved gate or strip');
      function numeric(name){
        if(row[name]===undefined||row[name]==='')return null;
        const n=Number(row[name]);if(!Number.isFinite(n))throw Error('Invalid '+name);
        return n;
      }
      saved[bin]=true;known[bin]=numeric('through_phase_seconds');
      g[strip][bin]={count:numeric('entries'),delay:numeric('mean_delay_s'),n:numeric('two_gate_trips'),covered:numeric('frame_seconds')};
      const count=numeric('ctm_entries');
      if(count!==null)g.model[bin]={count,delay:numeric('ctm_mean_delay_s')};
      if(row.entry_gate_m==='70' && numeric('broad_through_crossings')!==null){
        positions[bin]={total:numeric('broad_through_crossings'),original:numeric('inside_original_strip'),
          mapped:numeric('inside_mapped_strip'),median:numeric('median_through_offset_north_m')};
      }
    }
    return {schema:1,mode:'audit',start,end:start+3600,map:geometry.map,site:geometry.site,speed:geometry.speed,
      gates,savedBins:saved,revision:saved.map(Number).join(''),lateral:{bins:positions},
      sources:{[geometry.site]:{knownWestboundBins:known}}};
  }
  return {read,packet};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=PalmHistory;
