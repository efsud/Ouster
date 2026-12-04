'use strict';
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const assert=require('node:assert/strict');
const {estimatedPositions,allowanceMeters}=require('../dashboard/static/westbound-motion.js');
const [calFile,amFile,pmFile,ledgerDir,outFile]=process.argv.slice(2);
if(!outFile)throw Error('Supply calibration, AM holdout and PM holdout reports, peak ledger directory and output JSON');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const cal=read(calFile),dirs=['eastbound','westbound'];
const round=x=>Number(x.toFixed(4));
function coverage(errors,padding){
 return {tracks:errors.length,physical_only:errors.filter(x=>x<=1e-7).length,
  with_allowance:errors.filter(x=>x<=padding+1e-7).length};
}
const report={calibration:{window_s:cal.relative_time_window_s,snapshot_sha256:cal.snapshot_sha256,directions:{}},holdouts:{},field_replay:{}};
for(const dir of dirs){
 const errors=cal.unique_track_required_padding_m[dir].slice().sort((a,b)=>a-b);
 const padding=Math.ceil(10*errors[Math.ceil(.9*errors.length)-1])/10;
 assert.equal(padding,allowanceMeters[dir],'Re-evaluate frozen calibration before changing the deployed allowance');
 report.calibration.directions[dir]={...coverage(errors,padding),allowance_m:padding};
}
for(const [peak,file] of [['am',amFile],['pm',pmFile]]){
 const proxy=read(file),out=report.holdouts[peak]={window_s:proxy.relative_time_window_s,snapshot_sha256:proxy.snapshot_sha256,directions:{}};
 if(peak==='am')assert(cal.snapshot_sha256===proxy.snapshot_sha256 && cal.relative_time_window_s[1]<=proxy.relative_time_window_s[0]);
 for(const dir of dirs){
  const rows=proxy.rows.filter(r=>r.direction===dir && r.model==='after');
  const sum=k=>rows.reduce((n,r)=>n+r.position_range[k],0);
  const n=sum('gaps');
  out.directions[dir]={...coverage(proxy.unique_track_required_padding_m[dir],allowanceMeters[dir]),
   directed_blocks:new Set(rows.map(r=>r.link.join('|'))).size,masked_gap_trials:n,no_physical_range:sum('unavailable'),
   mean_absolute_error_m:{current:round(sum('sumGapCurrentMAE')/n),physical_midpoint:round(sum('sumGapMidpointMAE')/n)}};
 }
 const ledger=JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ledgerDir,peak+'.json.gz'))));
 const blocks={};
 for(const p of ledger.paths){
  const key=p.sites.join(' → '),group=blocks[key]??={direction:p.direction,links:0,physical_only:0,with_allowance:0,unavailable:0};
  group.links++;
  const range=estimatedPositions(p.points,p.direction);
  group[!range?'unavailable':range.padding?'with_allowance':'physical_only']++;
 }
 report.field_replay[peak]={capture:ledger.capture,source_sha256:ledger.source_sha256,method:ledger.method,blocks};
}
fs.writeFileSync(outFile,JSON.stringify(report,null,2)+'\n');
