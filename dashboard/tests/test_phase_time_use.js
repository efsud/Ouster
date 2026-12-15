'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs');
const {portion,comparison,analyze,format,view}=require('../static/florida-phase-time-use.js');

test('the hour total can constrain the first, middle and last intervals',()=>{
  const source={bins:[[0,4],[0,5],[2,5],[1,6]],waiting:[17,18]};
  const histories=[];
  for(let a=0;a<=4;a++)for(let b=0;b<=5;b++)
    for(let c=2;c<=5;c++)for(let d=1;d<=6;d++)
      if(a+b+c+d>=17&&a+b+c+d<=18)histories.push([a,b,c,d]);
  for(let i=0;i<4;i++)for(let j=i+1;j<=4;j++){
    const values=histories.map(h=>h.slice(i,j).reduce((x,y)=>x+y,0));
    assert.deepEqual(portion(source,i,j),[Math.min(...values),Math.max(...values)]);
  }
  assert.throws(()=>portion({...source,waiting:[1,2]},1,3));
  assert.throws(()=>portion(source,0,5));
});

test('a drop inside can coexist with an outside increase',()=>{
  const r=comparison([{before:{road:6,wait:[2,4]},after:{road:4,wait:[5,6]}}]);
  assert.deepEqual(r.saved,[-2,1]);
  assert.deepEqual(r.wait,[-4,-1]);
  assert.equal(r.road,2);
  assert.equal(format([-.0051,1.003]),'−0.01 to 1.01');
  assert.equal(format([0,0]),'0.00');
});

const dir=path.resolve(__dirname,'../../data/mgctm/phase-study-20261214');
test('all cells and outside sources are counted exactly once',{skip:!fs.existsSync(path.join(dir,'nov-time-use.json'))},()=>{
  const study=require('../static/florida-simulation-phase-study.local.json');
  const b=require('../static/florida-simulation-phase-boston.local.json');
  const mesh=require('../static/florida-simulation-engine.js').network({sites:study.geometry},study.physics);
  const head=require(path.join(dir,'nov-head-density.json'));
  const r=analyze(b,mesh,head);
  assert.deepEqual(r,require(path.join(dir,'nov-time-use.json')));
  assert.equal(Object.keys(r.windows).length,78);
  const w=r.windows['0-12'];
  assert.equal(format(w.eastbound.saved),'32.92 to 82.83');
  assert.equal(format(w.westbound.saved),'17.36 to 24.55');
  assert.ok(w.side.saved[0]<0&&w.side.saved[1]>0);
  assert.ok(r.windows['0-4'].all.saved[0]>35&&r.windows['4-12'].all.saved[0]<0);
  assert.deepEqual(Object.keys(w).filter(k=>/^[0-6][NS]$/.test(k)&&w[k].saved[0]>.005),['1N','2N','3N','3S']);
  assert.match(view(r,6,'eastbound',0,'Boston Ave').local,/0.14 vehicle-hours more/);
  assert.match(view(r,1,'westbound',0,'Hattaway Dr').local,/Local side streets.*7.22 to 38.98 vehicle-hours less/);
  assert.match(view(r,2,'eastbound',0,'Renaissance Dr').local,/Local side streets.*2.83 to 8.55 vehicle-hours less/);
  const broken=structuredClone(head);
  delete broken.before.sides['3N'];
  assert.throws(()=>analyze(b,mesh,broken));
  const shifted=structuredClone(b);
  shifted.density.after[2][0]+=1;
  assert.throws(()=>analyze(shifted,mesh,head));
});
