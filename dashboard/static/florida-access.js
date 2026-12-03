'use strict';
// Read-only Florida access review. Source observations and stored layers stay immutable.
(function (root) {
  function localPoint(point, origin, radians) {
    const east = (point[1] - origin.lng) * 111320 * Math.cos(origin.lat * Math.PI / 180);
    const north = (point[0] - origin.lat) * 111320;
    return [east * Math.cos(radians) + north * Math.sin(radians),
      -east * Math.sin(radians) + north * Math.cos(radians)];
  }

  // Project each mapped mouth using both endpoint sensor frames. Keep the
  // interval between their estimates and the same 18 m allowance used for turns.
  function mouthRanges(snapshot, inventory, up, down, direction) {
    const pair = Math.min(inventory.sites.indexOf(up.id), inventory.sites.indexOf(down.id));
    return inventory.mouths.filter(m => m.pair === pair && m.direction === direction &&
      (m.inflow || m.outflow)).map(m => {
      const stations = [up, down].map(site => {
        const o = snapshot.transform_manifest?.sites?.[site.id]?.origin;
        const radians = site.projection_bearing_deg * Math.PI / 180;
        if (!Number.isFinite(o?.lat) || !Number.isFinite(o?.lng) || !Number.isFinite(radians)) return NaN;
        return site.station_m + localPoint(m.position, o, radians)[0];
      });
      return {node: m.node, low: Math.min(...stations) - 18, high: Math.max(...stations) + 18};
    });
  }

  function gapAccess(ranges, from, to) {
    if (ranges.some(r => !Number.isFinite(r.low) || !Number.isFinite(r.high))) return 'unknown';
    const low = Math.min(from, to), high = Math.max(from, to);
    return ranges.some(r => r.high >= low && r.low <= high) ? 'near_mouth' : 'clear';
  }

  function endpointTurn(track, departure, station, gates) {
    const flank = track[departure ? 'lateral_end_context' : 'lateral_start_context'];
    if (!flank || flank.length < 3 || !track.points?.length) return null;
    const points = track.points;
    const anchor = departure ? points.at(-1) : points[0];
    const samples = departure ? points.slice(-flank.length) : points.slice(0, flank.length);
    if (samples.length !== flank.length || samples.some((p,i) => p[0] !== flank[i][0] ||
        !Number.isFinite(p[1]) || !Number.isFinite(flank[i][1]) ||
        (i && (p[0] <= samples[i-1][0] || p[0] - samples[i-1][0] > 1.5)))) return null;
    const dt = samples.at(-1)[0] - samples[0][0];
    const dx = samples.at(-1)[1] - samples[0][1], dy = flank.at(-1)[1] - flank[0][1];
    const distance = Math.hypot(dx, dy);
    // Require both visibly oblique travel and sustained lateral displacement.
    if (dt < .7 || dt > 4 || Math.abs(dy) < 2.5 || distance/dt > 12 ||
        Math.abs(dy) < .5 * distance) return null;
    const y = departure ? flank.at(-1)[1] : flank[0][1];
    const side = departure ? 1 : -1;
    let best = null;
    for (const gate of gates) {
      if (gate.direction !== track.direction || !gate[departure ? 'outflow' : 'inflow']) continue;
      const offset = Math.hypot(anchor[1] - station - gate.x, y - gate.y);
      const cosine = side * (dx * gate.ux + dy * gate.uy) / distance;
      if (offset > 18 || cosine < Math.cos(35*Math.PI/180)) continue;
      if (!best || offset < best.distance_m) best = {node:gate.node, way:gate.way, pair:gate.pair,
        role:departure?'possible_outflow':'possible_inflow', distance_m:offset,
        speed_mps:distance/dt, heading_agreement:cosine};
    }
    return best;
  }

  // Compare co-observed samples only over short brackets. Never create a gap curve here.
  function overlapEvidence(a,b) {
    const p=a.points,q=b.points, errors=[], speeds=[], samples=[];
    if (p.length<5 || q.length<5 || q[0][0]<p[0][0] || q.at(-1)[0]<p.at(-1)[0] ||
        p.at(-1)[0]-q[0][0]<1) return null;
    let j=1, previous=null;
    for (const u of p) {
      if (u[0]<q[0][0]) continue;
      while (j<q.length-1 && q[j][0]<u[0]) j++;
      const v=q[j-1],w=q[j], dt=w[0]-v[0];
      if (u[0]>w[0] || dt<=0 || dt>1.5 || (previous!==null && u[0]-previous>1.5)) return null;
      previous=u[0];
      const f=(u[0]-v[0])/dt;
      errors.push(Math.abs(u[1]-v[1]-f*(w[1]-v[1])));
      speeds.push(Math.abs(u[2]-v[2]-f*(w[2]-v[2])));
      samples.push(u);
    }
    if (samples.length<3 || samples.at(-1)[0]-samples[0][0]<1 || Math.abs(samples.at(-1)[1]-samples[0][1])<10) return null;
    errors.sort((x,y)=>x-y);speeds.sort((x,y)=>x-y);
    const mid=Math.floor(errors.length/2), position=errors[mid], speed=speeds[mid];
    if (!(position<=3 && errors[Math.ceil(.95*errors.length)-1]<=5 && speed<=3)) return null;
    return {cost:position/3+speed/12,source_keys:[a.source_key,b.source_key],
      overlap_time:[samples[0][0],samples.at(-1)[0]],samples:samples.length,
      median_position_error_m:position,median_speed_error_mps:speed};
  }

  function overlaps(up,down,aa,bb,used) {
    const options=[], aCosts=new Map(), bCosts=new Map();
    for(const a of aa) {
      if(used.departure.has(a.site+'|'+a.index)) continue;
      const tr=up.tracks[a.index],first=tr.points[0][0];
      let lo=0,hi=bb.length;
      while(lo<hi){const mid=(lo+hi)>>>1;if(bb[mid].t<first)lo=mid+1;else hi=mid;}
      for(let j=lo; j<bb.length && bb[j].t<=a.t-1; j++) {
        const b=bb[j];
        if(used.arrival.has(b.site+'|'+b.index) || a.class_type!==b.class_type) continue;
        const ev=overlapEvidence(tr,down.tracks[b.index]);
        if(!ev)continue;
        options.push({a,b,ev});
        for(const [index,costs] of [[a.index,aCosts],[b.index,bCosts]]) {
          if(!costs.has(index))costs.set(index,[]);
          costs.get(index).push(ev.cost);
        }
      }
    }
    const supported=(cost,list)=>list.every(other=>other===cost || other-cost>=.5) && list.filter(v=>v===cost).length===1;
    const matches=[];
    for(const {a,b,ev} of options) {
      if(!supported(ev.cost,aCosts.get(a.index)) || !supported(ev.cost,bCosts.get(b.index)))continue;
      used.departure.add(a.site+'|'+a.index);used.arrival.add(b.site+'|'+b.index);
      matches.push({...ev,sites:[a.site,b.site],direction:up.tracks[a.index].direction,
        departure_index:a.index,arrival_index:b.index,identity:'unverified_overlap',kpi_eligible:false});
    }
    return matches;
  }

  function review(snapshot, layers, inventory) {
    if (!inventory?.sites || layers?.state !== 'ready' ||
        snapshot?.generated_at !== layers.snapshot_generated_at) throw Error('Access review requires aligned Florida inputs');
    const bySite = new Map(), blocked = {departure:new Map(), arrival:new Map()};
    const key = (site,i) => site+'|'+i;
    const audit = {local:{reviewed:0, withheld:0, unresolved_endpoints:0},
      adjacent:{reviewed:0, withheld:0, unresolved_endpoints:0},
      groupLocal:{reviewed:0,withheld:0,unresolved_endpoints:0},
      groupAdjacent:{reviewed:0,withheld:0,unresolved_endpoints:0}, endpoints:[]};
    for (const site of snapshot.sites) {
      const k = inventory.sites.indexOf(site.id);
      const origin = snapshot.transform_manifest?.sites?.[site.id]?.origin;
      const bearing = site.projection_bearing_deg * Math.PI / 180;
      const gates = [];
      if (k >= 0 && Number.isFinite(origin?.lat) && Number.isFinite(origin?.lng) && Number.isFinite(bearing)) {
        for (const m of inventory.mouths.filter(g => g.pair === k || g.pair === k-1)) {
          const [x,y] = localPoint(m.position,origin,bearing), [bx,by] = localPoint(m.toward,origin,bearing);
          const size = Math.hypot(bx-x,by-y);
          if (size > .1) gates.push({...m,x,y,ux:(bx-x)/size,uy:(by-y)/size});
        }
      }
      const idx = new Map();
      bySite.set(site.id,{idx,site});
      for (const [i,tr] of site.tracks.entries()) {
        if (tr.method || !tr.points?.length) continue;
        for (const role of ['departure','arrival']) {
          const end = role === 'departure', p = end ? tr.points.at(-1) : tr.points[0];
          const bucket = role+'|'+Math.floor(p[0]*10);
          if (!idx.has(bucket)) idx.set(bucket,[]);
          idx.get(bucket).push({i,p});
          if (!gates.length || !['1','2','3','4','5','6','7','8','9','15'].includes(String(tr.class_type))) continue;
          const ev = endpointTurn(tr,end,site.station_m,gates);
          if (ev) {
            blocked[role].set(key(site.id,i), ev);
            audit.endpoints.push({...ev,site:site.id,index:i,direction:tr.direction,time_s:p[0]});
          }
        }
      }
    }
    function resolve(site, role, p, ref) {
      const s = bySite.get(site);
      if (!s || !p) return [];
      const near = ({p:q}) => Math.abs(q[0]-p[0])<.06 && Math.abs(q[1]-p[1])<=.11;
      const candidates = [];
      for (let d=-1; d<=1; d++) {
        const bucket = role+'|'+(Math.floor(p[0]*10)+d);
        for (const v of s.idx.get(bucket)||[]) if (near(v)) candidates.push(v.i);
      }
      if (ref?.source_fragment_indices?.length) {
        return candidates.filter(i => ref.source_fragment_indices.includes(i));
      }
      return candidates;
    }
    function keep(path, metric, adjacent) {
      metric.reviewed++;
      let unresolved=false;
      for (const side of ['departure','arrival']) {
        const end=side==='departure', site=path.site || path.sites?.[end?0:path.sites.length-1];
        const indices=resolve(site,side,end?path.points?.[0]:path.points?.at(-1),path.endpoint_provenance?.[side]);
        if (indices.length!==1) {unresolved=true;continue;}
        const i=indices[0], movement=bySite.get(site).site.tracks[i].movement;
        const dir=movement?.[end?'outgoing_direction':'incoming_direction'];
        if (blocked[side].has(key(site,i)) || (adjacent && movement && movement.state!=='unknown' &&
            (movement[end?'can_match_next':'can_match_previous']===false || (dir && dir!==path.direction)))) {
          metric.withheld++;return false;
        }
      }
      if (unresolved) metric.unresolved_endpoints++;
      return true;
    }
    function screen(group,local,adjacent) {
      return {...group,within_intersection:(group.within_intersection||[]).filter(p=>keep(p,local,false)),
        between_intersections:(group.between_intersections||[]).filter(p=>keep(p,adjacent,true))};
    }
    const revised=screen(layers,audit.local,audit.adjacent);
    if (layers.trajectory_groups) revised.trajectory_groups=screen(layers.trajectory_groups,audit.groupLocal,audit.groupAdjacent);
    // The residual extensions were removed from the figure. They do not own endpoints.
    delete revised.residual_color;
    return {layers:revised,blocked,audit,inventory};
  }

  const api = {review,endpointTurn,overlaps,mouthRanges,gapAccess};
  if (typeof module !== 'undefined' && module.exports) module.exports=api;
  else root.FloridaAccess=api;
})(globalThis);
