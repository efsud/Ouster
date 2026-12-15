'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {split,balance,inspect,pool,select,omissions,exportPairs,exportSensitivity}=require('../static/florida-error-ledger.js');
const view=require('../static/florida-ledger-view.js');
const path=require('node:path');
const json=key=>path.resolve(__dirname,'../static/florida-simulation-'+key+'.local.json');
const read=k=>JSON.parse(fs.readFileSync(json(k)));
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-8,x+' vs '+y);
const pair=(delaySeconds,trips)=>({delaySeconds,trips});

test('mean delay splits exactly in either order including sign changes and ties',()=>{
  for(const a of [pair(0,10),pair(50,5),pair(100,10),pair(600,10)]){
    for(const b of [pair(0,10),pair(100,10),pair(200,10),pair(120,30)]){
      const obs=10,x=a.delaySeconds/a.trips-obs,y=b.delaySeconds/b.trips-obs;
      const q=split(a,b,obs),reverse=split(b,a,obs);
      close(q.seconds+q.trips,y-x);
      close(q.timeTerm+q.massTerm,Math.abs(y)-Math.abs(x));
      close(q.massTerm,-reverse.massTerm);close(q.timeTerm,-reverse.timeTerm);
      if(a.trips===b.trips)close(q.trips,0);
      if(a.delaySeconds===b.delaySeconds)close(q.seconds,0);
    }
  }
  const tie=split(pair(10,1),pair(30,1),20);
  assert.equal(tie.slope,0);
  for(const bad of [pair(9,0),pair(null,2),pair(1,-1)])assert.throws(()=>split(bad,pair(1,1),0));
  assert.throws(()=>split(pair(1,1),pair(1,1),null));
});

test('service may include warm-up traffic while tagged completions may draw on previous bins',()=>{
  const a=balance({count:7,trips:3,service:8,delaySeconds:30,delay:10},0);
  assert.equal(a.end,4);assert.equal(a.untagged,5);
  const bin={count:2,trips:6,service:6,delaySeconds:30,delay:5};
  assert.equal(balance(bin,a.end).end,0);
  assert.throws(()=>balance(bin,2));
  assert.throws(()=>balance({...bin,service:5},5));
  assert.throws(()=>balance({...bin,delay:null},4));
  assert.equal(balance({count:0,trips:0,service:0,delaySeconds:0,delay:null},0).end,0);
});

for(const [mode,tag] of [['shared','shared-turn'],['graph','graph-pilot']]){
  const skip=![json('westbound'),json(tag)].every(f=>fs.existsSync(f));
  function validated(){return require('../static/florida-'+tag+'.js').adapt(read(tag),read('westbound'));}
  test(mode+' uses exactly the frozen pairs and reconciles the full denominator',{skip},()=>{
    const packet=validated(),d=inspect(packet),q=d.whole;
    assert.equal(d.trial,mode);assert.equal(d.rows.length,168);
    assert.deepEqual([q.delay.n,q.east.n,q.west.n],[109,36,52]);
    assert.equal(d.rows.filter(x=>x.parts&&x.count.change!==null).length,87);
    close(q.timeTerm+q.massTerm,q.delay.change);
    assert.equal(q.improved,mode==='shared'?45:49);
    assert.equal(q.moreCompletionError,mode==='shared'?15:20);
    const excluded=select(d,1,'westbound',0);
    assert.equal(excluded.q.delay.n,0);assert.equal(excluded.delayContribution,null);
    assert.ok(excluded.measures.every(row=>row[2]===null&&row[3]===null));
    assert.match(view.reading(d,1,'westbound',0),/no paired delay/);
    const bound=select(d,6,'westbound',0);
    assert.equal(bound.countContribution,null);assert.ok(bound.q.delay.n>0);
    const groups=omissions(d);assert.equal(groups.length,17);
    for(const k of ['delay','east','west']){
      close(groups.slice(0,7).reduce((v,a)=>v+(a.contributions[k]??0),0),q[k].change);
    }
    assert.ok(groups.every(o=>o.remaining.delay.change<0));
    assert.ok(groups.slice(0,7).every(o=>o.remaining.east.change>1e-8));
    assert.equal(groups.slice(7).filter(o=>o.remaining.east.change<=1e-8).length,mode==='shared'?0:1);
    assert.equal(exportPairs(d).trim().split('\r\n').length,169);
    assert.equal(exportSensitivity(d).trim().split('\r\n').length,18);
    assert.equal(pool([]).delay.change,null);
    const shuffled={...packet,rows:[...packet.rows].reverse()};
    assert.equal(exportPairs(inspect(shuffled)),exportPairs(d));
  });

  test(mode+' rejects modified observations, masks, clock or incomplete conservation',{skip},()=>{
    const p=validated();
    for(const patch of [
      a=>a.rows.pop(),a=>a.rows[0].start++,a=>a.scores.full.delay.mask.splice(0,1,'0X/8'),
      a=>a.scores.full.east.n--,a=>a.before.audit.maxTags=1,a=>a.after.audit.phaseHash='bad',
      a=>a.rows.find(j=>!j.reasons.delay.length).ref.n=0,
      a=>a.rows.find(j=>!j.reasons.count.length).ref.count+=0.001,
      a=>a.rows.find(j=>!j.reasons.delay.length).timed.delaySeconds++
    ]){
      const clone=structuredClone(p);patch(clone);assert.throws(()=>inspect(clone));
    }
  });
}
