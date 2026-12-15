/* Generate the Plaza signal-only sensitivity inputs in memory. No solver
 * calls, tuning, writing of phases or changes to the archived baseline. */
'use strict';
const assert=require('node:assert/strict');
const {load}=require('./sr436_plaza_trace.cjs');
const {folder,hashes,phaseDigest}=require('./sr436_discharge_baseline.cjs');
const evidence=folder+'/nov-plaza-phase-support.json';
const protocol='docs/florida-plaza-clock-protocol.md';
const auditInputs=[
  'data/mgctm/validation-20261124-20261208T200100/nov24-ctm.json',
  ...['signals','gaps','receipt-order'].map(s=>'data/mgctm/phase-study-20261214/nov-'+s+'.json'),
  ...['plaza_phase_support','phase_gaps','phase_evidence'].map(s=>'scripts/sr436_'+s+'.py')
];
const modes=Object.freeze(['yellow','continuous']);
const windows=Object.freeze([511,741,1661,2121,3271]);

function expand(runs){
  const values=runs.flatMap(([n,state])=>{
    assert.ok(Number.isSafeInteger(n)&&n>0&&n<=3600&&/^[GRY?]{8}$/.test(state));
    return Array(n).fill(state);
  });
  assert.equal(values.length,3600);
  return values;
}
function combine(seconds){
  const runs=[];
  for(const s of seconds){
    if(runs.at(-1)?.[1]===s)runs.at(-1)[0]++;
    else runs.push([1,s]);
  }
  return runs;
}
function checkedEvidence(start){
  const info=load(evidence);
  assert.equal(info.version,1);assert.equal(info.start,start);
  assert.equal(info.split,1800);
  assert.deepEqual(info.source,hashes(auditInputs),'Phase evidence is stale');
  assert.equal(info.missing.fullySupported,0,'Reassess interpretation');
  return info;
}
function qualify(event,original){
  const q=event.tail;
  assert.ok(event.paired&&q&&!q.knownPair&&q.compatible&&!q.verifiedOtherChannels);
  assert.ok(q.eventOrder&&q.greenRepeats&&q.cachedOthersRed);
  assert.ok(q.maxSpacing>0&&q.maxSpacing<=10&&q.otherActive===0);
  assert.ok([q.first,q.yellow,q.end].every(Number.isInteger));
  assert.ok(q.first>0&&q.end<original.length&&q.end-q.first===31);
  assert.ok(q.first<q.yellow&&q.yellow<q.end);
  for(const field of ['yellow','red'])assert.equal(event[2][field],event[6][field]);
  assert.equal(q.yellow,Math.ceil(event[2].yellow));
  assert.equal(q.end,Math.ceil(event[2].red));
  for(const phase of [2,6]){
    assert.ok(event[phase].lastGreen<q.first);
    assert.equal(original[q.first-1][phase-1],'G');
    assert.equal(original[q.end][phase-1],'R');
    const missing={G:0,Y:0};
    for(let t=q.first;t<q.end;t++){
      const own=original[t][phase-1],expected=t<q.yellow?'G':'Y';
      assert.ok(own==='?'||own===expected,'Conflict with recorded through phase');
      if(own==='?')missing[expected]++;
      for(const other of [1,3,4,5,7,8])
        assert.ok(['R','?'].includes(original[t][other-1]),'Conflict with another channel');
    }
    assert.deepEqual(missing,q.missing[phase],'Different missing phase seconds');
  }
  return q;
}
function periods(info,prior){
  const selected=info.events.filter(e=>e.paired&&!e.tail.knownPair).map(e=>qualify(e,prior));
  assert.deepEqual(selected.map(q=>q.end),windows,'Predeclared scope changed');
  return selected;
}
function apply(archive,info,mode){
  assert.ok(modes.includes(mode),'Unsupported scenario');
  assert.equal(archive.sites[4].name,'Plaza Entrance');
  const prior=expand(archive.sites[4].replay),hypothesis=prior.slice();
  for(const q of periods(info,prior)){
    for(let t=q.first;t<q.end;t++){
      if(mode==='yellow'&&t<q.yellow)continue;
      const states=prior[t].split('');
      for(const i of [1,5])if(states[i]==='?')states[i]=t<q.yellow?'G':'Y';
      hypothesis[t]=states.join('');
    }
  }
  const net=structuredClone(archive);
  net.sites[4].replay=combine(hypothesis);
  const check=verify(archive,net,info,mode);
  return {net,check};
}
function verify(archive,scenario,info,mode){
  assert.ok(modes.includes(mode));
  const base=expand(archive.sites[4].replay),next=expand(scenario.sites[4].replay);
  const copy=structuredClone(scenario);
  copy.sites[4].replay=archive.sites[4].replay;
  assert.deepEqual(copy,archive,'Other simulation inputs changed');
  const ranges=periods(info,base);
  const changes=[],summary={2:{G:0,Y:0},6:{G:0,Y:0}};
  const byTime=new Set();
  for(const [t,state] of base.entries()){
    const q=ranges.find(x=>x.first<=t&&t<x.end);
    for(let phase=1;phase<=8;phase++){
      const before=state[phase-1],after=next[t][phase-1];
      const possible=q&&[2,6].includes(phase)&&before==='?';
      const expected=possible?(t>=q.yellow?'Y':mode==='continuous'?'G':'?'):before;
      assert.equal(after,expected,'Unplanned state at '+t+' phase '+phase);
      if(before===after)continue;
      summary[phase][after]++;
      byTime.add(t);
      changes.push({t,phase,bin:1+Math.floor(t/300),assumption:after,end:q.end});
    }
  }
  const continuous=mode==='continuous';
  assert.deepEqual(summary,{2:{G:continuous?26:0,Y:5},6:{G:continuous?58:0,Y:5}});
  assert.equal(byTime.size,continuous?79:5);
  assert.equal(changes.length,continuous?94:10);
  const clock=phaseDigest(scenario.sites,3600);
  assert.notEqual(clock,phaseDigest(archive.sites,3600));
  return {mode,clock,summary,changes,seconds:byTime.size,conditional:true};
}
module.exports={apply,verify,expand,combine,checkedEvidence,qualify,protocol,evidence,auditInputs,modes};
