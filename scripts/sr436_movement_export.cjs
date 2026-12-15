/* Publish only anonymous movement and color totals. Never opens a frame journal. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const {verify}=require('../dashboard/static/florida-observed-movements.js');
const {target:service}=require('./sr436_service_coverage.cjs');
const root=path.resolve(__dirname,'..');
const archive=path.join(root,'data/mgctm/ctm-delay-20261215/nov-movement-timing.json');
const target=path.join(root,'dashboard/static/florida-simulation-observed-movements.local.json');
const read=p=>JSON.parse(fs.readFileSync(p));

function extract(buffer,ref){
  const {hash,result}=JSON.parse(buffer);
  const prefix=Buffer.from('{"hash":"'+hash+'","result":');
  assert.ok(buffer.subarray(0,prefix.length).equals(prefix));
  assert.equal(buffer.at(-1),125);
  assert.equal(sha(buffer.subarray(prefix.length,-1)),hash);
  assert.equal(hash,'82787c2d3c18b9fd2b2a52ec5e6946be9e1aa640ea73777746b46fb58b4eb6d6');
  for(const [p,h] of Object.entries(result.protocol))assert.equal(sha(fs.readFileSync(path.join(root,p))),h);
  const sites=result.sites.map(s=>{
    const movements={};
    for(const [k,{arm,turn,phase,leftFallback,classified,exclusions,kept,events}] of Object.entries(s.movements)){
      movements[k]={arm,turn,phase,leftFallback,classified,exclusions,kept,events};
    }
    return {name:s.name,movements};
  });
  return verify({version:result.version,start:result.start,sites},ref);
}
function create(){
  return extract(fs.readFileSync(archive),read(service));
}
if(require.main===module){
  const data=create(),encoded=JSON.stringify(data);
  console.log('Verified',data.sites.length,'sites and',data.sites.length*12,'movement slots');
  if(process.argv.includes('--publish')){
    if(fs.existsSync(target))assert.ok(fs.readFileSync(target,'utf8')===encoded,'Different report exists');
    else{
      const tmp=target+'.'+process.pid+'.part';
      fs.writeFileSync(tmp,encoded,{flag:'wx',mode:0o600});
      try{fs.linkSync(tmp,target);}finally{fs.unlinkSync(tmp);}
    }
  }
}
module.exports={create,extract,archive,target,service};
