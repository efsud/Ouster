'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {storageSensitivity}=require('../static/florida-gate-checks.js');
const boston={status:'incompatible',unity:false,
  storageTest:{minimum:[24746,347],unchanged:190,extra:52.2,possible:false}};

test('indicate when a hypothetical extra lane does and does not change the decision',()=>{
  assert.match(storageSensitivity(boston,43.5),/190.*71\.31.*52\.2.*still too little/);
  assert.match(storageSensitivity({status:'incompatible',unity:false,
    storageTest:{minimum:[30157,541],unchanged:67,extra:60.9,possible:true}},52.2),
    /67.*55\.74.*60\.9.*enough to allow/);
  const edge={status:'incompatible',unity:false,storageTest:{minimum:[522,10],unchanged:53,extra:52.2,possible:true}};
  assert.match(storageSensitivity(edge,43.5),/enough to allow/);
  const near={...edge,storageTest:{...edge.storageTest,minimum:[52201,1000],possible:false}};
  assert.match(storageSensitivity(near,43.5),/52\.20.*still too little/);
});

test('hide stale, absent, malformed or unsupported capacity checks',()=>{
  for(const r of [null,{}, {...boston,status:'unsupported'},{...boston,unity:true},{...boston,status:'compatible'}])
    assert.equal(storageSensitivity(r,43.5),'');
  for(const delta of [{minimum:42},{extra:80},{minimum:[0,0]},{minimum:[2]},{possible:true},{unchanged:35}])
    assert.equal(storageSensitivity({...boston,storageTest:{...boston.storageTest,...delta}},43.5),'');
  assert.equal(storageSensitivity(boston,34.8),'');
});
