"""Retain one published hour and its exact original frame rows for local endpoint research."""
import argparse
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import shutil
import sqlite3
from tempfile import TemporaryDirectory


def retain(root):
    rolling = root / 'data/florida-rolling'
    parent = root / 'data/reconstruction/flank-reference'
    parent.mkdir(exist_ok=True, mode=0o700)
    with TemporaryDirectory(dir=parent) as temp:
        ready = Path(temp) / 'hour'
        ready.mkdir(mode=0o700)
        for source, name in [(rolling/'snapshot.json', 'snapshot.json'),
                             (root/'data/reconstruction/word-v1-collection/layers.json', 'reconstruction.json')]:
            shutil.copyfile(source, ready/name)
        snap = json.loads((ready/'snapshot.json').read_bytes())
        layers = json.loads((ready/'reconstruction.json').read_bytes())
        start, end = snap['start'], snap['end']
        if end-start != 3600 or layers['state'] != 'ready' or layers['snapshot_generated_at'] != snap['generated_at']:
            raise ValueError('Expected a ready layer for the published hour')
        if (start,end) != (layers['start'],layers['end']) or snap['time_basis'] != 'receipt_debursted':
            raise ValueError('Window or clock mismatch')
        ident = datetime.fromtimestamp(end,timezone.utc).strftime('%Y%m%dT%H%M%SZ')
        dest = parent / ident
        if dest.exists():
            raise FileExistsError(dest)
        sites = []
        db_path = ready/'raw.sqlite3'
        with closing(sqlite3.connect(db_path, uri=True)) as db:
            db.execute('ATTACH DATABASE ? AS recorded', ((rolling/'buffer.sqlite3').as_uri()+'?mode=ro',))
            db.execute('BEGIN')
            db.execute('CREATE TABLE main.frames(site TEXT, session TEXT, event_key TEXT, received REAL, payload TEXT)')
            for site in snap['sites']:
                written = db.execute(
                    'INSERT INTO main.frames SELECT site,session,event_key,received,payload FROM recorded.frames '
                    'WHERE site=? AND received>=? AND received<=? ORDER BY received',
                    (site['id'], start, site['last_receipt'])).rowcount
                if not written or written != site['raw_frames']:
                    raise ValueError('Original frame count differs for '+site['id'])
                sites.append(dict(site=site['id'], snapshot_raw_frames=written))
            db.commit()
            db.execute('DETACH DATABASE recorded')
            db.execute('CREATE INDEX by_site_receipt ON frames(site,received)')
            if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
                raise ValueError('Incomplete local database')
        checksums = {}
        for file in ready.iterdir():
            with file.open('rb') as fp:
                checksums[file.name] = hashlib.file_digest(fp,'sha256').hexdigest()
        manifest = dict(start=start, end=end, checksums=checksums, sites=sites,
                        raw_counts=dict(frames=sum(s['snapshot_raw_frames'] for s in sites)),
                        raw_tail_frames_after_published_plot=0,
                        source='Published snapshot and reconstruction. Original rows through each published site cutoff.')
        (ready/'manifest.json').write_text(json.dumps(manifest, indent=2)+'\n')
        ready.rename(dest)
    return dest


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    print(retain(parser.parse_args().root.resolve()))
