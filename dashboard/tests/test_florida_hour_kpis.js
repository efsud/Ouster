'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate,summarize,crossing}=require('../../scripts/florida_hour_kpis.cjs');
const site={id:'A',station_m:0},snap={sites:[site]};
function evaluateOne(fragments,{green='G'.repeat(3600),coverage='1'.repeat(3600),edges=[],inclusive=true}={}){
 const nodes=fragments.map((points,id)=>({site:'A',id,tr:{source_key:['s',String(id),'2'],direction:'eastbound',class_type:'2',movement:{turn:'straight'},points}}));
 const next=new Map(),incoming=new Set();
 for(const [a,b,p,props] of edges){next.set(a,{b,path:{direction:'eastbound',points:p,...props},sites:['A']});incoming.add(b);}
 return [...evaluate(snap,{nodes,next,incoming},{'A|eastbound':{lanes:2,mph:40,covered:coverage,states:green}},inclusive).values()][0];
}
const trip=[[1,-75,10],[3,-65,5],[5,-60,2.5],[7,-60,0],[9,-45,7.5],[11,-25,10],[13,-5,10],[15,5,5]];
test('virtual gates, stopped delay, release during the same green and volume denominators',()=>{
 const a=evaluateOne([trip]),h=summarize([a],0,300);assert.equal(h.stoppedN,1);assert.equal(h.v.stopped,4);
 assert.equal(h.entries,1);assert.equal(h.v.volume,12);assert.equal(h.arrivals,1);assert.equal(h.v.aog,100);
 assert.equal(h.departures,1);assert.equal(h.v.discharge,6);assert.equal(h.controlN,1);
 assert(Math.abs(h.v.control-(12.5-2-60/(40*.44704)))<1e-7);
 const b=evaluateOne([trip],{green:'R'.repeat(8)+'G'.repeat(3592)});
 assert.equal(summarize([b],0,300).departures,0);
 assert.equal(crossing([0,-10],[1,-20],-12),null);
});
test('censored observations can count a gate crossing and a connected estimate can complete a traversal',()=>{
 const first=trip.slice(0,4),last=trip.slice(5);
 const setup={edges:[[0,1,[first.at(-1),trip[4],last[0]]]]};
 const observed=summarize([evaluateOne([first,last],{...setup,inclusive:false})],0,300);
 const modeled=summarize([evaluateOne([first,last],setup)],0,300);
 assert.equal(observed.v.control,null);assert.equal(observed.entries,1);assert.equal(modeled.controlN,1);assert.equal(modeled.entries,1);
});
test('missing signals or frame coverage produce gaps and a visible disjoint slow object produces zero anchored queue',()=>{
 const a=evaluateOne([[[1,-67,0],[3,-66,0]]],{green:'?'.repeat(3600)}),h=summarize([a],0,300);
 assert.equal(a.queue[2],0);assert.equal(h.v.aog,null);assert.equal(h.v.split,null);assert.equal(h.v.discharge,null);
 const b=evaluateOne([trip],{coverage:'0'.repeat(3600)});
 assert.equal(summarize([b],0,300).v.volume,null);assert.equal(summarize([b],0,300).v.queue,null);
});
test('split failure uses complete green-end cycles and a queue anchored at the stop gate',()=>{
 const green=('G'.repeat(30)+'R'.repeat(30)).repeat(60);
 const a=evaluateOne([[[88,-11,0],[90,-11,0],[92,-11,0]]],{green});
 const h=summarize([a],0,120);assert.equal(h.cycles,1);assert.equal(h.v.split,100);
 assert.equal(summarize([a],60,120).v.split,null);
});

test('upstream projection and stop line classify the same timed through vehicles',()=>{
 const a=evaluateOne([trip],{green:'R'.repeat(8)+'G'.repeat(3592)});
 const h=summarize([a],0,300);
 assert.equal(h.upstreamGreen,0);assert.equal(h.pairedStopGreen,1);
 assert.equal(h.v.upstreamAog,0);assert.equal(h.v.pairedStopAog,100);
 assert.deepEqual(h.arrivalCounts,[{approach:'A|eastbound',arrivals:1,green:1,paired:1,upstreamGreen:0,pairedStopGreen:1}]);
 for(const k of ['control','stopped','volume','queue','aog','pairedStopAog','upstreamAog','discharge'])
  assert.deepEqual(h.contributors[k],['A|eastbound']);
 assert.deepEqual(h.contributors.split,[]);
 for(const change of [e=>{e.entryTimed=false;},e=>{e.ent=null;},e=>{e.ent=e.near+1;}]){
  const copy=structuredClone(a);change(copy.events.find(e=>e.near!=null));
  const missing=summarize([copy],0,300);
  assert.equal(missing.v.aog,100);assert.equal(missing.v.upstreamAog,null);assert.equal(missing.pairedArrivals,0);
  assert.deepEqual(missing.contributors.upstreamAog,[]);
 }
 for(const modify of [a=>{a.attr.mph=null;},a=>{a.attr.states='G'.repeat(5)+'?'+'G'.repeat(3594);}]){
  const copy=structuredClone(a);modify(copy);
  const missing=summarize([copy],0,300);
  assert.equal(missing.v.pairedStopAog,null);assert.equal(missing.v.aog,100);
 }
});
test('paired events use the near-line bin and pool directional counts',()=>{
 const a=evaluateOne([trip]);
 const b=structuredClone(a);b.site={id:'B'};b.d='westbound';
 const event={ent:296,near:305,nearTimed:true,entryTimed:true,through:true};
 a.events=[event];a.attr.states='R'.repeat(300)+'G'.repeat(3300);
 b.events=[event,{...event,ent:297,near:307}];
 assert.equal(summarize([a,b],0,300).pairedArrivals,0);
 const h=summarize([a,b],300,600);
 assert.equal(h.pairedArrivals,3);assert.equal(h.upstreamGreen,2);assert.equal(h.pairedStopGreen,3);
 assert.equal(h.v.upstreamAog,100*2/3);
 assert.deepEqual(h.contributors.upstreamAog,['A|eastbound','B|westbound']);
 const end=structuredClone(b);end.events=[{...event,ent:3598,near:3599}];
 assert.equal(summarize([end],3300,3600).pairedArrivals,0);
});

test('a linked estimate can supply an upstream gate when its timing is usable',()=>{
 const start=[[-2,-90,5],[0,-80,5]],end=trip.slice(1);
 const bridge=[start.at(-1),end[0]];
 const count=(inclusive,uncertain)=>{
  const a=evaluateOne([start,end],{inclusive,edges:[[0,1,bridge,{timing_uncertain:uncertain}]]});
  return summarize([a],0,300);
 };
 assert.equal(count(false,false).pairedArrivals,0);
 assert.equal(count(true,false).pairedArrivals,1);
 const uncertain=count(true,true);
 assert.equal(uncertain.arrivals,1);assert.equal(uncertain.pairedArrivals,0);
});

const {inspect,queueDelayTrend}=require('../static/florida-kpi-checks.js');
test('paired cumulative-count area includes the full crossing if entry preceded the bin',()=>{
 const a=evaluateOne([trip]);
 const e=a.events.find(e=>e.arrival!=null);
 a.events=[{...e,ent:296,arrival:306,leave:308,stopped:2},{...e,ent:304,arrival:310,leave:312,stopped:0}];
 const h=summarize([a],300,600);
 assert.equal(h.audit.occupancyVehicleSeconds,16);
 assert.equal(h.audit.stoppedOutsideTraversal,0);
 assert(Math.abs((16-h.audit.freeFlowVehicleSeconds)/2-h.v.control)<1e-9);
});

test('period checks distinguish bad totals, missing evidence, true zeros and uncertain entry movements',()=>{
 const a=evaluateOne([trip]), b={...a,d:'westbound'};
 const groups=Object.fromEntries(Object.entries({corridor:[a,b],eastbound:[a],westbound:[b]}).map(([key,apps])=>[
  key,{hour:summarize(apps,0,3600),bins:Array.from({length:12},(_,i)=>summarize(apps,i*300,(i+1)*300))}]));
 const byName=(name,scope='corridor',bin=-1)=>inspect(groups,scope,bin).find(r=>r.name===name);
 assert.equal(byName('Delay from cumulative counts').state,'Agrees');
 assert.equal(byName('Pooled control delay').state,'Agrees');
 assert.equal(byName('Turning movements at entry').state,'Within 5%');
 assert.equal(byName('Visible queue length').state,'Within bounds');
 assert.equal(byName('Failed cycles').state,'Unavailable');
 assert.equal(byName('Approach entry rate','eastbound',2).state,'Agrees');
 assert.equal(byName('Upstream arrivals on green','eastbound',2).state,'Unavailable');
 const h=groups.corridor.hour;
 h.entries++;h.arrivalCounts[0].pairedStopGreen+=2;
 assert.equal(byName('Entries across directions').state,'Review');
 assert.equal(byName('Arrivals by intersection').state,'Review');
 h.entries--;h.audit.turns[0].straight--;h.audit.turns[0].unknown++;
 assert.equal(byName('Turning movements at entry').state,'Check labels');
 h.v.queue=1;
 assert.equal(byName('Visible queue length').state,'Review');
 delete h.audit;
 assert.equal(byName('Delay from cumulative counts').state,'Unavailable');
});

test('correlation requires variation and matching contributors',()=>{
 const bin=(x,y)=>({v:{control:x,queue:y},controlN:15,contributors:{control:['A'],queue:['A']}});
 const group={bins:[bin(2,0),bin(3,0),bin(5,0)]};
 assert.match(queueDelayTrend(group),/undefined/);
 group.bins.forEach(b=>b.v.queue=b.v.control*2);
 assert.match(queueDelayTrend(group),/r = 1 across 3/);
 group.bins[0].contributors.queue=['B'];
 assert.match(queueDelayTrend(group),/differ/);
});

test('integrated slow-vehicle counts include overlapping, fractional and cross-bin intervals from the stop cohort',()=>{
 const shifted=(start)=>trip.map(([t,x,v])=>[start+t,x,v]);
 const a=evaluateOne([shifted(294.75),shifted(296.25)]);
 const makeGroups=()=>({eastbound:{hour:summarize([a],300,600)}});
 const groups=makeGroups(),h=groups.eastbound.hour;
 assert.equal(h.stoppedN,2);assert.equal(h.audit.slowVehicleSeconds,8);
 const status=()=>inspect(groups,'eastbound').find(r=>r.name==='Stopped delay from slow-vehicle counts').state;
 assert.equal(status(),'Agrees');
 h.audit.slowVehicleSeconds-=1;assert.equal(status(),'Review');
 delete h.audit.slowVehicleSeconds;assert.equal(status(),'Unavailable');
 const zero=evaluateOne([trip.map(([t,x])=>[t,x,10])]);
 const z=summarize([zero],0,300);assert.equal(z.audit.slowVehicleSeconds,0);assert.equal(z.stoppedN,1);
 const broken=trip.map(([t,x,v],i)=>[t+(i>=4?5:0),x,v]);
 const censored=summarize([evaluateOne([broken])],0,300);
 assert.equal(censored.stoppedN,0);assert.equal(censored.audit.slowVehicleSeconds,0);
});

test('the same through arrivals explain both green switches and the net change',()=>{
 const a=evaluateOne([trip]);
 const b=evaluateOne([trip],{green:'R'.repeat(8)+'G'.repeat(3592)});
 const c=evaluateOne([trip],{green:'G'.repeat(8)+'R'.repeat(3592)});
 const h=summarize([a,b,c],0,300),groups={eastbound:{hour:h}};
 const status=()=>inspect(groups,'eastbound').find(r=>r.name==='Green changes for the same arrivals').state;
 assert.deepEqual([h.pairedArrivals,h.upstreamGreen,h.pairedStopGreen,h.audit.toGreen,h.audit.fromGreen],[3,2,2,1,1]);
 assert.equal(status(),'Agrees');
 h.audit.toGreen++;assert.equal(status(),'Review');
 delete h.audit.toGreen;assert.equal(status(),'Unavailable');
});
