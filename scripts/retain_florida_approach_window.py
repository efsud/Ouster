"""Retain the first two complete five-minute bins after the December 10 reference hour."""
from contextlib import closing
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
if __name__ == '__main__':
    sys.path.insert(0, str(ROOT))
from dashboard.server import sites
from deepctm.florida_rolling import build_hour_from_reader

ARCHIVE = ROOT/'data/reconstruction/approach-reference/20261210T205000Z'
PREVIOUS = ROOT/'data/reconstruction/flank-reference/20261210T203920Z/manifest.json'


def digest(file):
    with file.open('rb') as f:
        return hashlib.file_digest(f, 'sha256').hexdigest()


def verify(folder):
    manifest = json.loads((folder/'manifest.json').read_bytes())
    for name in ['raw.sqlite3','snapshot.json']:
        if digest(folder/name) != manifest['checksums'][name]:
            raise ValueError('Archive checksum differs for '+name)
    return manifest


def retain():
    if ARCHIVE.exists():
        return verify(ARCHIVE)
    old_end = json.loads(PREVIOUS.read_bytes())['end']
    start = (int(old_end)//300 + 1)*300
    end = start + 600
    if (start,end) != (1796935200,1796935800):
        raise ValueError('Unexpected dated source window')
    ARCHIVE.parent.mkdir(exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=ARCHIVE.parent) as temp:
        ready = Path(temp)/'window'
        ready.mkdir(mode=0o700)
        recorded = ROOT/'data/florida-rolling/buffer.sqlite3'
        entries = [s for s in sites() if s['region']=='Florida']
        if len(entries)!=7 or len({s['id'] for s in entries})!=7:
            raise ValueError('Expected seven distinct Florida sites')
        with closing(sqlite3.connect(ready/'raw.sqlite3',uri=True)) as db:
            db.execute('ATTACH DATABASE ? AS recorded',(recorded.as_uri()+'?mode=ro',))
            db.execute('BEGIN')
            db.execute('CREATE TABLE frames(site TEXT,session TEXT,event_key TEXT,received REAL,payload TEXT)')
            db.execute('INSERT INTO main.frames SELECT site,session,event_key,received,payload FROM recorded.frames '
                       'WHERE received>=? AND received<? ORDER BY site,received,event_key',(start,end))
            db.commit()
            db.execute('DETACH DATABASE recorded')
            db.execute('CREATE INDEX by_site_receipt ON frames(site,received)')
            original={}
            for site in entries:
                stamps=[r[0] for r in db.execute('SELECT received FROM frames WHERE site=? ORDER BY received',(site['id'],))]
                if not stamps or stamps[0]-start>1 or end-stamps[-1]>1:
                    raise ValueError('Incomplete source window for '+site['id'])
                gaps=[b-a for a,b in zip(stamps,stamps[1:])]
                original[site['id']]=dict(raw=len(stamps),first=stamps[0],last=stamps[-1],
                    gapsOver1s=sum(g>1 for g in gaps),maxGapS=max(gaps))
            if db.execute('SELECT count(*) FROM frames').fetchone()[0]!=sum(s['raw'] for s in original.values()):
                raise ValueError('Unexpected source sites')
            snap=build_hour_from_reader(db,entries,'Florida',end,window_seconds=600,observations_only=True)
        if snap['time_basis']!='receipt_debursted' or (snap['start'],snap['end'])!=(start,end):
            raise ValueError('Processing clock or window changed')
        for s in snap['sites']:
            r=original[s['id']]
            if s['raw_frames']!=r['raw'] or not s['tracks']:
                raise ValueError('Recording did not reproduce the expected frame count and tracks')
            r['processed']=s['frames']
        (ready/'snapshot.json').write_text(json.dumps(snap,separators=(',',':'),allow_nan=False))
        result=dict(start=start,end=end,previousEnd=old_end,previousManifestSha256=digest(PREVIOUS),
            sites=original,checksums={f:digest(ready/f) for f in ('raw.sqlite3','snapshot.json')})
        (ready/'manifest.json').write_text(json.dumps(result,indent=2)+'\n')
        ready.rename(ARCHIVE)
    return result


if __name__ == '__main__':
    result=retain()
    print('Verified seven sites and',sum(s['raw'] for s in result['sites'].values()),'raw frames')
