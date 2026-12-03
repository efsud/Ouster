"""Publish a derived, read-only peak on the existing local frozen-view route."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory


def publish(peak, folder):
    snapshot = json.loads((peak/'snapshot.json').read_bytes())
    base = json.loads((peak/'layers.json').read_bytes())
    audit = json.loads((peak/'access-review.json').read_bytes())
    for name, key in [('snapshot', 'snapshot'), ('layers', 'layers')]:
        if hashlib.sha256((peak/(name+'.json')).read_bytes()).hexdigest() != audit['hashes'][key]:
            raise ValueError('Matching report input checksum mismatch')
    start, end = snapshot['start'], snapshot['end']
    if base['snapshot_generated_at'] != end or (start,end)!=(audit['start'],audit['end']):
        raise ValueError('Snapshot/review window mismatch')
    ident = datetime.fromtimestamp(end, timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    dest = folder / ident
    if dest.exists():
        raise FileExistsError(dest)
    # Keep original archives and local full snapshots separate. Omit per-sample
    # object dimensions and historical model output unused by this figure.
    snapshot.pop('spatial_estimates',None)
    for site in snapshot['sites']:
        for k in ('local_estimates', 'local_gap_candidates'):
            site.pop(k,None)
        for track in site['tracks']:
            track.pop('dimensions',None)
    base.update(start=start,end=end,generated_at=end,method='same sensor/session/object continuity',
                association_method='access-aware adjacent assignment')
    folder.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory(dir=folder) as tmp:
        ready=Path(tmp)/ident
        ready.mkdir(mode=0o700)
        hashes={}
        for name, data in [('snapshot.json',snapshot),('reconstruction.json',base)]:
            payload=json.dumps(data,separators=(',',':'),allow_nan=False).encode()
            hashes[name]=hashlib.sha256(payload).hexdigest()
            (ready/name).write_bytes(payload)
        manifest=dict(state='frozen',created_at=datetime.now(timezone.utc).isoformat(),
                      start=start,end=end,checksums=hashes,
                      derived_from=snapshot['archive_provenance'], source_checksums=audit['hashes'])
        (ready/'manifest.json').write_text(json.dumps(manifest,indent=2))
        ready.rename(dest)
    print(dest)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('peak',type=Path)
    p.add_argument('folder',type=Path)
    a=p.parse_args()
    publish(a.peak,a.folder)
