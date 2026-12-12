'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {geometry}=require('../static/florida-ctm-map.js');
const {network,simulate}=require('../static/florida-simulation-engine.js');
const {sideAxes,metrics}=require('../../scripts/build_florida_ctm_figures.cjs');
const sites=[{id:'a',station:0,origin:{lat:28,lng:-81}},{id:'b',station:100,origin:{lat:28,lng:-80.999}}];
const roads={links:{'a|b':{eastbound:[[28,-81],[28,-80.999]],westbound:[[28.0002,-81],[28.0002,-80.999]]}}};
test('carriageway stations follow direction and exterior cells disclose extrapolation',()=>{
  const locate=geometry(sites,roads);
  const cell=approach=>({approach,start:-70,end:-10,group:'shared'});
  const east=locate(cell('1W')),west=locate(cell('0E'));
  assert(east.coords[0][1]<east.coords.at(-1)[1]);assert(west.coords[0][1]>west.coords.at(-1)[1]);
  assert(west.coords[0][0]>east.coords[0][0]);
  assert.match(locate(cell('0W')).basis,/extended/);
  assert(locate(cell('0N')).coords[0][0]>locate(cell('0N')).coords[1][0]);
  assert.match(locate(cell('0S')).basis,/Assumed/);
});
test('side axes admit only the directed inbound edge at the assigned approach',()=>{
  const s={...sites[0],approaches:{N:{way:8},S:{way:null}}};
  const sample=coords=>({properties:{osmid:8},geometry:{type:'LineString',coordinates:coords}});
  const a=[-81,28.0002],b=[-81,28];
  const axes=sideAxes([s],[sample([b,a]),sample([a,b])]);
  assert.deepEqual(Object.keys(axes),['a|N']);assert.equal(axes['a|N'].north,1);
});
const dir=process.argv[2];
if(dir){
  const fs=require('node:fs'),path=require('node:path');
  const read=p=>JSON.parse(fs.readFileSync(p));
  const report=read(path.join(dir,'validation-report.json')), chart=read(process.argv[3]);
  const map=read(process.argv[4]);
  test('all cells across both dated replays have finite map positions and five-minute mean density',()=>{
    for(const period of ['train','check']){
      const data=report[period].timing,mesh=network(data),locate=geometry(data.sites,map,chart.sideAxes);
      const a=simulate(data,{},'replay',{cellDensity:true}),b=simulate(data,{},'replay');
      const {cellDensity,...other}=a;assert.deepEqual(other,b);assert.equal(cellDensity.length,12);
      assert(cellDensity.some(row=>row.some(x=>x>0)));
      for(const c of mesh.cells){
        const f=locate(c);
        assert(f.coords.every(p=>p.every(Number.isFinite)));assert.notDeepEqual(f.coords[0],f.coords.at(-1));
        for(const row of cellDensity){assert.equal(row.length,mesh.cells.length);assert(row[c.id]>=-1e-8&&row[c.id]<=145.000001);}
      }
      const changes={[data.sites.at(-1).id]:{offset:10,split:3}};
      assert.notDeepEqual(simulate(data,changes,'both',{cellDensity:true}).cellDensity,cellDensity);
    }
  });
  test('seven figures on each date, scope and reference reproduce archived values and contributor identities',()=>{
    for(const [period,file] of [['train','nov24-refs.json'],['check','check-refs.json']]){
      const actual=read(path.join(dir,file)),p=chart[period];
      assert.equal(p.sourceHash,report[period].sourceHash);
      for(const [mode,scopes] of Object.entries(p.comparisons))for(const [scope,values] of Object.entries(scopes)){
        assert.deepEqual(Object.keys(values),metrics);
        for(const [key,val] of Object.entries(values)){
          assert.deepEqual(val.contributors,actual.modes[mode][scope].hour.contributors[key]);
          assert.equal(val.reference,actual.modes[mode][scope].hour.v[key]);
        }
      }
    }
  });
}
