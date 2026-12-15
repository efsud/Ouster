'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),path=require('node:path'),fs=require('node:fs');
const coverage=require('../static/florida-ctm-coverage.js');
const cases=require('../static/florida-ctm-choice.js');
const files=['westbound','local-approaches','discharge','plaza-clock']
  .map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=files.some(f=>!fs.existsSync(f));
const close=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-8,x+' vs '+y);
function load(){
  const [west,adj,ramps,clock]=files.map(f=>JSON.parse(fs.readFileSync(f)));
  return cases.adapt(west,require('../static/florida-approach-review.js').adapt(adj,west),ramps,clock);
}
const input=(n,mae)=>({n,mae,total:n?mae*n:0});
const record=(a,b,c,d)=>({nov:input(a,b),dec:input(c,d)});
test('keep each site mean, limit the weight and exclude unsupported comparisons',()=>{
  const rr=[record(4,2,1,5),record(2,4,3,1),record(0,null,3,7),record(1,0,0,null)];
  const snapshot=structuredClone(rr),g=coverage.summarize(rr);
  assert.deepEqual(rr,snapshot);
  assert.deepEqual(g.rows.map(r=>r.weight),[1,2,0,0]);
  assert.equal(g.shared,2);
  assert.equal(g.weight,3);
  close(g.nov.mae,16/7);close(g.dec.mae,29/7);
  close(g.nov.fixed,10/3);close(g.dec.fixed,7/3);
  assert.deepEqual(g.rows.map(r=>r.contribution),[1,-2,null,null]);
  assert.equal(g.dec.extraN,3);assert.equal(g.dec.extraMae,7);
  assert.equal(g.nov.extraN,1);assert.equal(g.nov.extraMae,0);
});
test('a zero measured error and absence of any supported comparison remain different',()=>{
  const none=coverage.summarize([record(0,null,2,0)]);
  assert.equal(none.nov.mae,null);
  assert.equal(none.dec.mae,0);
  assert.equal(none.nov.fixed,null);assert.equal(none.dec.fixed,null);
  assert.equal(none.rows[0].contribution,null);
  const zero=coverage.summarize([record(2,0,1,0)]);
  assert.equal(zero.nov.fixed,0);assert.equal(zero.rows[0].contribution,0);
});
test('fixed weights are symmetric in the two dates, and contributions reverse',()=>{
  let seed=123;
  const draw=()=>((seed=seed*48271%2147483647)%13);
  for(let run=0;run<200;run++){
    const rows=Array.from({length:14},()=>record(draw(),draw(),draw(),draw()));
    const f=coverage.summarize(rows),r=coverage.summarize(rows.map(({nov,dec})=>({nov:dec,dec:nov})));
    assert.equal(f.shared,r.shared);
    close(f.nov.fixed,r.dec.fixed);
    close(f.dec.fixed,r.nov.fixed);
    for(const [j,entry] of f.rows.entries()){
      if(entry.weight)close(entry.contribution,-r.rows[j].contribution);
      else assert.equal(r.rows[j].contribution,null);
    }
  }
});
test('compare only the retained physical model, without changing any source values',{skip},()=>{
  const choices=load(),before=JSON.stringify(choices),g=coverage.adapt(choices);
  assert.equal(JSON.stringify(choices),before);
  assert.deepEqual(coverage.keys.map(k=>[g[k].shared,g[k].weight]),[[3,35],[5,51],[10,107],[4,47],[6,60]]);
  assert.deepEqual([g.east.nov.n,g.east.dec.n,g.west.nov.n,g.west.dec.n,g.delay.nov.n,g.delay.dec.n],[36,43,52,57,109,124]);
  assert.deepEqual(g.east.dec.extra,['Renaissance Dr EB','Essex Ave EB']);
  assert.equal(g.east.dec.extraN,8);
  close(g.east.dec.extraMae,65.7021973761);
  close(g.east.nov.fixed,20.138787434);close(g.east.dec.fixed,19.913929272);
  close(g.delay.nov.fixed,11.406507942);close(g.delay.dec.fixed,13.767575699);
  assert.ok(g.east.dec.mae>g.east.nov.mae&&g.east.dec.fixed<g.east.nov.fixed);
  assert.ok(g.delay.dec.fixed>g.delay.nov.fixed);
  const hh=g.westDelay.rows[1];
  assert.equal(hh.weight,0);assert.equal(hh.nov.mae,null);assert.equal(hh.dec.mae,null);
  assert.equal(g.delay.rows.length,14);
  for(const key of coverage.keys){
    const v=g[key],readout=coverage.detail(g,key);
    assert.doesNotMatch(readout,/undefined|NaN|null/);
    assert.match(readout,/Leaving out one shared approach at a time/);
    assert.equal(readout.includes('sign depends'),v.range[0]<0&&v.range[1]>0);
    assert.equal((readout.match(/#detail/g)||[]).length,2*v.rows.length);
    for(const day of ['nov','dec']){
      let weighted=0;
      for(const row of v.rows){
        const bin=row[day],picked=choices[day].items[0].rows.filter(r=>r.i===row.i&&r.direction===row.dir&&!r.reasons[row.k].length);
        assert.deepEqual(bin.bins,picked.map(p=>p.bin));
        if(!picked.length){assert.equal(bin.mae,null);continue;}
        const actual=picked.reduce((s,r)=>s+Math.abs(r.timed[row.k]-r.ref[row.k]),0)/picked.length;
        close(bin.mae,actual);
        weighted+=row.weight*actual;
      }
      close(weighted/v.weight,v[day].fixed);
    }
  }
  // No adjustment or rejected trial should enter this diagnostic.
  choices.nov.items[1].rows[0].timed.delay=999;
  choices.dec.items[1].rows[4].timed.count=888;
  choices.nov.items[2].rows[1].timed.count=777;
  assert.deepEqual(coverage.adapt(choices),g);
});
test('reject drift in masks, identity, balance, reference period or chronology',{skip},()=>{
  const choices=load();
  for(const fn of [
    c=>c.dec.sites.reverse(),c=>c.dec.items[0].id='adjusted',c=>c.nov.items[0].mass=1,
    c=>c.nov.items[0].rows[0].bin++,c=>c.nov.items[0].rows[0].boundary=false,
    c=>c.nov.items[0].rows[0].start++,c=>c.dec.items[0].rows[1].reasons.delay.push('wrong mask'),
    c=>c.dec.items[0].results.full.s.west.n--,c=>c.nov.items[0].rows[0].known=0
  ]){
    const copy=structuredClone(choices);
    fn(copy);assert.throws(()=>coverage.adapt(copy),/Incompatible/);
  }
});
test('CSV lists a single row per metric and approach, with blank unsupported errors',{skip},()=>{
  const g=coverage.adapt(load()),lines=coverage.csv(g).trimEnd().split('\r\n');
  const unpack=s=>s.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.replace(/^"|"$/g,''));
  const header=unpack(lines.shift()),seen=new Set();
  assert.equal(header.length,18);assert.equal(lines.length,28);
  for(const line of lines){
    const values=unpack(line);
    assert.equal(values.length,header.length);
    const r=Object.fromEntries(header.map((h,j)=>[h,values[j]]));
    const dir=r.direction==='westbound'?'west':'east',key=dir+(r.metric==='delay'?'Delay':'');
    const group=g[key],row=group.rows.find(x=>x.name===r.approach);
    seen.add(key+r.approach);
    assert.equal(r.nov24_mae,row.nov.n?String(row.nov.mae):'');
    assert.equal(r.dec10_mae,row.dec.n?String(row.dec.mae):'');
    assert.equal(r.nov24_scored_bins,row.nov.bins.join(' '));
    assert.equal(r.dec10_scored_bins,row.dec.bins.join(' '));
    assert.equal(+r.common_weight,row.weight);
    assert.equal(+r.direction_weight_sum,group.weight);
    assert.equal(r.direction_contribution,row.weight?String(row.contribution):'');
    assert.equal(r.direction_change_without_approach,row.weight?String(row.without):'');
    if(r.metric==='delay'&&row.weight){
      const both=g.delay.rows.find(a=>a.name===row.name&&a.dir===row.dir);
      close(+r.corridor_delay_change_without_approach,both.without);
    }else assert.equal(r.corridor_delay_change_without_approach,'');
    if(row.weight&&r.metric==='delay')close(+r.corridor_delay_contribution,row.contribution*group.weight/g.delay.weight);
    else assert.equal(r.corridor_delay_contribution,'');
  }
  assert.equal(seen.size,28);
});

test('omitting one approach keeps the other weights proportional and can reverse the entry trend',{skip},()=>{
  const groups=coverage.adapt(load());
  for(const key of coverage.keys){
    const data=groups[key],changes=[];
    for(const r of data.rows){
      if(!r.weight){assert.equal(r.without,null);continue;}
      const left=data.rows.filter(a=>a!==r&&a.weight);
      const after=coverage.summarize(left);
      const change=after.dec.fixed-after.nov.fixed;
      close(r.without,change);changes.push(change);
    }
    close(data.range[0],Math.min(...changes));close(data.range[1],Math.max(...changes));
  }
  assert.ok(groups.east.range[0]<0&&groups.east.range[1]>0);
  assert.ok(groups.west.range[0]<0&&groups.west.range[1]>0);
  assert.ok(groups.delay.range[0]>0&&groups.eastDelay.range[0]>0);
});
