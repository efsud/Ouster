'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {create,target}=require('../../scripts/sr436_right_export.cjs');
const view=require('../static/florida-right-turn.js');
const {exportPairs,exportTurns}=require('../static/florida-shared-turn.js');
const ledger=require('../static/florida-error-ledger.js');
const {reading}=require('../static/florida-ledger-view.js');
const {root,paths}=require('../../scripts/sr436_plaza_trace.cjs');
const {file}=require('../../scripts/sr436_right_study.cjs');
const load=p=>JSON.parse(fs.readFileSync(p));
const archive=path.join(root,paths.dashboard);
const enabled=[file('later'),target,archive].every(f=>fs.existsSync(f));
const get=()=>view.adapt(load(target),load(archive));
test('right-turn map and errors reconcile to the sealed study without revising the phase clock',{skip:!enabled},()=>{
  assert.deepEqual(load(target),create());
  const p=get(),data=ledger.inspect(p);
  assert.equal(data.trial,'right');
  assert.equal(p.scores.full.delay.n,109);
  assert.ok(p.scores.early.pass&&!p.scores.later.pass&&!p.scores.full.pass);
  assert.match(view.headline(p),/11.34593 to 11.34660/);
  assert.match(reading(data,4,'westbound',7),/Right-turn trial/);
  assert.equal(p.scores.full.west.n,52);
  assert.equal(p.scores.full.east.n,36);
  assert.equal(ledger.omissions(data).length,17);
  for(let i=0;i<7;i++)for(const dir of ['eastbound','westbound'])for(let j=0;j<=12;j++){
    assert.doesNotMatch(view.focus(p,j,i,dir),/undefined|NaN|Infinity/);
    const arm=dir==='eastbound'?'W':'E',key=i+arm;
    const q=view.entry(p,i,arm,j);
    const bins=p.before.bins[key].filter((_,k)=>!j||k+1===j);
    assert.equal(q.unknown,bins.reduce((a,b)=>a+300-b.known,0));
  }
});
test('measured and unsupported approaches are distinguishable, including zero shares and the omitted arm',{skip:!enabled},()=>{
  const p=get();
  const v=view.entry(p,4,'E',0);
  assert.deepEqual([v.unknown,v.a.n,v.b.n],[71,45,41]);
  assert.equal(v.a.cap.toFixed(3),'7.487');
  assert.equal(view.entry(p,2,'S',0).status,'Omitted');
  assert.equal(view.entry(p,2,'E',0).status,'Zero share');
  assert.equal(view.entry(p,1,'W',0).status,'Insufficient sample');
  assert.equal(view.entry(p,5,'S',0).status,'Speed limited');
  assert.match(view.focus(p,0,2,'westbound'),/P6 · 476 s/);
  assert.match(view.focus(p,0,4,'westbound'),/170.27 → 171.45/);
  assert.match(view.focus(p,0,5,'eastbound'),/79.46 → 92.03/);
});
test('downloads retain masks, separate evidence windows, small signed effects and suppressed right offers',{skip:!enabled},()=>{
  const p=get(),csv=exportPairs(p);
  assert.equal(csv.trim().split('\r\n').length,169);
  assert.match(csv,/right_speed_limit_active_s/);
  assert.doesNotMatch(csv,/raised_offer_s/);
  const speed=view.exportEvidence(p).trim().split('\r\n');
  assert.equal(speed.length,337);
  assert.ok(speed.every(r=>r.split(',').length===21));
  assert.equal(exportTurns(p).trim().split('\r\n').length,973);
  const omitted=speed.filter(r=>r.includes('Omitted'));
  assert.equal(omitted.length,12);
  for(const line of omitted)assert.deepEqual(line.split(',').slice(3,6),['','','']);
  const html=view.focus(p,0,2,'westbound');
  assert.doesNotMatch(html,/P4 ·/);
  assert.match(html,/P2 · 248 s/);
  assert.equal(speed.filter(r=>r.includes('Speed limited')).length,72);
  assert.equal(ledger.exportPairs(ledger.inspect(p)).trim().split('\r\n').filter(x=>x.startsWith('"right"')).length,168);
});
test('reject incompatible masks, limits, ledgers, changed phase gaps or reordered sites',{skip:!enabled},()=>{
  const a=load(archive);
  for(const corrupt of [
    p=>p.scores.full.west.mask.pop(),
    p=>p.evidence[4].turns.E.early.cap+=1,
    p=>p.evidence[4].turns.E.later.cap=8,
    p=>p.before.ledger['4E'][0][0].start++,
    p=>p.evidence[2].channels[6][0]--,
    p=>p.phaseDelta=1,
    p=>p.evidence.reverse(),
    p=>p.after.bins['2E'][1].activeSeconds=1
  ]){
    const x=load(target);corrupt(x);assert.throws(()=>view.adapt(x,a));
  }
});
