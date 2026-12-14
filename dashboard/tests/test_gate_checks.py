"""Local-only archived checks skip on a clean checkout. Fixtures require no data."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'scripts'))
from sr436_gate_checks import BASE, TARGET, build, counts, index, reach_bins


class GateChecks(unittest.TestCase):
    def test_reject_duplicates_and_missing_groups(self):
        with TemporaryDirectory() as folder:
            p = Path(folder)/'groups.csv'
            p.write_text('site,bins\nA,3\nA,4\n')
            for size in [1, 2]:
                with self.assertRaises(ValueError):
                    index(p, ['site'], size)

    def test_raw_coverage_partitions_use_the_downstream_bin(self):
        rows = [dict(stop=13, n=7)] * 12
        raw = dict(missing=6, no_above70=2, raw_entry_pair=3, raw_continuous=2,
                   above_no_pair=1, sample_entry_key=2)
        bins = reach_bins(dict(rows=[raw] * 12), rows, 'west')
        self.assertEqual(sum(r['no_upstream'] for r in bins), 24)
        for bad in (dict(missing=7), dict(raw_continuous=4), dict(no_above70=3),
                    dict(raw_continuous=-1), dict(sample_entry_key=8)):
            with self.assertRaises(ValueError):
                reach_bins(dict(rows=[raw | bad] * 12), rows, 'west')
        with self.assertRaises(ValueError):
            reach_bins(dict(rows=[raw] * 11), rows, 'west')

    def test_individual_frame_projected_with_fixed_bearing_and_mirror(self):
        from sr436_wb_reach import observations, reason
        import math
        payload = json.dumps(dict(frame=dict(timestamp='2026-11-24T18:00:00',
                                             objects=[dict(id=7, centerX=4, centerY=3, classType=1)])))
        stamp, stream = observations('local', payload, dict(preview_mirror_y=True), math.pi/2)
        ((key, label, x, y),) = stream
        self.assertEqual((key,label), (('local','7'),'1'))
        self.assertAlmostEqual(x, 3)
        self.assertAlmostEqual(y, 4)
        self.assertEqual(reason([],0,[]), 'no_prior_sample')
        self.assertEqual(reason([(stamp,1,'1',x,y,1),(stamp,2,'2',x,y,2)],1,[]), 'class_change')

    def test_export_whitelists_nonnegative_counts_only(self):
        self.assertEqual(counts({'a':'3','other':'omitted'}, 'a'), {'a':3})
        for value in ('-3','NaN','?'):
            with self.assertRaises(ValueError):
                counts({'a':value},'a')

    @unittest.skipUnless((BASE/'peak-continuity.csv').exists() and TARGET.exists(), 'private gate audit')
    def test_rebuild_published_aggregate(self):
        published = json.loads(TARGET.read_bytes())
        self.assertEqual(build(), published)
        self.assertEqual(len(published['approaches']), 14)
        self.assertEqual(published['approaches']['6-westbound']['hours']['nov']['near'], None)
        self.assertEqual(published['approaches']['3-westbound']['gates']['10']['six_passes'], 920)
        self.assertEqual(published['approaches']['1-westbound']['missing']['shorter'], [1055,1776])
        if (BASE/'nov-wb-reach-6.json').exists():
            boston = published['approaches']['6-westbound']['missing']
            self.assertEqual([boston[k] for k in ('incomplete', 'no_upstream', 'pair', 'continuous',
                                                  'beyond', 'shared')], [821, 509, 307, 219, 5, 171])
        for key in ('payload', 'source_key', 'session', 'id', 'tracks', 'timestamp', 'points'):
            self.assertNotIn('"'+key+'":', json.dumps(published))


if __name__=='__main__':
    unittest.main()
