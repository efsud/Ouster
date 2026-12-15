'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),test=require('node:test');
const lib=require('../static/florida-observed-movements.js');
const {create,archive,extract,target,service}=require('../../scripts/sr436_movement_export.cjs');
const skip=![archive,target,service].every(p=>fs.existsSync(p));
const read=p=>JSON.parse(fs.readFileSync(p));
const group=(rows,k)=>rows.reduce((n,d)=>n+Number(d[k]),0);

test('stable joint support excludes cases where either color is unresolved',()=>{
  assert.deepEqual(lib.joint({GG:10,RR:3,YY:2,GR:5,RG:4,'?G':21,'R?':8,'??':2}),
    {n:24,same:15,bothGreen:10,differ:9,unresolved:31});
  assert.deepEqual(lib.joint({}),{n:0,same:0,bothGreen:0,differ:0,unresolved:0});
});

test('signal support is distinct from event coverage and the number of time bins',()=>{
  const v=lib.stats({outcome:{G:34,R:2,Y:1,transition:4,uninitialized:5},
    byBin:[{G:31,R:2,Y:1},{G:3},{}]});
  assert.deepEqual(v,{n:46,g:34,r:2,y:1,u:9,greenBins:2,redBins:1});
});

test('aggregate export reproduces local evidence with no raw or reference identities',{skip},()=>{
  const packet=read(target);
  assert.deepEqual(create(),packet);
  const s=JSON.stringify(packet);
  for(const v of ['OBC-','source_key','payload','session_id','classType','classes','samples','observed_tracks',
    'sqlite','/Users','raw.sqlite3','protocol','frame','trajectory','rotation'])assert.ok(!s.includes(v),v);
  assert.equal(lib.rows(packet.sites[1],'N','departure')[1].assignment,'Shared left');
  assert.equal(lib.rows(packet.sites[2],'S','entry')[0].status,'No classified tracks');
  assert.equal(lib.rows(packet.sites[4],'E','departure')[2].status,'Event absent');
  assert.equal(lib.rows(packet.sites[2],'W','departure')[0].status,'No stable color');
  assert.deepEqual(lib.network(packet,'departure').at(-1),['All right turns',1658,1258,150,49,0,70,31]);
  assert.deepEqual(lib.network(packet,'entry')[0],['SR-436 through',23452,19652,18472,17058,0,72,1342]);
});

test('stale source, phase, status bounds, support and joint margins are rejected',{skip},()=>{
  const ref=read(service),source=fs.readFileSync(archive);
  source[source.length-4]^=1;
  assert.throws(()=>extract(source,ref));
  for(const change of [
    d=>d.start++, d=>d.sites.reverse(), d=>d.sites[0].movements.WE.phase++,
    d=>d.sites[1].movements.NW.events.departure.byBin.pop(),
    d=>d.sites[1].movements.NW.events.departure.outcome.R++,
    d=>d.sites[1].movements.NW.events.departure.joint['5'].GG=-1,
    d=>d.sites[4].movements.EW.events.entry.joint['6'].GG++,
    d=>d.sites[2].movements.WE.events.departure.absent.clockDisagreement=20,
    d=>d.sites[3].movements.SW.classified++,d=>d.sites[5].movements.NE.exclusions.skip=1
  ]){
    const d=read(target);change(d);assert.throws(()=>lib.verify(d,ref));
  }
});

function csv(packet,pairs){
  const [head,...rows]=lib.csv(packet,pairs).trimEnd().split('\r\n').map(x=>x.split(','));
  assert.equal(head.length,new Set(head).size);
  return rows.map(r=>{
    assert.equal(r.length,head.length);
    return Object.fromEntries(head.map((k,j)=>[k,r[j]]));
  });
}

test('each movement event accounts for every classification and every phase comparison',{skip},()=>{
  const d=read(target);
  const primary=csv(d,false),paired=csv(d,true);
  assert.equal(primary.length,168);assert.equal(paired.length,1050);
  const id=r=>[r.site,r.approach,r.turn,r.event].join('/');
  const sum=(r,prefix)=>Object.entries(r).reduce((v,[k,n])=>v+(k.startsWith(prefix)?Number(n):0),0);
  assert.equal(new Set(primary.map(id)).size,168);
  for(const r of primary){
    assert.equal(+r.classified,+r.kept+sum(r,'excluded_'));
    assert.equal(+r.kept,+r.events+sum(r,'absent_'));
    assert.equal(+r.events,+r.green + +r.yellow + +r.red + +r.unresolved);
    assert.equal(+r.unresolved,sum(r,'unresolved_'));
    const matches=paired.filter(x=>id(r)===id(x));
    assert.equal(matches.length,+r.classified?7:0);
    for(const p of matches){
      assert.notEqual(p.assigned_phase,p.other_phase);
      assert.equal(+p.both_stable + +p.unresolved,+r.events);
      assert.equal(+p.GG,+p.both_green);
      assert.equal(+p.both_stable,+p.same_color + +p.different_color);
    }
  }
  const subset=primary.filter(x=>x.event==='departure'&&x.turn==='Right');
  assert.equal(group(subset,'red'),70);
  assert.ok(subset.filter(x=>x.approach==='Westbound').every(x=>x.events==='0'));
});
