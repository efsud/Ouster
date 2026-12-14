/* Why can the recorded connected queue be zero? Inspect the frozen
 * November observations in memory. No synthesized paths, raw-frame reads,
 * controller inputs, recalibration or changes to archived scores. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {evaluate,summarize}=require('./florida_hour_kpis.cjs');
const {checkLock}=require('./sr436_phase_compare.cjs');
const root=path.resolve(__dirname,'..');
const frozen=path.join(root,'data/frozen/florida/20261124T194525Z');
const source=path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-refs.json');
const saved=path.join(root,'data/mgctm/phase-study-20261214/nov-retained.json');
const digest=b=>createHash('sha256').update(b).digest('hex');
const types=new Set([1,2,3,4,5,6,7,8,9,15]);
const directions=['eastbound','westbound'];
const reasons=['noPoint','noSpeed','moving','excluded','tooFar','zeroTail','positive'];
const sum=(list,f)=>list.reduce((s,r)=>s+f(r),0);
function near(a,b){
  if(a===null||b===null)assert.equal(a,b);
  else assert.ok(Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<1e-7);
}

// Reconstruct eligibility separately from evaluate(). Keep left/right or
// context-only points in the diagnostic so that their exclusion is visible.
function scan(tracks,station,direction,seconds=3600){
  assert.ok(directions.includes(direction));
  const sign=direction==='eastbound'?1:-1;
  const grid=Array.from({length:seconds},()=>({points:0,valid:0,slow:0,turn:0,context:0,turnNear:false,confirmedRate:false,distances:[]}));
  for(const tr of tracks){
    if(tr.method||tr.direction!==direction||!types.has(Number(tr.class_type))||tr.points.length<2)continue;
    const turn=tr.movement?.turn;
    for(let j=1;j<tr.points.length;j++){
      const a=tr.points[j-1],b=tr.points[j],dt=b[0]-a[0];
      if(!(dt>0&&dt<=3))continue;
      for(let t=Math.max(0,Math.ceil(a[0]));t<b[0]&&t<seconds;t++){
        const x=(a[1]-station)*sign+(b[1]-a[1])*sign*(t-a[0])/dt;
        if(x< -70||x> -10)continue;
        const v=grid[t];v.points++;
        if(tr.speed_available===false||!Number.isFinite(b[2])||b[2]<0)continue;
        v.valid++;
        if(b[2]>2.5)continue;
        v.slow++;
        if(tr.stationary_context)v.context++;
        else if(turn&&turn!=='straight'){
          v.turn++;
          if(x< -10&&x>= -22)v.turnNear=true;
        }else{
          v.distances.push(-10-x);
          if(x< -10&&Math.abs(b[1]-a[1])/dt<=2.5)v.confirmedRate=true;
        }
      }
    }
  }
  for(const v of grid){
    v.distances.sort((a,b)=>a-b);
    let tail=0;
    for(const dist of v.distances){
      if(dist-tail>12)break;
      tail=dist;
    }
    v.tail=tail;
    v.nearest=v.distances.find(x=>x>0)??null;
    v.reason=!v.points?'noPoint':!v.valid?'noSpeed':!v.slow?'moving':
      !v.distances.length?'excluded':tail>0?'positive':v.distances[0]>12?'tooFar':'zeroTail';
  }
  return grid;
}

function explain(grid){
  assert.equal(grid.length,300);
  const counts=Object.fromEntries(reasons.map(key=>[key,grid.filter(v=>v.reason===key).length]));
  assert.equal(sum(Object.values(counts),x=>x),300);
  const nearest=grid.map(v=>v.nearest).filter(Number.isFinite).sort((a,b)=>a-b);
  const tails=grid.map(v=>v.tail).sort((a,b)=>a-b);
  const p95=.95*tails[284]+.05*tails[285];
  const fifteenth=nearest[14]??null;
  assert.equal(counts.positive>=15,p95>0);
  assert.equal(fifteenth!==null&&fifteenth<=12,p95>0);
  return {p95,counts,eligibleSeconds:nearest.length,fifteenth,
    rateSeconds:grid.filter(v=>v.confirmedRate).length,
    turnNearSeconds:grid.filter(v=>v.turnNear).length,
    eitherNearSeconds:grid.filter(v=>v.turnNear||v.tail>0).length,
    points:sum(grid,v=>v.points),valid:sum(grid,v=>v.valid),slow:sum(grid,v=>v.slow),
    turns:sum(grid,v=>v.turn),context:sum(grid,v=>v.context),
    cause:p95>0?'positive':fifteenth===null?'few':'distance'};
}

function group(rows){
  const zero=rows.filter(r=>r.p95===0);
  return {n:rows.length,zero:zero.length,positive:rows.length-zero.length,
    few:zero.filter(r=>r.cause==='few').length,distance:zero.filter(r=>r.cause==='distance').length,
    anyConnected:zero.filter(r=>r.counts.positive>0).length,
    enoughRate:zero.filter(r=>r.rateSeconds>=15).length,
    rateSeconds:sum(zero,r=>r.rateSeconds),
    turnReaches:zero.filter(r=>r.turnNearSeconds>=15).length,
    eitherReaches:zero.filter(r=>r.eitherNearSeconds>=15).length,
    anyStopped:zero.filter(r=>r.stopped>0).length,
    points:sum(zero,r=>r.points),valid:sum(zero,r=>r.valid),slow:sum(zero,r=>r.slow),
    turns:sum(zero,r=>r.turns),context:sum(zero,r=>r.context),
    counts:Object.fromEntries(reasons.map(k=>[k,sum(zero,r=>r.counts[k])]))};
}

function audit(){
  checkLock();
  const manifest=JSON.parse(fs.readFileSync(path.join(frozen,'manifest.json')));
  const bytes=fs.readFileSync(path.join(frozen,'snapshot.json'));
  assert.equal(digest(bytes),manifest.snapshot_sha256);
  const snap=JSON.parse(bytes),reference=fs.readFileSync(source),savedBytes=fs.readFileSync(saved);
  const refs=JSON.parse(reference),run=JSON.parse(savedBytes);
  for(const record of [manifest,refs,run]){
    assert.equal(record.start,snap.start);assert.equal(record.end,snap.start+3600);
  }
  assert.equal(run.day,'nov');assert.equal(refs.coverageSource,'frozen_frames_and_phases');
  assert.equal(snap.sites.length,7);assert.equal(run.rows.length,168);
  const nodes=[],attrs={};
  for(const site of snap.sites){
    const meta=refs.sites.find(r=>r.id===site.id);
    for(const tr of site.tracks){
      if(!tr.method&&types.has(Number(tr.class_type))&&directions.includes(tr.direction)&&tr.points.length>=2)
        nodes.push({tr,site:site.id,id:nodes.length});
    }
    for(const dir of directions){
      const bins=refs.spatial.observed.sites[site.id][dir].bins;
      // Only a 300/300 count identifies every single covered second.
      // Omit the entire interval otherwise. No estimated coverage.
      const covered=bins.map(b=>(b.queueN===300?'1':'0').repeat(300)).join('');
      attrs[site.id+'|'+dir]={...meta.directions[dir],covered};
    }
  }
  assert.equal(nodes.length,refs.observedFragments);
  const base=evaluate(snap,{nodes},attrs,false,null);
  const rows=[];
  for(const [i,site] of snap.sites.slice().sort((a,b)=>a.station_m-b.station_m).entries()){
    for(const direction of directions){
      const grid=scan(site.tracks,site.station_m,direction);
      const approach=base.get(site.id+'|'+direction);
      const bins=refs.spatial.observed.sites[site.id][direction].bins;
      for(const [j,b] of bins.entries()){
        const r=run.rows.find(x=>x.i===i&&x.direction===direction&&x.bin===j+1);
        assert.equal(r.start,snap.start+j*300);
        assert.ok(site.name.startsWith(r.site));
        const paired=Number.isFinite(r.errors.queue.before)&&Number.isFinite(r.errors.queue.after);
        if(b.queueN!==300){assert.ok(!paired);continue;}
        const lo=j*300,z=grid.slice(lo,lo+300),original=summarize([approach],lo,lo+300);
        const stats=explain(z);
        for(const [s,v] of z.entries()){
          near(v.tail,approach.queue[lo+s]);
        }
        near(stats.p95,b.v.queue);near(original.v.queue,b.v.queue);
        for(const metric of ['control','stopped'])near(original.v[metric],b.v[metric]);
        for(const field of ['entries','controlN','stoppedN'])assert.equal(original[field],b[field]);
        assert.equal(stats.counts.positive,original.audit.positiveQueueSeconds);
        if(paired){
          near(r.observed.queue,stats.p95);near(r.observed.delay,b.v.control);
          assert.equal(r.observed.n,b.controlN);assert.equal(r.observed.coveredSeconds,300);
        }
        rows.push({i,name:r.site,direction,bin:j+1,paired,delay:b.v.control,complete:b.controlN,
          stopped:b.v.stopped,stoppedN:b.stoppedN,...stats});
      }
    }
  }
  const validation=[];
  for(let j=0;j<12;j++)for(const scope of ['corridor',...directions]){
    const subset=rows.filter(r=>r.bin===j+1&&(scope==='corridor'||scope===r.direction));
    if(subset.length!==(scope==='corridor'?14:7))continue;
    const b=refs.modes.observed[scope].bins[j].audit;
    assert.equal(b.queueSeconds,300*subset.length);
    assert.equal(sum(subset,r=>r.counts.positive),b.positiveQueueSeconds);
    validation.push({bin:j+1,scope,positive:b.positiveQueueSeconds});
  }
  const eligible=rows.filter(r=>r.paired);
  assert.equal(eligible.length,run.summary.queue.n);
  const sites=[];
  for(let i=0;i<7;i++)for(const direction of directions){
    const subset=eligible.filter(r=>r.i===i&&r.direction===direction);
    sites.push({i,direction,...group(subset)});
  }
  return {version:1,start:snap.start,snapshotHash:manifest.snapshot_sha256,
    referenceHash:digest(reference),savedHash:digest(savedBytes),fragments:nodes.length,
    validation,completeCoverage:rows.length,paired:group(eligible),sites,rows};
}
function compact(report){
  return {version:1,start:report.start,rows:report.rows.filter(r=>r.paired).map(r=>({
    i:r.i,direction:r.direction,bin:r.bin,queue:r.p95,complete:r.complete,
    eligible:r.eligibleSeconds,near:r.counts.positive,consistent:r.rateSeconds,
    fifteenth:r.fifteenth,turns:r.turnNearSeconds
  }))};
}

if(require.main===module){
  const report=audit();
  if(process.argv.includes('--publish')){
    const dest=path.join(root,'dashboard/static/florida-simulation-phase-queue-evidence.local.json');
    const content=JSON.stringify(compact(report));
    if(fs.existsSync(dest))assert.equal(fs.readFileSync(dest,'utf8'),content,'Different evidence already exists');
    else fs.writeFileSync(dest,content,{mode:0o600,flag:'wx'});
  }
  console.log(JSON.stringify(report));
}
module.exports={scan,explain,group,audit,compact};
