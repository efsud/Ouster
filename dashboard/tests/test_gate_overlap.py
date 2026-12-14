"""Overlap margins checked against an exhaustive independent enumeration."""
from collections import Counter,defaultdict
import csv
from itertools import combinations_with_replacement,product
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(ROOT/'scripts'))
from sr436_gate_overlap import BASE,FIELDS,RANGES,combine,limits,margins,overlap,flattened
from sr436_gate_checks import TARGET


class Overlap(unittest.TestCase):
    def test_all_feasible_small_groups(self):
        # A key can have no upstream point, an upstream point, or an upstream
        # point plus a continuous raw crossing. Only the last two may be
        # credited. Timing flags require an earlier sample.
        states=[(k,e,t) for k,e,t in product('AUC',(0,1),'QTGR') if k!='A' or not e]
        feasible=defaultdict(list)
        for count in range(5):
            for data in combinations_with_replacement(states,count):
                x=[(1,k=='A',k=='C',e,t=='Q',k=='A' and t=='Q',t=='T',t=='G') for k,e,t in data]
                totals=tuple(map(sum,zip(*x))) if x else (0,)*len(FIELDS)
                cases=[(k=='C' and not e,k=='C' and t=='T',k=='C' and not e and t=='T',
                        k=='A' and t=='T') for k,e,t in data]
                result=tuple(map(sum,zip(*cases))) if cases else (0,)*len(RANGES)
                feasible[totals].append(result)
        for totals,results in feasible.items():
            row=limits(dict(zip(FIELDS,totals)))
            for name,values in zip(RANGES,zip(*results)):
                self.assertEqual(row[name],[min(values),max(values)])

    def test_reject_non_disjoint_or_inconsistent_counts(self):
        z=dict(missing=5,no_above70=2,no_above70_no_entry=2,raw_entry_pair=3,
               raw_continuous=2,raw_pair=1,sample_entry_key=1,no_prior=3,
               no_above70_no_prior=2,reason_no_prior_sample=3,reason_clock_or_receipt=2)
        self.assertEqual(limits(margins(z))['unlisted'],[1,2])
        for bad in (dict(no_above70_no_entry=1),dict(no_above70_no_prior=3),
                    dict(sample_entry_key=4),dict(raw_continuous=-1),dict(raw_pair=2),
                    dict(reason_clock_or_receipt=3),dict(reason_no_prior_sample=2),
                    dict(reason_clock_or_receipt=True)):
            with self.assertRaises(ValueError):
                limits(margins(z|bad))

    def test_bin_and_movement_partitions_must_reconcile(self):
        row=dict(missing=1,no_above70=1,no_above70_no_entry=1,no_prior=1,
                 no_above70_no_prior=1,reason_no_prior_sample=1)
        all_rows={k:12*v for k,v in row.items()}
        sample=dict(total=all_rows,rows=[row]*12,by_movement={'through':all_rows})
        result=overlap(sample,[False]*12)
        self.assertEqual(result['hour']['unlisted'],[0,0])
        self.assertNotIn('flagged',result['groups'])
        for bad in [dict(by_movement={'through':row}),dict(rows=[row]*11)]:
            with self.assertRaises(ValueError):
                overlap(sample|bad,[False]*12)

    @unittest.skipUnless((BASE/'nov-wb-overlap.csv').exists() and TARGET.exists(),'local WB aggregates')
    def test_exact_export_margins_and_known_ranges(self):
        checks=json.loads(TARGET.read_bytes())['approaches']
        self.assertNotIn('overlap',checks['1-westbound'])
        self.assertTrue(all('overlap' not in checks[f'{i}-eastbound'] for i in range(7)))
        rows=[]
        for i in (0,2,3,4,5,6):
            source=json.loads((BASE/f'nov-wb-reach-{i}.json').read_bytes())
            evidence=checks[f'{i}-westbound']['overlap']
            rows.extend(flattened(source['site'],evidence))
            for groups in (evidence['bins'],list(evidence['movement'].values()),list(evidence['groups'].values())):
                totals=combine(groups)
                for k in FIELDS:
                    self.assertEqual(totals[k],evidence['hour'][k])
                for k in RANGES:
                    self.assertLessEqual(totals[k][0],evidence['hour'][k][0])
                    self.assertGreaterEqual(totals[k][1],evidence['hour'][k][1])
        self.assertEqual(Counter(v['dimension'] for v in rows),
                         {'hour':6,'movement':15,'bin':72,'clock':12})
        with (BASE/'nov-wb-overlap.csv').open(newline='') as f:
            self.assertEqual(list(csv.DictReader(f)),[{k:str(v) for k,v in row.items()} for row in rows])
        boston=checks['6-westbound']['overlap']
        self.assertEqual(boston['hour']['unlisted'],[77,126])
        self.assertEqual(boston['hour']['timedContinuous'],[130,169])
        self.assertEqual(boston['hour']['timedUnlisted'],[10,105])
        self.assertEqual(boston['movement']['through']['unlisted'],[71,126])
        self.assertEqual(boston['bins'][7]['unlisted'],[6,6])
        self.assertEqual(boston['groups']['clear']['absentNoPrior'],146)
        self.assertEqual(boston['groups']['clear']['unlisted'],[34,38])


    @unittest.skipUnless((BASE/'nov-wb-overlap.csv').exists(),'local WB aggregates')
    def test_site_ranges_contain_extrema_from_joint_integer_tables(self):
        """Independently check feasible overlaps using all saved margins together."""
        try:
            import numpy as np
            from scipy.optimize import milp, LinearConstraint
            from scipy.sparse import csr_matrix
        except ImportError:
            self.skipTest('optional independent integer solver unavailable')
        with (BASE/'nov-wb-overlap.csv').open(newline='') as f:
            exported={r['site']:r for r in csv.DictReader(f) if r['dimension']=='hour'}
        for index in (0,2,3,4,5,6):
            study=json.loads((BASE/f'nov-wb-reach-{index}.json').read_bytes())
            reasons=[key for key in study['total'] if key.startswith('reason_')]
            reach=['no_above70','above_no_pair','raw_pair','raw_continuous']
            states=[(b,m,r,t,e) for b,m,r,t,e in product(
                range(12),study['by_movement'],reach,reasons,(0,1)) if not (e and r=='no_above70')]
            matrix=[]
            target=[]
            for axis,groups in enumerate([dict(enumerate(study['rows'])),study['by_movement']]):
                for group,row in groups.items():
                    for name in ['missing',*reach,'sample_entry_key','no_above70_no_prior',*reasons]:
                        def coefficient(state):
                            if state[axis]!=group:
                                return 0
                            _,_,r,t,e=state
                            if name=='missing':
                                return 1
                            if name=='sample_entry_key':
                                return e
                            if name=='no_above70_no_prior':
                                return int(r=='no_above70' and t=='reason_no_prior_sample')
                            return int(r==name or t==name)
                        matrix.append([coefficient(state) for state in states])
                        target.append(row.get(name,0))
            constraints=LinearConstraint(csr_matrix(matrix),target,target)
            published=exported[study['site']]
            for name in RANGES:
                def included(state):
                    _,_,r,t,e=state
                    if name=='unlisted':
                        return r=='raw_continuous' and e==0
                    if t!='reason_clock_or_receipt':
                        return False
                    if name=='timedContinuous':
                        return r=='raw_continuous'
                    if name=='timedUnlisted':
                        return r=='raw_continuous' and e==0
                    return r=='no_above70'
                objective=np.array(list(map(included,states)),dtype=int)
                for sign,suffix in [(1,'_min'),(-1,'_max')]:
                    result=milp(c=sign*objective,integrality=1,constraints=constraints)
                    self.assertTrue(result.success)
                    self.assertLessEqual(sign*int(published[name+suffix]),round(result.fun))
                    if index==6:
                        self.assertEqual(sign*int(published[name+suffix]),round(result.fun))


if __name__=='__main__':
    unittest.main()
