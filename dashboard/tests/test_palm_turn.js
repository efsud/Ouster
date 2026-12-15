'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const turn=require('../static/florida-palm-turn.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['westbound','plaza-cells','plaza-arrival-limits','plaza-coverage','palm-turn'].every(k=>fs.existsSync(file(k)));
function load(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const west=read('westbound');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:west.geometry},west.physics);
  const cells=require('../static/florida-plaza-cells.js').adapt(read('plaza-cells'),west,mesh);
  const study=require('../static/florida-plaza-arrivals.js').adapt(read('plaza-arrival-limits'),cells,west,mesh);
  const coverage=require('../static/florida-plaza-coverage.js').adapt(read('plaza-coverage'),study,cells);
  return [read('palm-turn'),west,study,coverage,mesh];
}
test('classifier boundary uses the map scale in both axes',()=>{
  const origin=[28.664,-81.374],g={origin,radius:35},ring=turn.circle(g);
  assert.equal(ring.length,97);
  assert.deepEqual(ring[0],ring.at(-1));
  for(const [lat,lng] of ring){
    assert.ok(Math.abs(Math.hypot(111000*(lat-origin[0]),97600*(lng-origin[1]))-35)<1e-7);
  }
});
test('extents keep the exit and the right turn separate',()=>{
  const origin=[28.664,-81.374],gate=[[0,0],[0,1]],plaza=[0,-1],nw=[[1,2],[2,1]],exit=[[0,.5],[1,.5]];
  const st={geometry:{origin,radius:35,exit:{line:exit},nw:{line:nw}}};
  const view=k=>turn.extent(st,k,plaza,gate);
  assert.deepEqual(view('turn'),[...turn.circle(st.geometry),...nw]);
  assert.deepEqual(view('exit'),[...gate,...exit]);
  assert.deepEqual(view('link'),[plaza,...exit,...nw,...turn.circle(st.geometry)]);
});
test('rejects stale masks, coordinate changes, timing contradictions and shifted flows',{skip},()=>{
  const [t,...args]=load();
  for(const edit of [
    r=>r.version++,r=>r.start--,r=>r.geometry.origin.reverse(),r=>r.geometry.nw.line[0].reverse(),
    r=>r.geometry.nw.way++,r=>r.geometry.exit.station=71,r=>r.geometry.nw.station=68,
    r=>r.geometry.radius++,r=>r.geometry.nw.distance++,r=>r.geometry.ws.classified=null,
    r=>r.flows.overlappingBlocks++,r=>r.flows.movements.NW++,r=>r.flows.totals.N--,
    r=>r.flows.bins.reverse(),r=>r.flows.bins[2].south++,r=>r.flows.bins[3].north=-1,
    r=>r.flows.bins[3].example.red8++,r=>r.flows.bins[7].example.supply++,
    r=>r.flows.bins[7].example=null,r=>r.flows.bins[9].example=structuredClone(r.flows.bins[3].example)
  ]){
    const r=structuredClone(t);
    edit(r);
    assert.throws(()=>turn.adapt(r,...args),/Inconsistent/);
  }
});
test('requires the corresponding existing CTM movement and phase',{skip},()=>{
  const [t,west,study,coverage,mesh]=load();
  const edge=mesh.edges.find(e=>e.from===177&&e.to===125);
  edge.phase=4;
  assert.throws(()=>turn.adapt(t,west,study,coverage,mesh),/Inconsistent/);
});
test('render all thirteen periods without borrowing signal evidence across periods',{skip},()=>{
  const t=turn.adapt(...load());
  for(const view of Object.keys(turn.views)){
    for(let i=0;i<=12;i++){
      const markup=turn.render(t,view,i),ex=t.flows.bins[i-1]?.example;
      assert.equal((markup.match(/aria-pressed="true"/g)||[]).length,1);
      assert.equal(markup.includes('reported red throughout'),!!ex&&ex.red4===ex.end-ex.start&&ex.red8===ex.end-ex.start&&ex.observed>ex.supply);
      assert.doesNotMatch(markup,/NaN|undefined|null/);
    }
  }
  assert.match(turn.render(t,'turn',0),/1 classified westbound right turn among 445/);
  assert.match(turn.render(t,'link',4),/42 recorded completions/);
  assert.match(turn.render(t,'exit',8),/12 recorded completions/);
  assert.match(turn.render(t,'exit',0),/actual volume is unknown/);
});
test('export keeps one local row per five minutes, blank unavailable evidence and quoted map attribution',{skip},()=>{
  const t=turn.adapt(...load()),rows=turn.csv(t).trimEnd().split('\r\n');
  assert.equal(rows.length,13);
  const unpack=row=>row.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.replace(/^"|"$/g,''));
  const headers=unpack(rows.shift());
  assert.equal(headers.length,30);
  rows.forEach((line,j)=>{
    const values=unpack(line),b=t.flows.bins[j];
    assert.equal(values.length,headers.length);
    const row=Object.fromEntries(headers.map((key,i)=>[key,values[i]]));
    assert.equal(row.zone,'America/New_York');
    assert.equal(+row.bin,j+1);
    assert.equal(+row.ctm_from_north,b.north);
    assert.equal(+row.ctm_from_south,b.south);
    assert.equal(+row.ctm_through,b.through);
    assert.equal(row.example_phase4_red_s,b.example?String(b.example.red4):'');
    assert.equal(row.example_ctm_supply_ceiling,b.example?String(b.example.supply):'');
    assert.equal(row.map_source,t.geometry.attribution);
    assert.equal(row.license,t.geometry.license);
  });
});
