'use strict';
// Compare the displayed peak assignments with the previous westbound-only recovery.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const {build} = require('../dashboard/static/uncertain-connections.js');
const {review, mouthRanges, gapAccess} = require('../dashboard/static/florida-access.js');
const inventory = require('../dashboard/static/sr436-access.json');

const [archive, output, ledgerFolder] = process.argv.slice(2);
if (!archive || !output) throw Error('Usage: node scripts/audit_corridor_peaks.cjs FROZEN_ROOT REPORT [NEW_LEDGER_FOLDER]');
if (ledgerFolder) fs.mkdirSync(ledgerFolder, {mode:0o700});
const pairKey = p => JSON.stringify(p.endpoint_provenance);
const result = {};
for (const [peak,capture] of [['am','20261113T140000Z'], ['pm','20261113T230000Z']]) {
  const dir = path.join(archive,capture);
  const manifest = JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));
  function read(file) {
    const bytes = fs.readFileSync(path.join(dir,file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), manifest.checksums[file]);
    return JSON.parse(bytes);
  }
  const s = read('snapshot.json'), layers = read('reconstruction.json');
  assert.equal(s.end-s.start, 7200);
  const access = review(s,layers,inventory);
  const baseline = build(s,layers,{access});
  const revised = build(s,layers,{access,corridorRecovery:true});
  assert.equal(revised.links.length,12);
  const old = new Set(baseline.paths.map(pairKey));
  const current = new Set(revised.paths.map(pairKey));
  assert.equal(current.size,revised.paths.length);
  for (const key of old) assert(current.has(key));
  assert.deepEqual(revised.overlaps,baseline.overlaps);
  const sites = new Map(s.sites.map(site=>[site.id,site]));
  const used = {arrival:new Set(),departure:new Set()};
  function reserve(side,site,index) {
    const id = site+'|'+index;
    assert(!used[side].has(id) && !access.blocked[side].has(id));
    used[side].add(id);
  }
  const rows = revised.links.map(link=>{
    const [up,down] = link.sites.map(id=>sites.get(id));
    const sign = link.direction==='eastbound'?1:-1;
    const index = inventory.sites.indexOf(up.id);
    assert.equal(inventory.sites.indexOf(down.id)-index,sign);
    const mouths = inventory.mouths.filter(m=>m.pair===Math.min(index,index+sign) && m.direction===link.direction);
    const ranges = mouthRanges(s,inventory,up,down,link.direction);
    const row = {sites:link.sites,names:[up,down].map(site=>site.name.split(' &')[0]),direction:link.direction,
      mappedIn:mouths.filter(m=>m.inflow).length,mappedOut:mouths.filter(m=>m.outflow).length,
      screenedEntries:link.possibleInflow,screenedExits:link.possibleOutflow,
      departures:link.departures,arrivals:link.arrivals,prior:0,addedHigher:0,addedAmbiguous:0,
      higher:0,ambiguous:0,nearMouth:0,unknownAccess:0,overlaps:link.overlaps,
      noCandidate:link.noCandidate,unmatchedDepartures:link.unmatchedDepartures,unmatchedArrivals:link.unmatchedArrivals};
    for (const p of revised.paths.filter(p=>p.sites[0]===up.id && p.sites[1]===down.id)) {
      assert.equal(p.direction,link.direction);
      assert.equal(p.kpi_eligible,false);
      const ref = p.endpoint_provenance, added = !old.has(pairKey(p));
      const high = p.review.tier==='stronger';
      row[high?'higher':'ambiguous']++;
      if (added) row[high?'addedHigher':'addedAmbiguous']++; else row.prior++;
      for (const [side,site] of [['departure',up],['arrival',down]]) {
        const i = ref[side].source_fragment_indices[0], tr = site.tracks[i];
        reserve(side,site.id,i);
        const n = side==='departure'?-1:0;
        assert.deepEqual(p.points.at(side==='departure'?0:-1).slice(0,2),tr.points.at(n).slice(0,2));
      }
      const exposure = gapAccess(ranges,p.points[0][1],p.points.at(-1)[1]);
      assert.equal(p.review.accessExposure,exposure);
      if (exposure!=='clear') {
        assert(!high);
        row[exposure==='near_mouth'?'nearMouth':'unknownAccess']++;
      }
      if (!added) continue;
      assert.equal(p.method,'corridor_bounded_acceleration_v1');
      assert(p.review.sameClass && p.review.elapsedSeconds<=12 && p.review.peakAcceleration<=6);
      for (let i=1;i<p.points.length;i++) {
        const [t,x,v]=p.points[i], [t0,x0,v0]=p.points[i-1], dt=t-t0;
        assert(dt>0 && sign*(x-x0)>=-1e-8 && v>=-1e-8 && v<=35+1e-8,JSON.stringify({dt,x,x0,v,t,t0,sites:p.sites,sign}));
        assert(Math.abs(v-v0)<=6*dt+1e-8 && Math.abs(sign*(x-x0)-dt*(v+v0)/2)<1e-7);
      }
    }
    assert.equal(row.higher+row.ambiguous,link.added);
    assert.equal(row.unmatchedDepartures,row.departures-link.added-row.overlaps);
    assert.equal(row.unmatchedArrivals,row.arrivals-link.added-row.overlaps);
    return row;
  });
  for (const o of revised.overlaps) {
    reserve('departure',o.sites[0],o.departure_index);
    reserve('arrival',o.sites[1],o.arrival_index);
  }
  result[peak]={capture,start:s.start,end:s.end,source_sha256:manifest.checksums,rows};
  if (ledgerFolder) {
    const ledger={capture,source_sha256:manifest.checksums,method:revised.method,
      paths:revised.paths,overlaps:revised.overlaps};
    fs.writeFileSync(path.join(ledgerFolder,peak+'.json.gz'),zlib.gzipSync(JSON.stringify(ledger)),{flag:'wx',mode:0o600});
  }
  console.log(peak,rows.length,'directed links;',current.size-old.size,'additional pairs');
}
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
