'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const ui=require('../static/florida-plaza-cells.js');
const file=k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json');
const skip=!['westbound','plaza-cells','plaza-clock','discharge'].every(k=>fs.existsSync(file(k)));
function load(){
  const read=k=>JSON.parse(fs.readFileSync(file(k)));
  const west=read('westbound'),raw=read('plaza-cells');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:west.geometry},west.physics);
  const clock=require('../static/florida-plaza-clock.js').adapt(read('plaza-clock'),west);
  const ramps=require('../static/florida-discharge-review.js').adapt(read('discharge'),west);
  return {west,raw,mesh,clock,ramps};
}
test('cell location is measured upstream of the signal',()=>{
  assert.equal(ui.length({start:-50,end:-30}),'50 → 30 m');
});
test('rejects altered section positions, recorded masks, elapsed times or any simulation',{skip},()=>{
  const {raw,west,mesh,clock,ramps}=load(),copy=JSON.stringify(west);
  for(const edit of [
    p=>p.cells[1].id++,p=>p.cells[1].end++,p=>p.cells[0].lanes--,p=>p.start++,
    p=>p.tags.rows[3].n--,p=>p.tags.rows[7].observed++,p=>p.tags.rows[4].timed++,p=>p.tags.full.n++,
    p=>p.flags[0].reasons=[],p=>p.flags[0].gap=!p.flags[0].gap,p=>p.windows.pop(),
    p=>p.windows[0].first=2,p=>p.windows[2].through[0]=1e8,p=>p.windows[1].minimum[2]--,
    ...Object.keys(ui.names).map(name=>p=>p.windows[1].simulated[name][1]++)
  ]){
    const changed=structuredClone(raw);edit(changed);
    assert.throws(()=>ui.adapt(changed,west,mesh,clock,ramps),/Inconsistent/);
  }
  assert.equal(JSON.stringify(west),copy);
});
test('all controls retain their own integrated time and the same timed ordering limits',{skip},()=>{
  const {raw,west,mesh,clock,ramps}=load(),st=ui.adapt(raw,west,mesh,clock,ramps);
  assert.equal(st.bySpan.size,78);
  assert.equal(ui.adapt(raw,west,mesh).bySpan.size,78);
  for(const k of Object.keys(ui.names))for(let i=0;i<=12;i++){
    const html=ui.render(st,k,i,133,true),w=ui.span(st,i);
    assert.equal((html.match(/data-plaza-locate=/g)||[]).length,3);
    assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
    assert.equal((html.match(/<tr class="current"/g)||[]).length,i?1:0);
    assert.ok(html.includes(w.n+' complete paths'));
    assert.match(html,/2\.947 s\/vehicle/);
    assert.match(html,/3\.073/);
    assert.ok(html.includes(ui.names[k]));
  }
  const html=ui.render(st,'timed',0,133,false);
  assert.match(html,/2,712\.4/);assert.match(html,/1,869\.8/);assert.match(html,/842\.6 below/);
  assert.match(ui.render(st,'timed',10,133,false),/Unscored · weak two-gate visibility/);
  assert.equal(ui.csv(st).trim().split('\r\n').length,1171);
});
