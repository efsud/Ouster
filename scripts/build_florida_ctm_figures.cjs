'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {simulate} = require('../dashboard/static/florida-simulation-engine.js');

const metrics = ['volume','control','stopped','queue','upstreamAog','split','discharge'];
const scopes = ['corridor','eastbound','westbound'];
const modes = ['observed','inclusive'];
const read = file => JSON.parse(fs.readFileSync(file,'utf8'));

// Recover a local tangent from the archived OSM way used by the simulation input.
function sideAxes(sites,features) {
  const axes={};
  for(const site of sites)for(const arm of ['N','S']){
    const way=site.approaches[arm].way;
    if(!way)continue;
    const north=arm==='N'?1:-1,origin=site.origin;
    let best=32;
    for(const f of features){
      if(f.properties.osmid!==way || f.geometry.type!=='LineString')continue;
      const a=f.geometry.coordinates[0],b=f.geometry.coordinates.at(-1);
      const east=(a[0]-b[0])*97600,up=(a[1]-b[1])*111000,length=Math.hypot(east,up);
      if(up*north<=1 || Math.abs(up)<.65*Math.abs(east) || (a[1]-origin.lat)*111000*north<8)continue;
      const distance=Math.hypot((b[0]-origin.lng)*97600,(b[1]-origin.lat)*111000);
      if(distance>best)continue;
      best=distance;
      axes[site.id+'|'+arm]={way,point:[b[1],b[0]],east:east/length,north:up/length};
    }
  }
  return axes;
}

function compare(period,reference) {
  const network=period.timing;
  assert.equal(reference.start,period.start);assert.equal(reference.end,period.end);
  assert.deepEqual(reference.sites.map(s=>s.id),network.sites.map(s=>s.id));
  const keys=new Map();
  network.sites.forEach((s,i)=>{
    keys.set(s.id+'|eastbound',i+'W');keys.set(s.id+'|westbound',i+'E');
  });
  // Cross-check both archived references against the original scored report.
  for(const row of period.rows)for(const mode of modes){
    const bin=reference.spatial[mode].sites[row.id][row.direction.toLowerCase()].bins[row.bin-1];
    assert.equal(row[mode].count,bin.used.volume?bin.entries:null);
    assert.equal(row[mode].delay,bin.v.control);
  }
  const groups={},comparisons={};
  for(const mode of modes){
    comparisons[mode]={};
    for(const scope of scopes){
      const hour=reference.modes[mode][scope].hour;
      const values=comparisons[mode][scope]={};
      for(const metric of metrics){
        const contributors=hour.contributors[metric];
        const members=contributors.map(id=>keys.get(id));
        assert(members.every(Boolean));assert.equal(new Set(members).size,members.length);
        assert.equal(contributors.length,hour.used[metric]);
        if(mode==='inclusive')assert.equal(hour.v[metric],network.reference[scope][metric]);
        const group=[...members].sort().join(',');
        if(members.length)groups[group]=members;
        values[metric]={reference:hour.v[metric],contributors,group};
      }
    }
  }
  const replay=simulate(network,{},'replay',{kpiGroups:groups,fiveMinute:true});
  assert(replay.audit.massResidual<1e-5);
  for(const row of period.rows){
    const key=keys.get(row.id+'|'+row.direction.toLowerCase());
    assert.deepEqual(replay.fiveMinute[key][row.bin-1],row.model);
  }
  for(const mode of modes)for(const scope of scopes)for(const metric of metrics){
    const item=comparisons[mode][scope][metric];
    item.model=item.group ? replay.groupResults[item.group][metric] : null;
    delete item.group;
  }
  return {start:period.start,end:period.end,sourceHash:period.sourceHash,comparisons};
}

function main(study,osm,output){
  assert(study&&osm&&output,'Usage: node scripts/build_florida_ctm_figures.cjs STUDY_DIR DIRECTED_OSM NEW_OUTPUT');
  const report=read(path.join(study,'validation-report.json'));
  const result={version:1,sideAxes:sideAxes(report.train.timing.sites,read(osm).features)};
  for(const [period,name] of [['train','nov24-refs.json'],['check','check-refs.json']])
    result[period]=compare(report[period],read(path.join(study,name)));
  fs.writeFileSync(output,JSON.stringify(result)+'\n',{mode:0o600,flag:'wx'});
}
if(require.main===module)main(...process.argv.slice(2));
module.exports={compare,sideAxes,metrics};
