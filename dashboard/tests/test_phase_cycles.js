'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {intervals,disjoint,audit,screen,counts,compact}=require('../../scripts/sr436_phase_cycles.cjs');
const {cycleMatches,describeCycles}=require('../static/florida-phase-slots.js');
const red='RRRRRRRR',main='RGRRRGRR',side='RRRGRRRG';
const cycle=[[20,main],[3,'RYRRRYRR'],[2,red],[17,side],[3,'RRRYRRRY'],[2,red]]
  .flatMap(([n,s])=>Array(n).fill(s));

test('reference labels merge only when both endpoints agree, with inclusive 40 and 360 s bounds',()=>{
  const ticks=Array(804).fill(red);
  for(const t of [1,41,401,762,801])ticks[t]=main;
  assert.deepEqual(intervals(ticks),[{lo:1,hi:41,refs:[2,6]},{lo:41,hi:401,refs:[2,6]}]);
  ticks[41]='RGRRRRRR';ticks[42]='RRRRRGRR';
  assert.deepEqual(intervals(ticks).map(v=>[v.lo,v.hi,v.refs[0]]),[[1,41,2],[1,42,6],[41,401,2],[42,401,6]]);
  ticks[40]='R?RRRRRR';
  assert.equal(intervals(ticks).some(r=>r.refs.includes(2)),false);
});

test('a repeated clock can be legal while contradicting the actual next indication',()=>{
  assert.equal(screen(cycle,main).complete,true);
  const changed=screen(cycle,'RGRRRRRR');
  assert.equal(changed.clean,true);assert.deepEqual(changed.mismatch,[6]);assert.equal(changed.complete,false);
  const gap=screen(cycle,'RG?RRGRR');
  assert.equal(gap.complete,false);assert.deepEqual(gap.unknown,[3]);assert.deepEqual(gap.mismatch,[]);
  assert.ok(screen(cycle.slice(0,22),main).wrap);
  const jump=cycle.slice();jump[8]=red;
  assert.ok(screen(jump,main).inside);
  const both=cycle.slice();both[8]='RGRGRGRG';
  assert.equal(screen(both,main).conflict,1);
  assert.equal(screen(cycle.concat(cycle),main).single,false);
});

test('fixed anchors use the real interval, reject invalid wraps and keep active equal-time constraints separate',()=>{
  const t=[red,...cycle,main],source={anchor:48,cycle:47};
  const [w]=intervals(t),r=audit(t,w,source,[[2,4]]);
  assert.equal(r.outside,true);assert.equal(r.both.edits,7);assert.equal(r.linked.edits,0);
  assert.equal(r.both.positive,2);assert.equal(r.both.negative,-5);
  assert.equal(counts([r]).bidirectional,1);
  const truncated=audit(t,{...w,hi:23},source);
  assert.equal(truncated.clean,false);assert.deepEqual(truncated.pass,[]);
  const gap=t.slice();gap[24]='RR?RRRRR';
  assert.equal(audit(gap,w,source).exact,0);
});

test('maximum disjoint support allows touching endpoints and does not double count staggered starts',()=>{
  const rows=[{lo:0,hi:100},{lo:10,hi:50},{lo:50,hi:90},{lo:15,hi:55}];
  assert.deepEqual(disjoint(rows),rows.slice(1,3));
  for(let mask=0;mask<16;mask++){
    const subset=rows.filter((_,i)=>mask&(1<<i));
    const search=(from,a)=>Math.max(0,...a.filter(r=>r.lo>=from).map(r=>1+search(r.hi,a)));
    assert.equal(disjoint(subset).length,search(0,subset));
  }
});

const read=file=>JSON.parse(fs.readFileSync(file));
const dir=path.join(__dirname,'../static'),file=k=>path.join(dir,'florida-simulation-phase-'+k+'.local.json');
const auditPath=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-source-cycles.json');
test('optional map data matches archived clocks, isolates Plaza repeat and counts each Essex pair once',
 {skip:![auditPath,file('study'),file('slots'),file('cycles')].every(f=>fs.existsSync(f))},()=>{
   const data=read(auditPath),map=read(file('study')).periods.nov,base=read(file('slots'));
   const clocks=map.evidence.map(s=>s.prior),shown=compact(data,clocks);
   assert.deepEqual(shown,read(file('cycles')));
   assert.equal(cycleMatches(shown,base),true);
   assert.equal(cycleMatches({...shown,clockHash:'wrong'},base),false);
   assert.equal(cycleMatches({...shown,start:shown.start+1},base),false);
   assert.throws(()=>compact(data,[...clocks].reverse()));
   assert.equal(shown.rows.reduce((s,r)=>s+r.windows,0),190);
   assert.equal(shown.rows.every(r=>!r.fullyKnown),true);
   assert.deepEqual(shown.rows.map(r=>r.pairs.length),[0,2,0,2,1,0,0]);
   const essex=shown.rows[3],plaza=shown.rows[4];
   assert.deepEqual(essex.pairs.map(p=>p.toMain),[5,8]);
   assert.equal(essex.pairs.every(p=>p.origins.length===2),true);
   assert.equal(essex.toMain,1);assert.equal(essex.outsideMain,1);
   assert.equal(shown.rows[1].outsideSide,0);
   assert.equal(plaza.toSide,1);assert.equal(plaza.outsideSide,0);
   assert.deepEqual(plaza.pairs[0].origins[0].mismatch,[6]);
   assert.match(describeCycles(shown.rows[6]),/No pair passed/);
   assert.match(describeCycles(essex),/eight-phase/);
   essex.pairs[0].toMain++;
   assert.equal(cycleMatches(shown,base),false);
});
