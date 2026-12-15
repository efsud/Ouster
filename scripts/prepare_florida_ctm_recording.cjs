/* Reduce one matching local snapshot, simulation input and KPI export to a
 * reproducible study recording. The output contains no individual tracks. */
'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {evaluate}=require('./florida_hour_kpis.cjs');

const directions={W:'eastbound',E:'westbound'};
const vehicles=new Set(['1','2','3','4','5','6','7','8','9','15']);
const sum = a => a.reduce((x,y)=>x+y,0);
function pack(snapshot, reference, network){
  assert.equal(snapshot.start,reference.start,'Snapshot and reference start differ');
  assert.equal(snapshot.end,reference.end,'Snapshot and reference end differ');
  assert.equal(network.start,reference.start,'Network and reference start differ');
  assert.equal(network.end,reference.end,'Network and reference end differ');
  assert.equal(network.end-network.start,3600);
  assert.equal(network.sites.length,7);
  const nodes=[];
  for(const s of snapshot.sites){
    for(const tr of s.tracks){
      if(!tr.method && vehicles.has(String(tr.class_type)) &&
        Object.values(directions).includes(tr.direction) && tr.points.length>=2)
        nodes.push({id:nodes.length,site:s.id,tr});
    }
  }
  assert.equal(nodes.length,reference.observedFragments,'Observed snapshot differs from published reference');
  const events=evaluate(snapshot,{nodes},{},false,null);
  const targets={},movementCounts={};
  for(const [i,site] of network.sites.entries()){
    const source=snapshot.sites.find(s=>s.id===site.id);
    assert.ok(source && Math.abs(source.station_m-site.station)<.01,'Station mismatch');
    const movements=source.movement_summary.movements;
    for(const [arm,a] of Object.entries(site.approaches)){
      const key=i+arm;
      movementCounts[key]=Array.from(a.destinations,dest=>{
        const movement=movements.find(m=>m.movement===arm+dest);
        return movement?.observed_tracks??0;
      });
      if(!directions[arm])continue;
      const d=directions[arm],records=events.get(site.id+'|'+d).events;
      const modes=Object.fromEntries(['observed','inclusive'].map(mode=>[
        mode,reference.spatial[mode].sites[site.id][d].bins]));
      const speed=reference.sites.find(s=>s.id===site.id).directions[d].mph*.44704;
      assert.ok(Math.abs(speed-a.speed)<1e-6,'Different free-flow speeds in model and reference');
      targets[key]=Array.from({length:12},(_,j)=>{
        const start=300*j,end=start+300;
        const crossing=t=>Number.isFinite(t)&&t>=start&&t<end;
        const stops=records.filter(e=>crossing(e.arrival));
        const complete=stops.filter(e=>Number.isFinite(e.ent)&&e.ent<=e.arrival);
        const entries=records.filter(e=>crossing(e.entry)).length;
        const samples={};
        for(const [mode,bins] of Object.entries(modes)){
          assert.equal(bins.length,12);
          const b=bins[j];
          samples[mode]={count:b.used.volume?b.entries:null,delay:b.v.control,n:b.controlN,coveredSeconds:b.queueN};
        }
        const obs=samples.observed;
        if(obs.count!==null){
          assert.equal(obs.count,entries,'Directional entry tally differs from archive');
          assert.equal(obs.n,complete.length,'Completed traversals differ from archive');
          if(obs.n)assert.ok(Math.abs(obs.delay-sum(complete.map(e=>e.arrival-e.ent-60/speed))/obs.n)<1e-7);
        }
        return {...samples,stopCrossings:stops.length,completed:complete.length};
      });
    }
  }
  return {start:reference.start,end:reference.end,clock:snapshot.time_basis,
    network,targets,movementCounts};
}
if(require.main===module){
  const [snapshot,kpis,net,output]=process.argv.slice(2);
  if(!output)throw Error('Usage: node scripts/prepare_florida_ctm_recording.cjs SNAPSHOT KPI SIMULATION_INPUT OUTPUT');
  const read=p=>JSON.parse(fs.readFileSync(p));
  const packed=pack(read(snapshot),read(kpis),read(net));
  fs.writeFileSync(output,JSON.stringify(packed)+'\n',{flag:'wx',mode:0o600});
}
module.exports={pack};
