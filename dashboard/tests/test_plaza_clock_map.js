'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const view=require('../static/florida-plaza-clock.js');
const shared=require('../static/florida-discharge-review.js');
const {build,published}=require('../../scripts/sr436_plaza_clock_map.cjs');
const inputs=[published,...['westbound','local-approaches'].map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'))];
const skip=inputs.some(f=>!fs.existsSync(f));
const read=()=>inputs.map(f=>JSON.parse(fs.readFileSync(f)));

test('show a hypothetical phase separately from the fixed scoring and replay clocks',()=>{
  const r={through:2,known:241,replayKnown:255,addGreen:15,addYellow:2};
  assert.match(view.signal([r]),/241 s for scoring.*255 s reported.*45 s unknown.*15 s green and 2 s yellow.*28 s unknown/);
  assert.match(view.signal([r,r]),/482 s for scoring.*510 s reported.*90 s unknown.*56 s unknown/);
  assert.throws(()=>view.adapt({version:0},{periods:{nov:{}}}),/Inconsistent/);
});

test('read only the completed studies and reproduce both clock cases',{skip},()=>{
  const [raw,archive,estimate]=read();
  assert.deepEqual(JSON.parse(JSON.stringify(build())),raw);
  const packet=view.adapt(raw,archive,estimate);
  assert.equal(packet.retained,'timed');
  assert.equal(raw.csv.trim().split('\r\n').length,337);
  assert.ok(!raw.csv.includes('ramp_seconds'));
  assert.deepEqual(packet.trials.map(t=>t.mode),['yellow','continuous']);
  for(const t of packet.trials){
    assert.equal(t.density.phase,archive.periods.nov.density.timed);
    assert.match(view.headline(t),/Baseline retained/);
    assert.match(view.stages(packet,t),/Timed CTM.*Control.*Failed later check.*Calibration only/);
    assert.deepEqual(['west','east','delay','plaza'].map(k=>t.scores.full[k].n),[52,36,109,8]);
    assert.equal(t.scores.later.pass,false);
    assert.match(view.sensitivity(t),t.mode==='continuous'?/6 of 10/:/0 of 10/);
    const focus=view.focus(t,6,4,'westbound','delay');
    assert.equal(focus.match(/data-ramp-bin=/g).length,5);
    assert.equal(focus.match(/aria-pressed="true"/g).length,1);
    assert.match(focus,t.mode==='continuous'?/9.770 → 4.188.*4.399 → 4.377.*127.573 → 128.117/:/9.770 → 9.770/);
    for(let i=0;i<7;i++)for(const dir of ['eastbound','westbound']){
      const rows=t.rows.filter(r=>r.i===i&&r.direction===dir);
      assert.equal(rows.length,12);
      const support=shared.support(rows,6,true);
      assert.match(support,/Scoring s.*Replay s.*Assumed green s.*Assumed yellow s.*Still unknown s/);
      assert.doesNotMatch(support,/Capped s|undefined|NaN/);
      for(const k of ['count','delay']){
        const html=shared.intervalTable(rows,6,k);
        assert.equal(html.includes('Estimate¹'),i===4&&dir==='westbound'&&k==='delay');
        assert.equal(html.match(/data-bin=/g).length,12);
        if(i===1&&dir==='westbound')assert.doesNotMatch(html,/>Included</);
      }
    }
  }
});

test('refuse changed coverage, labels, controls, clock scope and leave-block scores',{skip},()=>{
  const [raw,archive,local]=read();
  for(const edit of [p=>p.conditional=false,p=>p.retained='continuous',p=>p.trials.reverse(),
    p=>p.trials[1].omissions[2].scores.delay.after++,p=>p.trials[1].rows[0].known++,
    p=>p.trials[0].rows[0].timed.queueMean+=1,p=>p.trials[1].rows[0].through=8,
    p=>p.trials[1].rows.find(r=>r.addGreen>0).addGreen--,
    p=>p.trials[0].rows.find(r=>r.addYellow>0).addYellow--,
    p=>p.trials[1].rows[0].ref.count++,p=>p.trials[1].rows[0].replayKnown--,
    p=>p.trials[1].scores.later.pass=true,p=>p.trials[0].density.timed[0].pop()]){
    const copy=structuredClone(raw);
    edit(copy);
    assert.throws(()=>view.adapt(copy,archive,local),/Inconsistent/);
  }
});
