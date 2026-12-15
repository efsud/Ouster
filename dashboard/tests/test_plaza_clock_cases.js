'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {prepareNovember,root,paths}=require('../../scripts/sr436_plaza_trace.cjs');
const {qualify,expand,combine,apply,verify,checkedEvidence,evidence,modes}=require('../../scripts/sr436_plaza_clock_cases.cjs');
const skip=[evidence,...Object.values(paths)].some(x=>!fs.existsSync(path.join(root,x)));

function setup(){
  const colors=Array(35).fill('RGRRRGRR');
  for(let i=1;i<32;i++)colors[i]='?????'+(i<27?'G':'?')+'??';
  colors[32]='RRRRRRRR';
  const end={yellow:26.75,red:31.25,lastGreen:-180};
  const event={paired:true,2:{...end},6:{...end},tail:{first:1,yellow:27,end:32,
    knownPair:false,compatible:true,verifiedOtherChannels:false,eventOrder:true,
    greenRepeats:true,cachedOthersRed:true,otherActive:0,maxSpacing:6,
    missing:{2:{G:26,Y:5},6:{G:0,Y:5}}}};
  return {event,colors};
}

test('both ending receipts must match, with no substitutions for other channels',()=>{
  const {event,colors}=setup();
  assert.equal(qualify(event,colors).first,1);
  for(const mutation of [e=>e[6].yellow+=.001,e=>e[2].red+=.001,
    e=>e.tail.greenRepeats=false,e=>e.tail.maxSpacing=11,e=>e.tail.cachedOthersRed=false,
    e=>e.tail.first+=.1,e=>e.tail.verifiedOtherChannels=true,
    e=>e.tail.otherActive=1,e=>e.tail.missing[2].G--,e=>e.tail.eventOrder=false]){
    const copy=structuredClone(event);
    mutation(copy);
    assert.throws(()=>qualify(copy,colors));
  }
  for(const state of ['R?RGRGRR','R?RYRGRR','RRRRRGRR','RGRRRRRR']){
    const copy=colors.slice();
    copy[10]=state;
    assert.throws(()=>qualify(event,copy));
  }
});

test('clock compression preserves the full one-second sequence and unknown colors',()=>{
  const series=['?GRR?GRR','?GRR?GRR','RGRRRGRR',...Array(3597).fill('????????')];
  assert.deepEqual(expand(combine(series)),series);
  for(const cases of [[[3600,'G']],[[3600,'RXRRRGRR']],[[3599,'RRRRRRRR']]])
    assert.throws(()=>expand(cases));
});

test('all seven sites, eight channels and 3600 seconds match the locked sensitivity definition',{skip},()=>{
  const {net,p}=prepareNovember(),info=checkedEvidence(p.start);
  const initial=structuredClone(net);
  for(const mode of modes){
    const {net:alternate,check}=apply(net,info,mode);
    assert.deepEqual(initial,net);
    assert.equal(check.conditional,true);
    const altered=Array.from({length:7},(_,i)=>expand(alternate.sites[i].replay));
    const reference=net.sites.map(s=>expand(s.replay));
    const windows=[[493,506,506],[725,736,736],[1630,1656,1661],[2100,2116,2116],[3258,3266,3266]];
    let n=0;
    for(let i=0;i<7;i++)for(let j=0;j<3600;j++){
      const color=reference[i][j].split('');
      const w=windows.find(([a,_,b])=>a<=j&&j<b);
      if(i===4&&w)for(const phase of [2,6]){
        if((phase===2&&w[0]!==1630)||(phase===6&&w[0]===1630&&j<1646))continue;
        if(j<w[1]&&mode==='yellow')continue;
        assert.equal(color[phase-1],'?');
        color[phase-1]=j<w[1]?'G':'Y';
        n++;
      }
      assert.equal(altered[i][j],color.join(''));
    }
    assert.equal(n,check.changes.length);
    assert.equal(n,mode==='yellow'?10:94);
    assert.equal(check.changes.filter(x=>x.t<1800).length,mode==='yellow'?10:70);
    for(const bad of [x=>x.sites[2].name='changed',x=>x.sites[4].approaches.E.rate[0]++,
      x=>x.sites[4].replay[0][1]='GGGGGGGG']){
      const wrong=structuredClone(alternate);
      bad(wrong);
      assert.throws(()=>verify(net,wrong,info,mode));
    }
  }
  assert.throws(()=>apply(net,info,'second-best'));
  assert.throws(()=>checkedEvidence(p.start+1));
});
