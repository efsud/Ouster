'use strict';
// The editor repeats a slice of reported phase states. A question mark stays
// unknown, even when the CTM supplies no service during that second.
const FloridaPhaseBudget=(()=>{
  const ids=Array.from({length:8},(_,i)=>i+1);
  function inspect(cycle){
    if(!cycle.length||cycle.some(t=>!/^[RGY?]{8}$/.test(t)))throw Error('Invalid phase trace');
    const phases=ids.map(id=>{
      const ticks=cycle.map(v=>v[id-1]);
      const count=c=>ticks.filter(x=>x===c).length;
      return {id,green:count('G'),yellow:count('Y'),red:count('R'),unknown:count('?')};
    });
    const n=f=>cycle.filter(f).length;
    return {phases,cycle:cycle.length,incomplete:n(s=>s.includes('?')),allRed:n(s=>s==='RRRRRRRR'),
      possibleRed:n(s=>s.includes('?')&&!/[GY]/.test(s)),
      throughConflict:n(s=>(s[1]==='G'||s[5]==='G')&&(s[3]==='G'||s[7]==='G'))};
  }

  function compare(before,after){
    if(before.length!==after.length)throw Error('Cycle changed');
    const base=inspect(before),edit=inspect(after);
    const phases=base.phases.map((v,j)=>({id:v.id,before:v,after:edit.phases[j],
      delta:edit.phases[j].green-v.green,missingChange:edit.phases[j].unknown-v.unknown}));
    return {base,edit,phases};
  }

  function preview(site,base,edit){
    const p=site.template;
    const expand=clock=>Array.from({length:p.cycle},(_,j)=>clock(p.anchor+j));
    const out=compare(expand(base),expand(edit));
    const roles={W:'Eastbound',E:'Westbound',N:'From north',S:'From south'};
    const arms=Object.entries(site.approaches).filter(([,a])=>
      a.turnCounts.some(n=>n>0)&&a.rate.every(v=>v!=null));
    for(const row of out.phases){
      const assignments=arms.flatMap(([arm,a])=>{
        const through=a.phases[0]===row.id,left=a.phases[1]===row.id;
        if(!left&&!through)return [];
        return [roles[arm]+(through?(left?' through and left':' through'):' left')];
      });
      row.role=assignments.join(', ')||'No modeled group';
    }
    return out;
  }

  function summary(b){
    const delta=r=>'P'+r.id+' '+(r.delta>0?'+':'')+r.delta+' s';
    const changed=b.phases.filter(r=>r.delta).map(delta);
    const gaps=b.phases.filter(r=>r.missingChange).map(r=>'P'+r.id);
    const first=changed.length?'Change in green per cycle · '+changed.join(', ')+'.':'Green totals per cycle are unchanged.';
    const visibility=gaps.length?'The edit also changes unknown duration on '+gaps.join(', ')+'.':
      'Each phase keeps the same total unknown duration.';
    return first+' '+visibility;
  }
  return {inspect,compare,preview,summary};
})();
if(typeof module!=='undefined')module.exports=FloridaPhaseBudget;
