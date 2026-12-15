/* Retrospective consistency check. Read the sealed November snapshot and
 * saved colors only. Never translate passage rates into signal states. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {checkLock,changes}=require('./sr436_phase_compare.cjs');
const root=path.resolve(__dirname,'..');
const data=path.join(root,'data/mgctm/phase-study-20261214');
const frozen=path.join(root,'data/frozen/florida/20261124T194525Z');
const validation=path.join(root,'data/mgctm/validation-20261124-20261208T200100');
const types=new Set([1,2,3,4,5,6,7,8,9,15]);
const dirs=['eastbound','westbound'];
const keys=['G','R','edge','yellow','unknown','delivery','incomplete'];
const cut=620;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const empty=()=>Object.fromEntries(keys.map(k=>[k,0]));
const sum=m=>Object.values(m).reduce((x,y)=>x+y,0);
const channel=(runs,p)=>runs.map(([n,v])=>v[p-1].repeat(n)).join('');

function coverage(bins,site){
  assert.equal(bins.length,12);
  const mask=bins.flatMap(b=>Array(300).fill(b.queueN===300?null:'incomplete'));
  for(const [lo,hi] of [...site.receipt_gaps,...site.observation_gaps]){
    assert.ok(hi-lo>1.5&&lo>=0&&hi<=3600);
    for(let t=Math.floor(lo);t<=Math.floor(hi)&&t<mask.length;t++)mask[t]??='delivery';
  }
  return mask;
}

function labels(colors,mask,lo,hi){
  assert.equal(colors.length,mask.length);
  const result=[];
  for(let t=lo;t<hi;t++){
    const color=colors[t];
    if(mask[t])result.push(mask[t]);
    else if(color==='?')result.push('unknown');
    else if(color==='Y')result.push('yellow');
    else{
      // A boundary, unsupported observation or unknown second breaks an interior.
      const stable=t-2>=lo&&t+2<hi&&colors.slice(t-2,t+3)===color.repeat(5)&&
        mask.slice(t-2,t+3).every(v=>v===null);
      result.push(stable?color:'edge');
    }
  }
  return result;
}

function events(tracks,station,direction){
  const sign=direction==='eastbound'?1:-1;
  const chosen=new Map();
  let candidates=0;
  for(const tr of tracks){
    if(tr.direction!==direction||tr.movement?.turn!=='straight'||tr.method||tr.stationary_context||
      tr.timing_uncertain||!types.has(Number(tr.class_type)))continue;
    assert.equal(tr.movement.role,'through');
    assert.equal(tr.movement.incoming_direction,direction);
    assert.equal(tr.movement.outgoing_direction,direction);
    const pts=tr.points,raw=tr.original_receipt_offsets_s;
    assert.ok(tr.source_key.length>=2&&pts.length===raw.length);
    const key=JSON.stringify(tr.source_key.slice(0,2));
    let prev=null,release=null,hit=null;
    for(let j=1;j<pts.length;j++){
      const a=pts[j-1],b=pts[j],dt=b[0]-a[0],dr=raw[j]-raw[j-1];
      if(!(dt>0&&dt<=1.5&&dr>0&&dr<=1.5)){
        if(hit)break;
        prev=null;release=null;continue;
      }
      const u=sign*(a[1]-station),v=sign*(b[1]-station);
      const cross=x=>u<x&&x<=v?[a[0]+dt*(x-u)/(v-u),raw[j-1]+dr*(x-u)/(v-u)]:null;
      const speed=tr.speed_available!==false&&Number.isFinite(b[2])&&b[2]>=0?b[2]:null;
      if(speed===null||speed<=2.5)release=null;
      else if(prev!==null&&prev<=2.5&&u>=-70&&u<=-10)release=[a[0],raw[j-1]];
      prev=speed;
      const arrival=cross(-10);
      if(!hit&&arrival)hit={pass:arrival,release,continued:null};
      if(hit&&cross(0)){
        // This is a subset tagged at the original passage, never a second count.
        hit.continued=hit.pass;
        break;
      }
    }
    if(hit){
      candidates++;
      const other=chosen.get(key);
      if(!other||other.pass[0]>hit.pass[0])chosen.set(key,hit);
    }
  }
  return {items:[...chosen.values()],duplicates:candidates-chosen.size};
}

function tally(grid,items,kind,lo,hi){
  const observed=empty(),receipt=empty(),switches={};
  let both=0,same=0;
  for(const event of items){
    if(event[kind]===null)continue;
    const [x,y]=event[kind].map(Math.floor);
    const a=x>=lo&&x<hi?grid[x]:'outside', b=y>=lo&&y<hi?grid[y]:'outside';
    if(a!=='outside')observed[a]++;
    if(b!=='outside')receipt[b]++;
    if(a==='outside'&&b==='outside')continue;
    switches[a+'-'+b]=(switches[a+'-'+b]||0)+1;
    if(['G','R'].includes(a)&&['G','R'].includes(b)){both++;if(a===b)same++;}
  }
  return {observed,receipt,both,same,switches};
}

function summarize(grid,items,lo,hi){
  const seconds=empty();
  for(const key of grid.slice(lo,hi))seconds[key]++;
  assert.equal(sum(seconds),hi-lo);
  const row={lo,hi,seconds};
  for(const kind of ['pass','release','continued']){
    row[kind]=tally(grid,items,kind,lo,hi);
    for(const axis of ['observed','receipt'])for(const k of keys){
      if(!seconds[k])assert.equal(row[kind][axis][k],0);
      if(kind==='continued')assert.ok(row[kind][axis][k]<=row.pass[axis][k]);
    }
  }
  return row;
}

function audit(){
  checkLock();
  const read=(dir,f)=>fs.readFileSync(path.join(dir,f+'.json'));
  const bytes=read(frozen,'snapshot'),manifest=JSON.parse(read(frozen,'manifest'));
  assert.equal(hash(bytes),manifest.snapshot_sha256);
  const snap=JSON.parse(bytes),saved=read(data,'nov-retained'),source=read(data,'nov-signals');
  const ref=read(validation,'nov24-refs'),refs=JSON.parse(ref);
  const old=JSON.parse(saved),trial=JSON.parse(source);
  for(const v of [old,trial,refs,manifest]){
    assert.equal(v.start,snap.start);assert.equal(v.end,snap.start+3600);
  }
  assert.equal(old.day,'nov');assert.equal(trial.day,'nov');
  assert.equal(old.recordHash,trial.recordHash);
  assert.equal(snap.time_basis,'receipt_debursted');
  assert.equal(snap.sites.length,7);
  const rows=[];
  for(const [i,site] of snap.sites.slice().sort((a,b)=>a.station_m-b.station_m).entries()){
    const before=old.originalSignals[i],after=trial.sites[i].replay;
    assert.deepEqual(changes(before,after),old.clocks[i]);
    for(const direction of dirs){
      const meta=old.rows.filter(r=>r.i===i&&r.direction===direction);
      const {phase,assumed,site:name}=meta[0];
      assert.equal(meta.length,12);assert.ok(site.name.startsWith(name));
      assert.equal(trial.sites[i].name,name);
      assert.equal(phase,direction==='westbound'?2:6);
      const original=channel(before,phase),extended=channel(after,phase);
      assert.equal(extended.length,3600);
      if(i===2)assert.equal(original.slice(0,cut),'?'.repeat(cut));
      const colors=(i===2?extended:original).slice(0,cut)+original.slice(cut);
      const bins=refs.spatial.observed.sites[site.id][direction].bins;
      for(const r of meta){
        assert.equal(r.phase,phase);assert.equal(r.assumed,assumed);
        // Retained Palm WB was separately remapped. Its sixth bin has 299
        // seconds versus 296 on the frozen strip. Neither qualifies here.
        const n=bins[r.bin-1].queueN;
        assert.equal(r.observed.coveredSeconds===300,n===300);
        if(i===5&&direction==='westbound'&&r.bin===6)assert.deepEqual([r.observed.coveredSeconds,n],[299,296]);
        else assert.equal(r.observed.coveredSeconds,n);
      }
      const mask=coverage(bins,site);
      const grid=[...labels(colors,mask,0,cut),...labels(colors,mask,cut,3600)];
      const {items,duplicates}=events(site.tracks,site.station_m,direction);
      const early=summarize(grid,items,0,cut),later=summarize(grid,items,cut,3600);
      const detail=bins.map((_,j)=>summarize(grid,items,j*300,j*300+300));
      for(const group of ['pass','release','continued'])for(const axis of ['observed','receipt']){
        for(const k of keys)assert.equal(early[group][axis][k]+later[group][axis][k],
          detail.reduce((s,r)=>s+r[group][axis][k],0));
      }
      rows.push({i,name,direction,phase,assumed,duplicates,early,later,detail});
    }
  }
  return {version:1,start:snap.start,cut,snapshotHash:hash(bytes),savedHash:hash(saved),
    signalHash:hash(source),refHash:hash(ref),rows};
}

function publish(report){
  const statics=path.join(root,'dashboard/static');
  const file=path.join(statics,'florida-simulation-phase-passage.local.json');
  const map=JSON.parse(fs.readFileSync(path.join(statics,'florida-simulation-phase-study.local.json'))).periods.nov;
  assert.equal(map.start,report.start);
  const old=JSON.parse(fs.readFileSync(path.join(data,'nov-retained.json')));
  const trial=JSON.parse(fs.readFileSync(path.join(data,'nov-signals.json')));
  const clocks=map.evidence.map((s,i)=>{
    assert.deepEqual(s.prior,old.originalSignals[i]);assert.deepEqual(s.trial,trial.sites[i].replay);
    return [s.prior,s.trial];
  });
  const reduce=r=>{
    const fields=kind=>['observed','receipt'].map(axis=>keys.map(k=>r[kind][axis][k]));
    return {seconds:keys.map(k=>r.seconds[k]),pass:fields('pass'),release:fields('release'),continued:fields('continued')};
  };
  const rows=report.rows.map(r=>({i:r.i,direction:r.direction,phase:r.phase,assumed:r.assumed,
    early:reduce(r.early),later:reduce(r.later),detail:r.detail.map(reduce)}));
  const content=JSON.stringify({version:1,start:report.start,cut,keys,clockHash:hash(JSON.stringify(clocks)),rows});
  if(fs.existsSync(file))assert.equal(hash(fs.readFileSync(file)),hash(content));
  else fs.writeFileSync(file,content,{mode:0o600,flag:'wx'});
}

if(require.main===module){
  const report=audit(),filename=path.join(data,'nov-phase-passage.json');
  const payload=JSON.stringify(report);
  if(fs.existsSync(filename))assert.equal(hash(fs.readFileSync(filename)),hash(payload));
  else fs.writeFileSync(filename,payload,{mode:0o600,flag:'wx'});
  if(process.argv.includes('--publish'))publish(report);
  console.log('Verified passage and release summaries for',report.rows.length,'directions.');
}
module.exports={audit,coverage,labels,events,tally,summarize};
