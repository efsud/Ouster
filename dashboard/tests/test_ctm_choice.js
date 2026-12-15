'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const choice=require('../static/florida-ctm-choice.js');
const paths=['westbound','local-approaches','discharge','plaza-clock']
  .map(k=>path.join(__dirname,'../static/florida-simulation-'+k+'.local.json'));
const skip=paths.some(p=>!fs.existsSync(p));
function load(){
  const [west,adjustment,ramps,clock]=paths.map(p=>JSON.parse(fs.readFileSync(p)));
  const local=require('../static/florida-approach-review.js').adapt(adjustment,west);
  return [west,local,ramps,clock];
}
test('requires lower Plaza error and protects both counts and pooled delay independently',()=>{
  const base=Object.fromEntries(['west','east','plaza','delay'].map(k=>[k,{n:5,mae:3}]));
  assert.deepEqual(choice.failures(base,base),['plaza']);
  const good={...base,plaza:{n:5,mae:2}};
  assert.deepEqual(choice.failures(base,good),[]);
  for(const k of ['east','west','delay']){
    const next=structuredClone(good);
    next[k].mae+=1e-9;
    assert.deepEqual(choice.failures(base,next),[]);
    next[k].mae+=1e-7;
    assert.deepEqual(choice.failures(base,next),[k]);
    next[k].n--;
    assert.throws(()=>choice.failures(base,next),/Incompatible/);
  }
});
test('rejects changed intervals, eligible masks, demand, mass or results even if only one half changes',{skip},()=>{
  const inputs=load();
  for(const change of [
    ([w])=>w.periods.nov.rows[0].bin++,
    ([w])=>w.periods.dec.audit.timed.entered++,
    ([w])=>w.periods.dec.audit.timed.maxError=.01,
    ([w])=>w.periods.nov.rows[0].ref.countGate.n=1e6,
    ([w,l])=>l.periods.dec.rows[0].ref.count++,
    ([w,l])=>l.periods.nov.rows[0].timed.count++,
    ([w,l])=>l.periods.nov.rows[5].reasons.delay.push('changed'),
    ([w,l,r])=>r.trials[0].rows[0].phase.count++,
    ([w,l,r])=>r.trials[1].rows.pop(),
    ([w,l,r])=>r.trials[0].maxError=1e-6,
    ([w,l,r,c])=>c.trials[0].scores.early.plaza.after++,
    ([w,l,r,c])=>c.trials[1].scores.later.pass=true,
    ([w,l,r,c])=>c.trials[1].rows.find(v=>!v.reasons.delay.length).timed.delay=null
  ]){
    const copy=structuredClone(inputs);
    change(copy);
    assert.throws(()=>choice.adapt(...copy),/Incompatible/);
  }
});
test('uses the actual timed CTM as the reference and never replaces missing 60 m results',{skip},()=>{
  const [west,local,ramps,clock]=load(),snap=JSON.stringify([west,local,ramps,clock]);
  const data=choice.adapt(west,local,ramps,clock);
  assert.equal(JSON.stringify([west,local,ramps,clock]),snap);
  for(const date of ['nov','dec']){
    const [base,correction,...trials]=data[date].items;
    for(const [j,row] of base.rows.entries()){
      assert.deepEqual(row.phase,west.periods[date].rows[j].timed);
      assert.equal(row.phase.count,correction.rows[j].timed.count);
      if(row.direction==='westbound'&&row.i===1){
        assert.ok(row.reasons.delay.includes('weak two-gate visibility'));
        assert.equal(row.ref.n,local.periods[date].h.shorter[70].rows[row.bin-1].ref.n);
      }
    }
    for(const item of [base,correction,...trials]){
      for(const spans of Object.values(item.results)){
        assert.ok(spans.s.plaza.n);
        assert.ok(spans.s.delay.n>spans.s.plaza.n);
      }
      for(const k of ['west','east','delay','plaza']){
        const {full,early,later}=item.results;
        assert.equal(full.s[k].n,early.s[k].n+later.s[k].n);
        const total=s=>s.s[k].mae*s.s[k].n;
        assert.ok(Math.abs(total(full)-total(early)-total(later))<1e-8);
      }
    }
    if(date==='dec'){
      assert.equal(trials.length,0);
      assert.deepEqual(correction.results.early.fail,['delay','plaza']);
      assert.deepEqual(correction.results.later.fail,[]);
    }else{
      assert.deepEqual(trials.map(t=>t.results.later.fail),[['west'],['west'],['plaza'],['west','plaza']]);
      assert.deepEqual(trials.at(-1).results.full.fail,[]);
    }
  }
});
test('conditional green, earlier adjustment and separate December review use distinct labels and links',{skip},()=>{
  const data=choice.adapt(...load());
  const state={dir:'eastbound',site:2,bin:10,metric:'count'};
  for(const span of ['early','full','later']){
    for(const pack of Object.values(data)){
      const html=choice.render(pack,span,state);
      assert.equal((html.match(/aria-pressed="true"/g)||[]).length,1);
      assert.match(html,/Separate estimate/);
      assert.match(html,/America\/New_York/);
      assert.doesNotMatch(html,/undefined|null|NaN/);
      const links=[...html.matchAll(/href="([^"]*)"/g)].map(m=>new URL(m[1],'http://127.0.0.1/'));
      assert.equal(links.length,pack.items.length-1);
      for(const l of links){
        for(const [key,value] of Object.entries(state))assert.equal(l.searchParams.get(key),String(value));
        assert.equal(l.searchParams.get('date'),pack.date);
        assert.equal(l.hash,'#overview');
      }
      if(pack.date==='dec'){
        assert.doesNotMatch(html,/ramp|continued green|mode=clock/);
        assert.match(html,/4.48 → 4.78/);
        assert.match(html,/2.73 → 1.61/);
      }else{
        assert.match(html,/Yellow only/);
        assert.match(html,/Control · unchanged/);
        if(span==='later')assert.match(html,/Failed · WB entries, Plaza WB delay/);
      }
    }
  }
});
test('each export preserves both visibility samples, reasons and every signed error or blank',{skip},()=>{
  const data=choice.adapt(...load());
  const unpack=s=>s.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(x=>x.replace(/^"|"$/g,''));
  for(const pack of Object.values(data)){
    const lines=choice.csv(pack).trimEnd().split('\r\n');
    const head=unpack(lines.shift());
    assert.equal(lines.length,168);
    assert.equal(head.length,23+4*pack.items.length);
    assert.equal(new Set(head).size,head.length);
    let different=0;
    for(const [j,l] of lines.entries()){
      const fields=unpack(l),r=pack.items[0].rows[j];
      assert.equal(fields.length,head.length);
      const row=Object.fromEntries(head.map((k,i)=>[k,fields[i]]));
      assert.equal(row.zone,'America/New_York');
      assert.equal(+row.start_epoch_s,r.start);
      assert.equal(+row.signal_s_for_scoring,r.known);
      assert.equal(+row.count_gate_completed,r.ref.countGate.n);
      assert.equal(+row.delay_gate_completed_60m,r.ref.n);
      assert.equal(+row.count_gate_downstream,r.ref.countGate.stop);
      assert.equal(+row.delay_gate_downstream,r.ref.stop);
      if(r.ref.countGate.n!==r.ref.n||r.ref.countGate.stop!==r.ref.stop)different++;
      for(const {id,rows} of pack.items){
        for(const k of ['count','delay']){
          const suffix=k==='count'?'entry_error':'delay_error_s_per_vehicle';
          const raw=rows[j].timed[k],error=row[id+'_'+suffix];
          assert.equal(row[id+(k==='count'?'_entries':'_delay_s_per_vehicle')],raw===null?'':String(raw));
          if(r.reasons[k].length){
            assert.equal(error,'');
            assert.equal(row[k+'_scored'],'false');
            assert.equal(row[k+'_exclusions'],r.reasons[k].join(' | '));
          }else{
            assert.equal(row[k+'_scored'],'true');
            assert.equal(row[k+'_exclusions'],'');
            assert.equal(error,String(raw-r.ref[k]));
          }
        }
      }
    }
    assert.equal(different,24);
  }
});
