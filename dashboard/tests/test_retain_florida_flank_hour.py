from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest

from scripts.retain_florida_flank_hour import retain


class RetentionTest(unittest.TestCase):
    def recording(self, root, expected):
        rolling = root/'data/florida-rolling'
        layers = root/'data/reconstruction/word-v1-collection'
        rolling.mkdir(parents=True)
        layers.mkdir(parents=True)
        clock = dict(start=1000, end=4600, time_basis='receipt_debursted')
        (layers/'layers.json').write_text(json.dumps(dict(clock, state='ready', snapshot_generated_at=4600)))
        (rolling/'snapshot.json').write_text(json.dumps(dict(clock, generated_at=4600,
             sites=[dict(id='site', last_receipt=4599, raw_frames=expected)])))
        with closing(sqlite3.connect(rolling/'buffer.sqlite3')) as db:
            db.execute('CREATE TABLE frames(site, session, event_key, received, payload)')
            db.executemany('INSERT INTO frames VALUES (?,?,?,?,?)',
                           [('site','s',i,t,'{}') for i,t in enumerate([999,1000,4599,4600])])
            db.commit()

    def test_only_original_published_rows_are_retained_and_no_archive_is_overwritten(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            self.recording(root,2)
            dest = retain(root)
            with closing(sqlite3.connect((dest/'raw.sqlite3').as_uri()+'?mode=ro',uri=True)) as db:
                self.assertEqual(db.execute('SELECT received FROM frames ORDER BY received').fetchall(),
                                 [(1000,),(4599,)])
            with self.assertRaises(FileExistsError):
                retain(root)

    def test_partial_copy_never_becomes_a_reference_recording(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            self.recording(root,3)
            with self.assertRaises(ValueError):
                retain(root)
            self.assertEqual(list((root/'data/reconstruction/flank-reference').iterdir()), [])
