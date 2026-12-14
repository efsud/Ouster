'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {solve,assess,explain}=require('../static/florida-phase-carry.js');
const {audit}=require('../../scripts/sr436_phase_carry.cjs');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6);

test('enumerating all short binary discharge sequences gives the same finite storage bounds',()=>{
  const ticks=m=>[0,1,2,3].map(i=>(m>>i)&1);
  for(let a=0;a<16;a++)for(let b=0;b<16;b++){
    const feed=ticks(a),green=ticks(b);
    for(const delay of [0,1,2])for(const start of [0,1])for(const cap of [1,2,Infinity]){
      for(const targets of [[0,0],[0,1],[1,1],[1,0],[2,1]]){
        const stocks=[];
        for(let m=0;m<16;m++){
          if((m&b)!==m)continue;
          const x=ticks(m);
          if(x[0]+x[1]<targets[0]||x[2]+x[3]<targets[1])continue;
          let total=start,ready=start,ok=true,mid;
          for(let t=0;t<4;t++){
            total+=feed[t]-x[t];
            ready+=(t>=delay?feed[t-delay]:0)-x[t];
            if(total>cap||ready<0)ok=false;
            if(t===1)mid=total;
          }
          if(ok)stocks.push(mid);
        }
        const r=solve(start,feed,green,delay,cap,targets);
        assert.equal(r.feasible,stocks.length>0);
        if(stocks.length){
          near(r.min,Math.min(...stocks));near(r.max,Math.max(...stocks));
          near(r.minimum.stocks[1],r.min);near(r.maximum.stocks[1],r.max);
        }
      }
    }
  }
});

test('traffic in transit occupies storage and cannot be reused before crossing',()=>{
  const feed=[0,1,0,0],green=[1,1,1,1];
  const v=assess(0,feed,green,2,2,[1,1]);
  assert.equal(v.finite.failed,1);
  assert.equal(v.required,1);
  assert.equal(v.free.transit,1);
  assert.equal(v.free.min,1);
  assert.deepEqual(v.free.minimum.passed,[1,1]);
  assert.equal(solve(0,feed,green,2,0,[0,0]).feasible,false);
  assert.equal(solve(0,feed,[1,1,1,0],2,2,[0,1]).feasible,false);
  assert.equal(solve(0,feed,green,0,2,[1,1]).feasible,false);
  assert.equal(assess(0,feed,[0,0,0,1],0,2,[1,0]).free.feasible,false);
});

test('invalid inputs cannot generate informative-looking stock ranges',()=>{
  for(const args of [[0,[1],[1],0,1,[1,1]],[-1,[0,1],[1,1],0,1,[0,0]],
    [0,[0,1],[1,NaN],0,1,[1,0]],[0,[0,1],[1,1],0,1,[0,-1]],
    [0,[0,1],[1,1],.2,1,[0,0]]])assert.throws(()=>solve(...args));
  const {admissions}=require('../static/florida-phase-availability.js');
  const a=Array.from({length:120},(_,j)=>({lo:10*j,hi:10*j+10,initial:0,final:0,feed:0,service:0}));
  a[32]=a[31];
  assert.throws(()=>admissions(a,Array(1200).fill(1)));
});

const file=path.join(__dirname,'../../data/mgctm/phase-study-20261214/nov-essex-carry.json');
test('November Essex lower counts can share stock only with a different final interval inventory',
 {skip:!fs.existsSync(file)},()=>{
   const data=audit();assert.deepEqual(data,JSON.parse(fs.readFileSync(file)));
   const s=data.shift;
   assert.deepEqual([s.blocks,s.first,s.end,s.at],[12,610,730,680]);near(s.peak,59.11921875);
   for(const [i,k] of ['before','after'].entries()){
     const {continued:c,both:b}=data[k];
     assert.equal(b.finite.failed,3);assert.equal(b.unlimited.failed,3);
     near(b.required,62.19491073);assert.equal(b.free.feasible,true);
     assert.equal(c.required,0);near(c.finite.min,41.48769677);near(c.finite.max,63.60476761);
     near(c.isolated.min,c.finite.min);near(c.isolated.max,data.capacity);
     assert.ok(c.finite.min>data.archived[i]);
     const txt=explain(data,k,t=>t);
     assert.ok(txt.includes(data.archived[i].toFixed(2)));
     assert.match(txt,/41.49–63.60.*interval 3.*12 ten-second blocks/);
   }
});
