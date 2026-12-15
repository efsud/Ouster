'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {bound,range,summary,place,analyze}=require('../static/florida-phase-wait.js');
const cfg={initial:0,rate:1,mix:[1,0,0],cap:1,lag:1,storage:2};
const contains=(pair,x)=>assert.ok(pair[0]<=x+1e-7&&x<=pair[1]+1e-7);

test('hours exclude the final cut and include the initial backlog',()=>{
  const blocked=bound({...cfg,initial:2},[0,0,0,0],[6,6],0,0,[0,0]);
  assert.deepEqual(blocked.waiting,[14,14]);
  assert.deepEqual(blocked.bins,[[5,5],[9,9]]);
  const release=bound(cfg,[1,1,1,1],[0,0],3,3,[1,2]);
  assert.deepEqual(release.waiting,[0,0]);
  assert.equal(range([1.231,2.994]),'1.23–3.00');
});

test('short source histories allow warm road stock but never tag it',()=>{
  let checked=0;
  function paths(t,initial,warm,q,inside,mask,bins,area,trips,travel){
    if(t===6){
      const v=bound({...cfg,initial,cap:2,storage:3},mask,[q,q],trips,travel,area);
      contains(v.waiting,bins[0]+bins[1]);
      v.bins.forEach((a,j)=>contains(a,bins[j]));
      checked++;
      return;
    }
    const waiting=bins.slice(),density=area.slice(),j=Math.floor(t/3);
    waiting[j]+=q;density[j]+=inside.length+warm;
    for(let light=0;light<2;light++){
      const exit=light&&inside.length?1:0;
      for(let a=0;a<=Math.min(2,q+1,3-inside.length-warm);a++){
        paths(t+1,initial,warm,q+1-a,inside.slice(exit).concat(Array(a).fill(t)),mask.concat(light),
          waiting,density,trips+exit,travel+(exit?t-inside[0]:0));
      }
    }
  }
  for(const initial of [0,1])paths(0,initial,1,initial,[],[],[0,0],[0,0],0,0);
  assert.ok(checked>1000);
});

test('refuse inconsistent trips, terminal stock or time and preserve missing evidence',()=>{
  assert.throws(()=>bound(cfg,[0,0],[0,0],1,0,[1]));
  assert.throws(()=>bound(cfg,[0,1],[2,2],1,1,[1]));
  assert.throws(()=>bound(cfg,[0,1],[0,0],1,2,[1]));
  assert.throws(()=>bound(cfg,[0,1],[0,0],1,1,[]));
});

const root=path.resolve(__dirname,'../../data/mgctm/phase-study-20261214');
test('saved source and road integrals match the map',{skip:!fs.existsSync(path.join(root,'nov-external-wait.json'))},()=>{
  const study=require('../static/florida-simulation-phase-study.local.json');
  const b=require('../static/florida-simulation-phase-boston.local.json');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:study.geometry},study.physics);
  const sources=require(path.join(root,'nov-source-queues.json'));
  const service=require(path.join(root,'nov-side-service.json'));
  const x=analyze(study,b,mesh,sources,service);
  assert.deepEqual(x,require(path.join(root,'nov-external-wait.json')));
  assert.match(summary(x),/740.58–1184.90.*659.54–1070.99.*overlap/);
  assert.match(place(x,2,0),/From north 2.01–8.53 → 0.08–8.95/);
  assert.ok(!place(x,2,0).includes('south'));
  for(const mode of ['before','after']){
    const [l,h]=x[mode].system,prior=sources[mode].system;
    assert.ok(l>prior[0]&&h<prior[1]&&(h-l)<.35*(prior[1]-prior[0]));
  }
  const bad=structuredClone(b);
  bad.density.before[0][mesh.approaches.find(a=>a.key==='0N').inside[0]]-=1;
  assert.throws(()=>analyze(study,bad,mesh,sources,service));
});
