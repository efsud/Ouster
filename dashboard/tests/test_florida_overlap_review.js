'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {sample,buildCase,score,weighted,stratum}=require('../../scripts/florida_overlap_review.cjs');
test('fixed hash draw is invariant to input order, samples without replacement and takes rare strata in full',()=>{
  const rows=Array.from({length:20},(_,key)=>({key}));
  assert.deepEqual(sample(rows),sample(rows.slice().reverse()));
  assert.equal(new Set(sample(rows)).size,5);
  assert.equal(sample(rows.slice(0,3)).length,3);
});
test('the selected fragment and unscreened competitors have indistinguishable option records',()=>{
  const tr=(a,b,id,dir)=>({source_key:['sess',id,'2'],class_type:'2',direction:dir,
    original_receipt_start:100+a,original_receipt_end:100+b,points:[[a,12,8],[b,20,8]]});
  const up={id:'u',name:'Up',tracks:[tr(2,5,'a','eastbound')]};
  const down={id:'d',name:'Down',tracks:[tr(3,8,'b','eastbound'),tr(4,9,'c','westbound'),tr(25,30,'later','eastbound')]};
  const base={key:['sha','layer','u',0,'d',0],start:100,from:'u',to:'d',departure:0,arrival:0,direction:'eastbound',longer:true};
  const {review,master}=buildCase(base,up,down);
  assert.equal(review.options.length,2);assert.equal(review.options.filter(o=>o.option===master.target).length,1);
  assert.equal(review.longer,undefined);assert.equal(review.target,undefined);
  assert.equal(review.options.find(o=>o.option===master.target).sourceKey[1],'b');
  assert.deepEqual(Object.keys(review.options[0]).sort(),Object.keys(review.options[1]).sort());
});
function fixture(){
  const r={start:0,from:'u',to:'d',longer:true,eligible:20,sampled:1};
  const c={id:'case',options:[{option:'x'},{option:'y'}]};
  return [{packet:'p',cases:[c]},{packet:'p',keys:[{id:c.id,stratum:stratum(r),target:'x'}],strata:[r]},
    {packet:'p',cases:[{id:c.id,same:[],different:[],source:'',alignment:''}]}];
}
test('missing or partial independent evidence stays unresolved; another confirmed fragment alone never labels the target',()=>{
  const args=fixture(),f=args[2].cases[0];
  assert.equal(weighted(score(...args)).precisionAmongResolved,null);
  f.same=['y'];assert.throws(()=>score(...args),/independent reference/);
  f.source='independent sample frame';f.alignment='external clock';assert.equal(score(...args)[0].unresolved,1);
  f.different=['x'];assert.equal(score(...args)[0].different,1);
  f.same.push('x');assert.throws(()=>score(...args),/conflicting/);
});
test('population estimates use inverse sampling weights and retain unresolved mass',()=>{
  const a=weighted([{eligible:100,sampled:5,same:3,different:1,unresolved:1},{eligible:3,sampled:3,same:1,different:2,unresolved:0}]);
  assert.equal(a.population,103);assert.equal(a.precisionAmongResolved,61/83);
  assert.equal(a.lowerIfUnresolvedWrong,61/103);assert.equal(a.upperIfUnresolvedCorrect,81/103);
  assert.equal(weighted([]).precisionAmongResolved,null);
});
