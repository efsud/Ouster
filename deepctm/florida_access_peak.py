"""Rebuild a whole Florida capture for side-access review on its receipt-time axis."""
import argparse
import gzip
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from dashboard.server import sites
from .florida_rolling import ROOT, build, connect
from .same_id_continuity import extend


def _build(capture, output):
    manifest = json.loads((capture / 'manifest.json').read_text())
    start, end = manifest['start'], manifest['end']
    window = int(end-start)
    if window != end-start or window <= 0 or window % 60:
        raise ValueError('Capture must span a whole number of minutes')
    output.mkdir(parents=True, exist_ok=False)
    inventory = [s for s in sites() if s['region'] == 'Florida']
    florida_ids = {s['id'] for s in inventory}
    counts = {}
    last = {}
    with TemporaryDirectory(dir=output) as tmp:
        db = connect(Path(tmp) / 'sample.sqlite3')
        try:
            for source in sorted(capture.glob('*.jsonl.gz')):
                with gzip.open(source, 'rt') as lines:
                    for line in lines:
                        row = json.loads(line)
                        ts, site = row['received_at'], row['site']
                        if site not in florida_ids:
                            raise ValueError('Unexpected site in Florida recording')
                        if not start <= ts < end or 'frame' not in row['payload']:
                            continue
                        tally = counts.setdefault(site, {'received':0, 'sampled':0})
                        tally['received'] += 1
                        key = site, row['session']
                        if ts - last.get(key, float('-inf')) < .49:
                            continue
                        last[key] = ts
                        db.execute('INSERT INTO frames VALUES(?,?,?,?,?)',
                                   (*key, str(ts), ts, json.dumps(row['payload'], separators=(',',':'))))
                        tally['sampled'] += 1
                db.commit()
                print('Read', source.name.rsplit('-', 1)[0], flush=True)
            axes = json.loads((ROOT/'config/reconstruction/corridor-road-axes.json').read_text())
            snapshot = build(db, inventory, end, road_axes=axes, window_seconds=window,
                             retain_stationary_context=True, merge_vehicle_classes=True)
        finally:
            db.close()
    snapshot['archive_provenance'] = {'capture':capture.name, 'counts':counts,
        'sample_minimum_receipt_spacing_s':.49, 'window_seconds':window,
        'phase_state':'not replayed', 'coordinate_basis':'provisional Florida dashboard transform'}
    # Local gaps are re-paired with the existing same-sensor/session/object method.
    # All free adjacent candidates are assigned in the access-aware JS replay.
    local, audit = extend(snapshot, [])
    layers = dict(state='ready', snapshot_generated_at=snapshot['generated_at'],
                  within_intersection=local, between_intersections=[], same_id_continuity=audit)
    for name,data in [('layers',layers), ('snapshot',snapshot)]:
        with (output/(name+'.json')).open('w') as stream:
            json.dump(data,stream,separators=(',',':'),allow_nan=False)



def run(capture, output):
    output.parent.mkdir(parents=True, exist_ok=True)
    if output.exists():
        raise FileExistsError(output)
    with TemporaryDirectory(dir=output.parent) as temporary:
        stage = Path(temporary) / 'peak'
        _build(capture, stage)
        stage.rename(output)
    print('Ready', str(output), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('capture',type=Path)
    parser.add_argument('output',type=Path)
    args=parser.parse_args()
    run(args.capture,args.output)
