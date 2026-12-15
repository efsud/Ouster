/* Positions are screen pixels. A label can move, its measured origin cannot. */
'use strict';
const CtmLabels=(()=>{
  const compactLimit=790;
  const padding=width=>width<compactLimit?[26,112]:[88,96];
  function layout(size,points,selected){
    const {x:width,y:height}=size;
    const compact=width<compactLimit||Math.abs(points.at(-1).x-points[0].x)<600;
    const top=Math.min(...points.map(p=>p.y)),bottom=Math.max(...points.map(p=>p.y));
    function place(i,trial,extra){
      const {x,y}=points[i];
      if(compact&&i!==selected)return {small:true,x,y,w:24,h:24};
      const w=trial?148:140,h=trial?(extra?88:74):(extra?70:54);
      const above=h/2+6,below=height-h/2-6;
      let offset=trial&&width>=compactLimit?71:57;
      if(!compact){
        // At the bend, adjacent sites can be close horizontally but
        // differ in height. Give both cards room around their midpoint.
        const neighbours=points.filter(p=>Math.abs(p.x-x)<156);
        const rise=Math.max(...neighbours.map(p=>Math.abs(p.y-y)));
        offset=Math.max(offset,Math.ceil((h+rise)/2)+5);
      }
      let cy=y+(i%2?offset:-offset),cx=x;
      // Do not pin labels for offscreen sites to the edge during a zoom.
      if(x>=0&&x<=width&&y>=0&&y<=height){
        if(compact){
          // Keep the active card clear of all numbered pins, zoom controls
          // and the attribution. On short maps the upper margin has priority.
          const low=bottom+18+h/2,high=top-18-h/2;
          const useBottom=(i%2||high<above)&&low<=below-16;
          if(useBottom)cy=Math.max(low,Math.min(y+offset,below-16));
          else cy=Math.min(high,y-offset);
        }
        cy=Math.min(below,Math.max(above,cy));
        const left=cy-h/2<80?50:5;
        cx=Math.min(width-w/2-5,Math.max(w/2+left,cx));
      }
      return {small:false,x:cx,y:cy,w,h};
    }
    return place;
  }
  return {layout,padding};
})();
if(typeof module!=='undefined')module.exports=CtmLabels;
