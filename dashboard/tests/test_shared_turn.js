'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {release,makeRun}=require('../../scripts/sr436_shared_turn.cjs');
const {scores,verifyControl,compare,provenance}=require('../../scripts/sr436_shared_study.cjs');
const {experiment}=require('../../scripts/sr436_plaza_discharge.cjs');
const {prepareNovember,paths,root}=require('../../scripts/sr436_plaza_trace.cjs');
const cell={id:9,capacity:3,lanes:3,speed:12,dx:24};
const arm={stop:[9,9,9],phases:[1,2,1]};
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,[x,y].join(' vs '));

test('one blocked lane is reserved for a red left, preserving green movement ratios',()=>{
  // Stock 12, of which 5 are green. Old share 1.25, new share 2.
  const {rate,extra}=release(cell,arm,'GR',[3,7,2]);
  close(rate,.4);close(extra,.75);
  close(rate*3,1.2);close(rate*2,.8);
  // Vehicle availability, rather than the two open lanes, now binds.
  close(release(cell,arm,'GR',[1,10,1]).rate,.5);
  // Do not reduce a green offer already above the two-lane share.
  assert.deepEqual(release(cell,arm,'GR',[10,1,1]),{rate:.25,extra:0});
});

test('no treatment without supported green through and separate red left',()=>{
  for(const through of 'GRY?')for(const left of 'GRY?')if(through+left!=='GR')
    assert.deepEqual(release(cell,arm,through+left,[3,7,2]),{rate:.25,extra:0});
  for(const code of '?YR')assert.equal(release(cell,{...arm,phases:[1,2,3]},'GR'+code,[3,7,2]).extra,0);
  for(const stop of [[9,8,9],[8,9,9],[8,8,8]])assert.equal(release(cell,{...arm,stop},'GR',[3,7,2]).extra,0);
  assert.equal(release(cell,{...arm,phases:[1,1,1]},'GR',[3,7,2]).extra,0);
  assert.equal(release({...cell,lanes:1},arm,'GR',[3,7,2]).extra,0);
  assert.equal(release(cell,arm,'GR',[0,7,2]).extra,0);
  assert.equal(release(cell,arm,'GR',[3,0,2]).extra,0);
  assert.deepEqual(release(cell,arm,'GR',[0,0,0]),{rate:0,extra:0});
});

test('fractional vehicles satisfy speed and capacity bounds across the tested stock grid',()=>{
  for(const lanes of [2,3,4,5])for(const speed of [3,12,24])for(const n of [.01,1,3.4,8,15,45])
    for(const left of [.005,.125,.5,.98])for(const frac of [.01,.6,1]){
      const g=n*(1-left),through=g*frac;
      const v=release({...cell,lanes,speed},arm,'GR',[through,n*left,g-through]);
      const cap=cell.capacity,base=Math.min(speed*n/cell.dx,cap)*(1-left);
      const expected=Math.max(base,Math.min(g*speed/cell.dx,cap*(lanes-1)/lanes));
      close(v.rate*g,expected);close(v.extra,expected-base);
      assert.ok(v.rate*g<=cap+1e-8&&v.rate<=speed/cell.dx+1e-8&&v.extra>=0);
    }
});

function fake(){
  return ['westbound','eastbound'].map(direction=>({i:4,bin:1,direction,
    ref:{count:90,delay:15},phase:{count:92,delay:18},timed:{count:92,delay:13},
    reasons:{count:[],delay:[]}}));
}
test('lower delay requires both directions to protect count accuracy even if pooled counts improve',()=>{
  assert.ok(scores(fake()).pass);
  for(const j of [0,1]){
    const rows=fake();
    rows[j].timed.count+=.4;rows[1-j].timed.count=90;
    const out=scores(rows);
    assert.ok(!out.pass&&out.delay.change<0);
    assert.equal(out.fails[0],['west','east'][j]+' count error rose');
  }
  const same=fake();same[0].timed.delay=11;
  assert.ok(!scores(same).pass);
});
test('coverage loss, gain, missing directions and masks remain explicit',()=>{
  for(const k of ['count','delay'])for(const model of ['phase','timed']){
    const rows=fake();rows[0][model][k]=null;
    const result=scores(rows),v=k==='count'?result.west:result.delay;
    assert.equal(result.pass,false);
    assert.deepEqual(model==='phase'?v.gainedIds:v.lostIds,['4E/1']);
  }
  const rows=fake();rows[0].reasons.count=['demand input'];
  assert.equal(scores(rows).west.n,0);assert.equal(scores(rows).pass,false);
});

test('replay control matches archived 217-cell densities and 27 approaches over the first half',{
  skip:!Object.values(paths).every(f=>fs.existsSync(path.join(root,f)))
},()=>{
  const {net,profile,p}=prepareNovember();
  const run=makeRun(net,profile);
  const control=run.advance(6);
  verifyControl(control,experiment(net,profile,0).advance(6),p,6);
  const placebo=compare(control,control,p,1,6);
  assert.deepEqual(placebo.metrics.fails,['corridor delay did not fall']);
  assert.equal(placebo.main[0].activeSeconds,0);assert.equal(placebo.side[0].extraOffered,0);
  assert.equal(placebo.main[0].approaches,14);assert.equal(placebo.side[0].approaches,13);
  close(placebo.main[0].initialBacklog+placebo.side[0].initialBacklog,control.audit.initialOutside);
  assert.throws(()=>run.advance(6));assert.throws(()=>run.advance(5));assert.throws(()=>run.advance(13));
  assert.throws(()=>makeRun(net,profile.slice(1)));
  assert.ok(provenance()['scripts/sr436_shared_turn.cjs']);
  const bad=structuredClone(control);bad.bins['4E'][0].green++;
  assert.throws(()=>compare(control,bad,p,1,6));
});
