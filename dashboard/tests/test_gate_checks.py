"""Local-only archived checks skip on a clean checkout. Fixtures require no data."""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT/'scripts'))
from sr436_gate_checks import BASE, TARGET, build, counts, index


class GateChecks(unittest.TestCase):
    def test_reject_duplicates_and_missing_groups(self):
        with TemporaryDirectory() as folder:
            p = Path(folder)/'groups.csv'
            p.write_text('site,bins\nA,3\nA,4\n')
            for size in [1, 2]:
                with self.assertRaises(ValueError):
                    index(p, ['site'], size)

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
        for key in ('payload', 'source_key', 'session', 'id', 'tracks', 'timestamp', 'points'):
            self.assertNotIn('"'+key+'":', json.dumps(published))


if __name__=='__main__':
    unittest.main()
