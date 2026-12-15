'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const labels=require('../static/florida-ctm-labels.js');
const archive=path.join(__dirname,'../static/florida-simulation-westbound.local.json');

function fit(points,size){
  const [px,py]=labels.padding(size.x),xx=points.map(p=>p.x),yy=points.map(p=>p.y);
  const dx=Math.max(...xx)-Math.min(...xx),dy=Math.max(...yy)-Math.min(...yy);
  const maxScale=Math.min((size.x-2*px)/dx,(size.y-2*py)/dy);
  const scale=2**(Math.floor(10*Math.log2(maxScale))/10);
  return points.map(p=>Object.fromEntries(['x','y'].map(k=>{
    const a=k==='x'?xx:yy,mid=(Math.max(...a)+Math.min(...a))/2;
    return [k,Math.round((p[k]-mid)*scale+size[k]/2)];
  })));
}
function apart(a,b){
  return 2*Math.abs(a.x-b.x)>=a.w+b.w||2*Math.abs(a.y-b.y)>=a.h+b.h;
}
function exercise(anchors){
  for(const width of [236,250,310,430,572,650,740,789,790,805,940,1040,1200,1400]){
    for(const height of width<=600?[280]:[310,370,440]){
      const size={x:width,y:height},points=fit(anchors,size),original=structuredClone(points);
      const controls=[{x:27,y:42,w:34,h:64},{x:width-108,y:height-8,w:216,h:16}];
      for(let active=0;active<7;active++)for(const trial of [false,true])for(const extra of [false,true]){
        const place=labels.layout(size,points,active),pins=points.map((_,j)=>place(j,trial,extra));
        assert.ok(!pins[active].small);
        for(const [i,p] of pins.entries()){
          const note=JSON.stringify({size,active,trial,extra,i,p});
          assert.ok(p.x-p.w/2>=0&&p.x+p.w/2<=width&&p.y-p.h/2>=0&&p.y+p.h/2<=height,note);
          for(const b of [...pins.slice(i+1),...controls])assert.ok(apart(p,b),note+' vs '+JSON.stringify(b));
          if(p.small)assert.deepEqual([p.x,p.y],[points[i].x,points[i].y]);
          else if(trial&&extra)assert.ok(p.h>=86);
        }
      }
      assert.deepEqual(points,original);
    }
  }
}
test('fitted seven-site labels clear the controls, edges and each other',()=>{
  // A synthetic bend with the western end lower on screen.
  exercise([[0,16],[16,13],[31,7],[46,1],[62,0],[77,0],[100,0]].map(([x,y])=>({x,y})));
});
test('zooming away does not pull offscreen labels to the edge',()=>{
  const points=[-280,-100,-5,250,520,680,940].map(x=>({x,y:150}));
  const place=labels.layout({x:800,y:310},points,3);
  assert.equal(place(0,true,true).x,-280);
  assert.equal(place(6,true,false).x,940);
});
test('the saved SR-436 geometry fits phone, tablet, and desktop map sizes',{skip:!fs.existsSync(archive)},()=>{
  const {geometry}=JSON.parse(fs.readFileSync(archive));
  const points=geometry.map(({origin})=>{
    const phi=origin.lat*Math.PI/180;
    return {x:origin.lng*Math.PI/180,y:-Math.asinh(Math.tan(phi))};
  });
  exercise(points);
});
