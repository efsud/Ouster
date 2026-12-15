'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {evaluate,crossing}=require('./florida_hour_kpis.cjs');
const {replayInputs,phaseCoverage}=require('./calibrate_florida_ctm.cjs');
const {simulate}=require('../dashboard/static/florida-simulation-engine.js');
const palm='OBC-AG-SA-C257225';
const vehicles=new Set(['1','2','3','4','5','6','7','8','9','15']);
const read=f=>JSON.parse(fs.readFileSync(f));
function eligible(site,dir){
  return site.tracks.filter(t=>!t.method&&!t.stationary_context&&vehicles.has(String(t.class_type))&&t.direction===dir&&t.points.length>=2);
}
function measure(site,dir,gate,speed){
  const tracks=eligible(site,dir);
  const nodes=tracks.map((tr,id)=>({id,site:site.id,tr}));
  const {events}=evaluate({sites:[site]},{nodes},{},false,null,3600,-gate).get(site.id+'|'+dir);
  const rows=Array.from({length:12},(_,i)=>({count:0,n:0,delay:null,seconds:0,stop:0,
    covered:Math.round(60*site.coverage.slice(5*i,5*i+5).reduce((x,y)=>x+y,0))}));
  for(const e of events){
    if(Number.isFinite(e.entry)&&e.entry>=0&&e.entry<3600)rows[Math.floor(e.entry/300)].count++;
    if(Number.isFinite(e.arrival)&&e.arrival>=0&&e.arrival<3600){
      const row=rows[Math.floor(e.arrival/300)];row.stop++;
      if(Number.isFinite(e.ent)&&e.ent<=e.arrival){row.n++;row.seconds+=e.arrival-e.ent-(gate-10)/speed;}
    }
  }
  for(const row of rows)if(row.n)row.delay=row.seconds/row.n;
  return rows;
}
// Independent direct crossing scan. Deduplicate locally, keep each fragment and gap separate.
function audit(site){
  const tracks=eligible(site,'westbound'),s=site.station_m,starts=tracks.map(t=>t.points[0][1]-s).sort((a,b)=>a-b);
  const gates=[70,50,30,10],tallies={},examples=Array.from({length:12},()=>[]);
  for(const g of gates){
    const ids=new Map();let crossings=0;
    for(const t of tracks){
      const id=t.source_key?.slice(0,2).join('|');
      assert.ok(id,'Missing local trajectory key');
      for(let j=1;j<t.points.length;j++){
        const a=t.points[j-1],b=t.points[j];if(b[0]-a[0]>3||b[0]<=a[0])continue;
        const at=crossing([a[0],s-a[1]],[b[0],s-b[1]],-g);
        if(at===null||at<0||at>=3600)continue;
        crossings++;
        if(!ids.has(id))ids.set(id,{at,move:t.movement?.movement??'unknown'});
      }
    }
    const moves={},bins=Array(12).fill(0);
    for(const {at,move} of ids.values()){moves[move]=(moves[move]??0)+1;bins[Math.floor(at/300)]++;}
    tallies[g]={unique:ids.size,crossings,moves,bins};
  }
  for(const t of tracks){
    const lateral=new Map([...(t.lateral_start_context||[]),...(t.lateral_end_context||[])]);
    let segment=[];
    function emit(){
      if(segment.length>=2){
        const k=Math.floor(segment[0][0]/300);
        if(k>=0&&k<12 && examples[k].length<12)examples[k].push({move:t.movement?.movement??'unknown',points:segment});
      }
      segment=[];
    }
    for(const [time,pos] of t.points){
      if(time<0||time>=3600){emit();continue;}
      const last=segment.at(-1);
      if(last&&(time<=last[0]||time-last[0]>3||Math.floor(time/300)!==Math.floor(last[0]/300)))emit();
      segment.push([time,Math.round((pos-s)*10)/10,lateral.get(time)??null]);
    }
    emit();
  }
  const firstSeen=[];
  for(const tr of tracks){
    if(tr.movement?.movement!=='EW')continue;
    const [t,x]=tr.points[0],pt=tr.lateral_start_context?.find(([at])=>Math.abs(at-t)<.01);
    if(!pt || t<0 || t>=3600 || x-s>=70)continue;
    firstSeen.push([t,x-s,pt[1]]);
  }
  const offsets=firstSeen.map(v=>v[2]).sort((a,b)=>a-b);
  const mid=Math.floor(offsets.length/2);
  const medianOffset=offsets.length?(offsets[mid]+offsets[Math.floor((offsets.length-1)/2)])/2:null;
  return {firstSeen,edgeStarts:{measured:offsets.length,withinOneMetreNorth:offsets.filter(y=>y>=17 && y<=18).length,medianOffset},
    fragments:tracks.length,startInside70:starts.filter(x=>x<70).length,through:tracks.filter(t=>t.movement?.movement==='EW').length,
    throughInside70:tracks.filter(t=>t.movement?.movement==='EW'&&t.points[0][1]-s<70).length,
    medianStart:starts.length?starts[Math.floor(starts.length/2)]:null,tallies,examples};
}
function calculate(snapshot,context){
  assert.equal(snapshot.end-snapshot.start,3600);assert.equal(context.start,snapshot.start);
  const observations=new Map(snapshot.sites.map(s=>[s.id,s]));
  const site=observations.get(palm),fixed=context.geometry,idx=fixed.findIndex(s=>s.id===palm),arm=idx+'E';
  const speed=fixed[idx].approaches.E.speed;
  const gates={},evidence=audit(site);
  for(const g of [70,50,30]){
    const observed=measure(site,'westbound',g,speed);
    assert.deepEqual(observed.map(r=>r.count),evidence.tallies[g].bins);
    gates[g]={observed};
  }
  let mappedEvidence;
  if(context.mappedPath){
    const mapped=read(context.mappedPath);mappedEvidence=audit(mapped);
    for(const g of [70,50,30]){
      gates[g].mapped=measure(mapped,'westbound',g,speed);
      assert.deepEqual(gates[g].mapped.map(r=>r.count),mappedEvidence.tallies[g].bins);
    }
  }
  const corridor={};
  for(const [i,s] of fixed.entries())for(const [a,dir] of [['W','eastbound'],['E','westbound']]){
    const spec=s.approaches[a],recorded=observations.get(s.id);
    corridor[i+a]={name:s.name,id:s.id,dir,boundary:(a==='W'&&i===0)||(a==='E'&&i===fixed.length-1),
      observed:s.id===palm&&a==='E'?gates[70].observed:measure(recorded,dir,70,spec.speed),
      known:phaseCoverage(context.clocks[i].replay,spec.phases[0]),model:Array(12).fill(null)};
  }
  let input,reason=context.modelReason;
  const valid=Array(12).fill(!reason);
  if(!reason){
    if(context.mode==='archive')input=context.input;
    else{
      const network={sites:fixed.map((s,i)=>({...s,...context.clocks[i]}))},targets={},movementCounts={};
      for(const [i,s] of fixed.entries()){
        const recorded=observations.get(s.id);
        const byMove=new Map(recorded.movement_summary.movements.map(m=>[m.movement,m.observed_tracks]));
        for(const [a,spec] of Object.entries(s.approaches)){
          if(a==='W'&&i===0 || a==='E'&&i===fixed.length-1){
            const rows=corridor[i+a].observed;
            rows.forEach((r,j)=>{if(r.covered<240)valid[j]=false;});
            targets[i+a]=rows.map(r=>({observed:r}));
          }else if(a==='N'||a==='S')movementCounts[i+a]=Array.from(spec.destinations,d=>byMove.get(a+d)??0);
        }
      }
      if(!reason)input={...replayInputs(fixed,{network,targets,movementCounts}),physics:context.physics};
    }
  }
  if(input){
    for(const g of [70,50,30]){
      const options={fiveMinute:true};
      if(g!==70)options.measurementGate={approach:arm,upstreamMetres:g};
      gates[g].model=Array(12).fill(null);
      for(let i=0;i<12;){
        if(!valid[i]){i++;continue;}
        const from=i;while(i<12 && valid[i])i++;
        const run=simulate(input,{},'replay',{...options,firstBin:from,endBin:i});
        assert.ok(run.audit.massResidual<1e-6);
        for(let j=from;j<i;j++){
          gates[g].model[j]=run.fiveMinute[arm][j];
          if(g===70)for(const [key,approach] of Object.entries(corridor))approach.model[j]=run.fiveMinute[key][j];
        }
      }
      if(context.mode==='archive'&&g===70){
        gates[g].model.forEach((r,i)=>{
          const archived=context.archiveRows[i];assert.equal(archived.recorded.count,gates[g].observed[i].count);
          assert.equal(archived.recorded.n,gates[g].observed[i].n);
          const d=gates[g].observed[i].delay,ref=archived.recorded.delay;
          assert.ok(d===null?ref===null:Number.isFinite(ref)&&Math.abs(d-ref)<1e-7);
          assert.deepEqual(r,archived.after);
        });
      }
    }
  }
  return {schema:1,site:palm,mode:context.mode,start:snapshot.start,end:snapshot.end,clock:snapshot.time_basis,speed,
    sampling:{processedFrames:site.frames,observationGaps:site.observation_gaps},map:context.map,lateral:context.lateral,corridor,mappedEvidence,sources:context.sources,validBoundaryBins:valid,modelReason:reason||null,evidence,gates,frames:site.raw_frames,breaks:site.fragment_break_reasons};
}
if(require.main===module){
  const [snapshot,context,out]=process.argv.slice(2);
  fs.writeFileSync(out,JSON.stringify(calculate(read(snapshot),read(context)))+'\n',{flag:'wx',mode:0o600});
}
module.exports={measure,audit,calculate};
