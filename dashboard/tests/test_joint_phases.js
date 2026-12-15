'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {half,controls,analyze,gapStats}=require('../../scripts/sr436_joint_phases.cjs');
const pattern='RGYRGYR';
const repeat=s=>s.repeat(Math.ceil(1800/s.length)).slice(0,1800);
const stream=(...sequences)=>Array.from({length:3600},(_,i)=>sequences.map(s=>s[i]).join('').padEnd(8,'?'));
const two=repeat('RGGY')+repeat('RGGY');

test('count adjacent transitions and complete cycles only where both colors are known',()=>{
  const h=half(pattern,pattern);
  assert.equal(h.cycles,2);assert.equal(h.changes,6);assert.equal(h.starts,2);
  assert.deepEqual(h.target,{G:2,Y:2,R:3});assert.equal(h.status,'same');
  assert.equal(half('R?YRGYR',pattern).cycles,1);
  assert.equal(half(pattern,'RGY?GYR').cycles,0);
  assert.equal(half('G?G','G?G').status,'constant');
  assert.equal(half('???','GGG').status,'unsupported');
  assert.equal(half('RGRGR','RGRGR').status,'short');
  assert.equal(half('RGYR','RGYR').status,'short');
  assert.throws(()=>half('GG','R'));
  assert.throws(()=>half('RR-','GGG'));
});
test('score proxy-green and missed-green seconds separately from red/yellow mismatches',()=>{
  const h=half('GRGGYR??','RYGGYGG?');
  assert.equal(h.falseGreen,1);assert.equal(h.missedGreen,1);
  assert.equal(h.different,3);assert.equal(h.status,'different');assert.equal(h.known,6);
  assert.deepEqual(gapStats('G?RY?','???RG'),{known:1,different:1,falseGreen:0,missedGreen:0,
    bothUnknown:1,onlyTargetUnknown:2,sourceGreen:1});
});
test('negative controls use common triplets, without wrap or crossing the time split',()=>{
  const t='R'.repeat(15)+'G'.repeat(15)+'R'.repeat(15);
  const r=controls(t,t);
  assert.deepEqual(r.map(q=>q.lag),[-15,0,15]);
  assert.deepEqual(r.map(q=>q.known),[15,15,15]);
  assert.deepEqual(r.map(q=>q.missedGreen),[15,0,15]);
  assert.deepEqual(controls('?'+t.slice(1),t).map(q=>q.known),[14,14,14]);
  assert.deepEqual(controls(t,t.slice(0,16)+'?'+t.slice(17)).map(q=>q.known),[14,14,14]);
  assert.deepEqual(controls('RGYR','RGYR').map(q=>q.known),[0,0,0]);
});
test('freeze early eligibility without looking at later discrepancies or signals recovered after selection',()=>{
  const x=stream(two,two.slice(0,2001)+'R'+two.slice(2002),two);
  const p=analyze(x,x);
  assert.equal(p.pairs.length,56);
  assert.equal(p.pairs[0].selected,true);assert.equal(p.pairs[0].confirmed,false);
  assert.ok(p.pairs[0].diagnostic);
  assert.equal(p.pairs[2].selected,false);
  assert.ok(p.pairs[2].diagnostic.every(q=>q.known===0));
  const raw=stream(two,'?'+two.slice(1)),recovered=stream(two,'Y'+two.slice(1));
  const b=analyze(raw,recovered).pairs[0];
  assert.equal(b.confirmed,true);assert.equal(b.consistent,false);
  assert.equal(b.addedDisagreements,1);
  assert.throws(()=>analyze(recovered,raw),/Original color changed/);
  assert.throws(()=>analyze(raw.slice(1),raw));
});
test('one gap with multiple sources counts only once, and source conflict cannot propose green',()=>{
  const missing='?'+two.slice(1);
  const x=stream(missing,two,two,'G'+two.slice(1));
  const a=analyze(x,x).phases[0];
  assert.deepEqual(a.valid,[2,3,4]);assert.equal(a.withPeer,1);
  assert.equal(a.conflict,1);assert.equal(a.withGreen,0);
  const y=stream(missing,'G'+two.slice(1),'G'+two.slice(1));
  const b=analyze(y,y).phases[0];
  assert.equal(b.withPeer,1);assert.equal(b.withGreen,1);
  assert.equal(analyze(y,stream('G'+two.slice(1),'G'+two.slice(1),'G'+two.slice(1))).phases[0].withPeer,0);
});
test('a cycle straddling the half boundary provides no complete sequence to either half',()=>{
  const split='?'.repeat(1798)+'RGYR'+'?'.repeat(1798);
  const x=stream(split,split);
  const item=analyze(x,x).pairs[0];
  assert.equal(item.early.cycles,0);assert.equal(item.later.cycles,0);
  assert.equal(item.selected,false);
});
