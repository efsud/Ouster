/* The two frozen replay exports used the delay strip for both visibility
 * columns. Keep their exact numbers, masks and precision; substitute only
 * the count-gate sample on entry rows. The archived reports stay read-only. */
'use strict';
const CtmGateCsv=(()=>{
  function check(ok){
    if(!ok)throw Error('Cannot verify the gate coverage for this export');
  }
  const quote=x=>'"'+String(x).replaceAll('"','""')+'"';
  // The archive writers quote every non-null field, including timestamps
  // with embedded commas. Retain the encoded fields to avoid reformatting.
  function split(line){
    const cells=Array.from(line.matchAll(/(?:^|,)("(?:[^"]|"")*"|(?=,|$))/g),m=>m[1]);
    check(cells.join(',')===line);
    return cells;
  }
  function build(report,geometry,local){
    const lines=report.csv.split('\r\n');
    check(lines.pop()===''&&report.version===1);
    const names=split(lines[0]);
    function col(name){
      const i=names.indexOf(quote(name));
      check(i>=0);
      return i;
    }
    const date=col(local?'recording':'date'),utc=col('start_utc'),site=col('site'),dir=col('direction');
    const metric=col('metric'),gate=col(local?'entry_m':'bin'),variant=col(local?'downstream_m':'comparison');
    const trips=col(local?'trips':'intact_trips'),stop=col(local?'downstream':'downstream_crossings');
    const variants=local?[10]:['phase to timed','phase to flat','flat to timed','original to timed'];
    const expected=new Map();
    for(const [day,period] of Object.entries(report.periods)){
      function add(r,entry){
        const id=[day,new Date(r.start*1000).toISOString(),geometry[r.i].name,r.direction,local?entry:r.bin];
        for(const mode of variants)for(const k of ['count','delay']){
          const key=[...id,mode,k].map(quote).join(',');
          check(!expected.has(key));
          expected.set(key,r.ref);
        }
      }
      for(const r of period.rows)add(r,70);
      if(local)for(const m of [50,30])for(const r of period.h.shorter[m].rows)add(r,m);
    }
    for(let i=1;i<lines.length;i++){
      const cells=split(lines[i]);
      const key=[date,utc,site,dir,gate,variant,metric].map(c=>cells[c]).join(',');
      const ref=expected.get(key);
      check(cells.length===names.length&&ref&&expected.delete(key));
      check(cells[trips]===quote(ref.n)&&cells[stop]===quote(ref.stop));
      if(cells[metric]===quote('delay'))continue;
      const sample=ref.countGate;
      check(sample&&Number.isInteger(sample.n)&&Number.isInteger(sample.stop)&&sample.n>=0&&sample.n<=sample.stop);
      cells[trips]=quote(sample.n);
      cells[stop]=quote(sample.stop);
      lines[i]=cells.join(',');
    }
    check(expected.size===0);
    return lines.join('\r\n')+'\r\n';
  }
  return {build};
})();
if(typeof module!=='undefined')module.exports=CtmGateCsv;
