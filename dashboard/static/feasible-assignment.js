'use strict';
// Sparse minimum-cost, maximum-cardinality bipartite assignment.
// Each augmentation may reassign earlier departures along an alternating path.
(function(root) {
  function assign(edges) {
    const options=new Map(), byDeparture=new Map(), byArrival=new Map();
    for (const e of edges) {
      if (!options.has(e.a.index)) options.set(e.a.index,[]);
      options.get(e.a.index).push(e);
    }
    // Even replacing every edge costs less than losing one feasible assignment.
    const maxCost=edges.reduce((m,e)=>Math.max(m,e.priority),0);
    const unmatched=(options.size+1)*(maxCost+1);
    for (const first of options.keys()) {
      const dist=new Map([[first,0]]),via=new Map(),queue=[first],pending=new Set(queue);
      let finish=first,last=null,best=unmatched;
      for (let j=0;j<queue.length;j++) {
        const i=queue[j], base=dist.get(i);
        pending.delete(i);
        if (base+unmatched < best-1e-9) {finish=i;last=null;best=base+unmatched;}
        for (const edge of options.get(i)) {
          const cost=base+edge.priority, occupied=byArrival.get(edge.b.index);
          if (!occupied) {
            if (cost<best-1e-9) {best=cost;finish=i;last=edge;}
          } else {
            const next=occupied.a.index, delta=cost-occupied.priority;
            if (next===i || delta >= (dist.get(next)??Infinity)-1e-9) continue;
            dist.set(next,delta);via.set(next,edge);
            if (!pending.has(next)) {queue.push(next);pending.add(next);}
          }
        }
      }
      let i=finish, edge=last;
      while (true) {
        if (edge) {byDeparture.set(i,edge);byArrival.set(edge.b.index,edge);}
        else byDeparture.delete(i);
        if (i===first) break;
        edge=via.get(i);i=edge.a.index;
      }
    }
    return [...byDeparture.values()];
  }
  if (typeof module!=='undefined' && module.exports) module.exports=assign;
  else root.assignFeasibleEdges=assign;
})(globalThis);
