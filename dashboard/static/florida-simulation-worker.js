'use strict';
importScripts('/florida-simulation-engine.js');
let dataset, reference, baseline;
self.onmessage = ({data}) => {
  try {
    if(data.input){dataset=data.input;reference=undefined;baseline=undefined;}
    const edits=data.edits;
    const run=(mode)=>FloridaSimulation.simulate(dataset,edits,mode,{cellDensity:true});
    reference??=run('replay');baseline??=run('baseline');
    const offset=Object.values(edits).some(v=>v.offset),split=Object.values(edits).some(v=>v.split);
    const result={replay:reference,baseline,offset:offset?run('offset'):baseline,split:split?run('split'):baseline};
    result.both=offset&&split?run('both'):offset?result.offset:result.split;
    self.postMessage({result});
  } catch(error){self.postMessage({error:error.message});}
};
