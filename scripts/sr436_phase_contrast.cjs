/* Compare the recorded SR-436 phase assignment with the other through
 * channel on the same seconds. Retrospective November evidence only. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {checkLock}=require('./sr436_phase_compare.cjs');
const {coverage,labels,events,summarize}=require('./sr436_phase_passage.cjs');
const root=path.resolve(__dirname,'..'),data=path.join(root,'data/mgctm/phase-study-20261214');
const digest=b=>createHash('sha256').update(b).digest('hex');
const read=(file,hash)=>{
  const b=fs.readFileSync(file);
  if(hash)assert.equal(digest(b),hash);
  return JSON.parse(b);
};
const keys=['GG','GR','GX','RG','RR','RX','X'];
const kinds=['pass','release','continued'];
const axes=['observed','receipt'];
const totals=(rows,get)=>rows.reduce((s,r)=>s+get(r),0);
const color=c=>c==='G'||c==='R'?c:'X';
function pairs(own,other){
  assert.equal(own.length,other.length);
  return own.map((a,t)=>color(a)==='X'?'X':a+color(other[t]));
}
function span(grid,items,lo,hi){
  const episodes=[],at=[];
  for(let j=lo;j<hi;j++){
    if(j===lo||grid[j]!==grid[j-1]){
      const row={key:grid[j],lo:j,hi:j};
      for(const k of kinds)row[k]=[0,0];
      episodes.push(row);
    }
    at[j]=episodes.at(-1);
    at[j].hi=j+1;
  }
  const shifts={};
  for(const e of items)for(const k of kinds){
    if(!e[k])continue;
    const [a,b]=e[k].map(t=>at[Math.floor(t)]);
    if(a)a[k][0]++;
    if(b)b[k][1]++;
    if(k==='pass'&&a?.key!==b?.key){
      const change=(a?.key??'outside')+'-'+(b?.key??'outside');
      shifts[change]=(shifts[change]||0)+1;
    }
  }
  const groups={};
  for(const key of keys){
    const part=episodes.filter(r=>r.key===key);
    const z={seconds:totals(part,r=>r.hi-r.lo),runs:part.length};
    for(const kind of kinds)z[kind]=axes.map((_,a)=>{
      const n=totals(part,r=>r[kind][a]);
      const active=part.filter(r=>r[kind][a]>0).length;
      return {n,active,remaining:n-Math.max(0,...part.map(r=>r[kind][a]))};
    });
    groups[key]=z;
  }
  assert.equal(totals(Object.values(groups),r=>r.seconds),hi-lo);
  return {lo,hi,groups,shifts,contrast:episodes.filter(r=>r.key==='GR'||r.key==='RG')};
}
function verify(part,source){
  for(const c of ['G','R']){
    const group=keys.filter(k=>k[0]===c).map(k=>part.groups[k]);
    assert.equal(totals(group,r=>r.seconds),source.seconds[c]);
    for(const k of kinds)for(const [j,axis] of axes.entries()){
      assert.equal(totals(group,r=>r[k][j].n),source[k][axis][c]);
    }
  }
}

function analyze(){
  checkLock();
  const baseline=read(path.join(data,'nov-phase-passage.json'));
  const {start,cut}=baseline;
  assert.equal(cut,620);assert.equal(baseline.rows.length,14);
  const original=read(path.join(data,'nov-retained.json'),baseline.savedHash);
  const trial=read(path.join(data,'nov-signals.json'),baseline.signalHash);
  const snap=read(path.join(root,'data/frozen/florida/20261124T194525Z/snapshot.json'),baseline.snapshotHash);
  const refs=read(path.join(root,'data/mgctm/validation-20261124-20261208T200100/nov24-refs.json'),baseline.refHash);
  const stations=snap.sites.slice().sort((a,b)=>a.station_m-b.station_m);
  const rows=baseline.rows.map(source=>{
    const {i,direction,phase,name,assumed}=source,site=stations[i];
    assert.equal(phase,direction==='eastbound'?6:2);
    assert.ok(site.name.startsWith(name));
    const mask=coverage(refs.spatial.observed.sites[site.id][direction].bins,site);
    const grid=p=>{
      const colors=runs=>runs.map(([n,s])=>s[p-1].repeat(n)).join('');
      const before=colors(original.originalSignals[i]);
      const used=i===2?colors(trial.sites[i].replay).slice(0,cut)+before.slice(cut):before;
      return [...labels(used,mask,0,cut),...labels(used,mask,cut,3600)];
    };
    const own=grid(phase),other=grid(8-phase),joint=pairs(own,other);
    const {items,duplicates}=events(site.tracks,site.station_m,direction);
    assert.equal(duplicates,source.duplicates);
    const row={i,direction,phase,name,assumed};
    for(const label of ['early','later']){
      const prior=source[label],{lo,hi}=prior;
      assert.deepEqual(summarize(own,items,lo,hi),prior);
      row[label]=span(joint,items,lo,hi);
      verify(row[label],prior);
    }
    row.bins=source.detail.map(prior=>{
      const {lo,hi}=prior;
      assert.deepEqual(summarize(own,items,lo,hi),prior);
      const z=span(joint,items,lo,hi);
      verify(z,prior);
      // Clipping runs to bins changes their number. Do not add bin runs.
      return {lo,hi,groups:z.groups};
    });
    for(const key of keys){
      const check=f=>assert.equal(totals(row.bins,v=>f(v.groups[key])),
        f(row.early.groups[key])+f(row.later.groups[key]));
      check(z=>z.seconds);
      for(const k of kinds)for(let j=0;j<2;j++)check(z=>z[k][j].n);
    }
    return row;
  });
  // Both directions face the same two clocks. Check every shared interval.
  for(const a of rows.filter(r=>r.phase===6)){
    const b=rows.find(r=>r.phase===2&&a.i===r.i);
    for(const label of ['early','later']){
      const opposite=b[label].contrast.map(r=>[r.lo,r.hi,r.key[1]+r.key[0]]);
      assert.deepEqual(a[label].contrast.map(r=>[r.lo,r.hi,r.key]),opposite);
      for(const k of ['GG','RR'])assert.equal(a[label].groups[k].seconds,b[label].groups[k].seconds);
    }
  }
  return {version:1,start,cut,signalHash:baseline.signalHash,rows};
}
function publish(report){
  const folder=path.join(root,'dashboard/static');
  const prior=read(path.join(folder,'florida-simulation-phase-passage.local.json'));
  assert.equal(prior.start,report.start);
  const pack=part=>Object.fromEntries(keys.slice(0,-1).map(k=>{
    const g=part.groups[k];
    const counts=kind=>g[kind].map(z=>[z.n,z.active,z.remaining]);
    return [k,{seconds:g.seconds,runs:g.runs,...Object.fromEntries(kinds.map(f=>[f,counts(f)]))}];
  }));
  const rows=report.rows.map(r=>({i:r.i,phase:r.phase,early:pack(r.early),later:pack(r.later),bins:r.bins.map(pack)}));
  const text=JSON.stringify({version:1,source:digest(JSON.stringify(prior)),rows});
  const file=path.join(folder,'florida-simulation-phase-contrast.local.json');
  if(fs.existsSync(file))assert.equal(digest(fs.readFileSync(file)),digest(text));
  else fs.writeFileSync(file,text,{mode:0o600,flag:'wx'});
}
if(require.main===module){
  const out=analyze();
  const filename=path.join(data,'nov-phase-contrast.json'),bytes=JSON.stringify(out);
  if(fs.existsSync(filename))assert.equal(digest(fs.readFileSync(filename)),digest(bytes));
  else fs.writeFileSync(filename,bytes,{mode:0o600,flag:'wx'});
  if(process.argv.includes('--publish'))publish(out);
  console.log('Verified two clocks and',out.rows.length,'directions.');
}
module.exports={analyze,span,pairs,verify};
