'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {evaluate,summarize,crossing}=require('../../scripts/florida_hour_kpis.cjs');
const site={id:'A',station_m:0},snap={sites:[site]};
function evaluateOne(fragments,{green='G'.repeat(3600),coverage='1'.repeat(3600),edges=[],inclusive=true}={}){
 const nodes=fragments.map((points,id)=>({site:'A',id,tr:{source_key:['s',String(id),'2'],direction:'eastbound',class_type:'2',movement:{turn:'straight'},points}}));
 const next=new Map(),incoming=new Set();
 for(const [a,b,p] of edges){next.set(a,{b,path:{direction:'eastbound',points:p},sites:['A']});incoming.add(b);}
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
