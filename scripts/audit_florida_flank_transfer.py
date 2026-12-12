"""Test the fixed November peak endpoint predictor on the November 24 plotted clock."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
from datetime import datetime
import hashlib
import json
import math
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from deepctm.florida_rolling import read_frame_window
from deepctm.frame_sampling import sample
from scripts.audit_florida_raw_flanks import assess, new_row
from scripts.recheck_palm_boston import append_vehicle_positions


def sha256(path):
    with path.open('rb') as fp:
        return hashlib.file_digest(fp, 'sha256').hexdigest()


def indexed_positions(site, rows, sampled_keys=None):
    """Index measured positions on plotted time, retaining breaks on either clock."""
    keys = {tuple(end['key']) for end in site['endpoints']}
    tracks = defaultdict(list)
    clocks = {}
    frame_number = Counter()
    previous = {}
    transform = site['transform']
    angle = math.radians(transform['rotation_deg'] - site['projection_bearing_deg'])
    c, s = math.cos(angle), math.sin(angle)
    for session, displayed, payload, received in rows:
        if session in previous:
            last_receipt, last_display = previous[session]
            if received <= last_receipt or displayed <= last_display:
                raise ValueError('Ambiguous within-session frame order on the two clocks')
            if received - last_receipt > 0.5:
                # The common scorer rejects jumps in this sequence as well as in plotted or SDK time.
                frame_number[session] += 1
        previous[session] = received, displayed
        frame_number[session] += 1
        clocks[session, received] = displayed
        event = json.loads(payload)
        frame = event.get('frame', {})
        try:
            stamp = datetime.fromisoformat(frame.get('timestamp') or event['timestamp'])
        except (KeyError, TypeError, ValueError):
            continue
        sdk = stamp.timestamp() if stamp.tzinfo else (stamp - datetime(1970, 1, 1)).total_seconds()
        append_vehicle_positions(tracks, keys, frame, session, frame_number[session], displayed,
                                 sdk, site['station_m'], c, s, transform['mirror_y'],
                                 () if sampled_keys is None else (received, (session, received) in sampled_keys))
    return tracks, clocks


def on_plotted_clock(endpoint, clocks):
    received = endpoint['clock']
    aligned = clocks[endpoint['key'][0], received]
    if abs(aligned - endpoint['displayClock']) > 1e-6:
        raise ValueError('Replayed anchor differs from the original unrounded plotted clock')
    return dict(endpoint, clock=aligned), abs(aligned - received)


def score_site(db, site, start, interval, totals, endpoint_observer=None):
    receipts, duplicates, audit, rows = read_frame_window(
        db, site['id'], start, site['cutoff'], 'receipt_debursted', site['moderateClock'], 0, 0)
    if len(receipts) != site['expectedReceipts'] or audit != site['clockAudit']:
        raise ValueError('Raw receipts or full clock audit differ from the sealed site')
    sampled = sample(rows, interval)
    if len(sampled) != site['plottedFrames']:
        raise ValueError('Sampling the aligned full-rate rows did not reproduce the plotted frame count')
    tracks, clocks = indexed_positions(site, rows, {(s, r) for s, _, _, r in sampled})
    max_shift = 0.
    for end in site['endpoints']:
        aligned, shift = on_plotted_clock(end, clocks)
        max_shift = max(max_shift, shift)
        group = end['half'] + 1, end['direction'], end['block'], end['side'], shift > 1e-6
        series = tracks.get(tuple(end['key']), [])
        assess(aligned, series, start, site['station_m'], totals[group])
        if endpoint_observer is not None:
            endpoint_observer(aligned, series, start, site['station_m'])
    return dict(rawFrames=len(receipts), duplicates=duplicates, plottedFrames=site['plottedFrames'],
                adjustedFrames=sum(a['corrected_frames'] for a in audit),
                largestAbsoluteEndpointShiftS=max_shift)


def run(root, temp, *, endpoint_observer=None, archive=None):
    directory = archive or root / 'data/frozen/florida/20261124T194525Z'
    manifest = json.loads((directory / 'manifest.json').read_bytes())
    checksums = manifest['checksums']
    db_path = directory / 'raw.sqlite3'
    if sha256(db_path) != checksums['raw.sqlite3']:
        raise ValueError('Sealed raw database checksum mismatch')
    local = temp / (directory.name + '-endpoints.json')
    command = ['node', '--max-old-space-size=4096', str(root/'scripts/export_florida_raw_flanks.cjs'),
               str(root), '3' if archive else '2', str(local)]
    if archive:
        command.append(str(directory))
    subprocess.run(command, check=True)
    ledger = json.loads(local.read_bytes())
    if ledger['ref'] != {'snapshot': checksums['snapshot.json'], 'reconstruction': checksums['reconstruction.json']}:
        raise ValueError('Pairing sources differ from the sealed recording')
    totals = defaultdict(new_row)
    sites = {}
    with closing(sqlite3.connect(db_path.as_uri() + '?mode=ro&immutable=1', uri=True)) as db:
        for site in ledger['devices']:
            sites[site['id']] = score_site(db, site, ledger['start'], ledger['processingInterval'], totals, endpoint_observer)
    nframes = sum(s['rawFrames'] for s in sites.values())
    if nframes + manifest['raw_tail_frames_after_published_plot'] != manifest['raw_counts']['frames']:
        raise ValueError('Published-cutoff and tail frame totals do not explain the raw archive')
    rows = [dict(halfHour=h, direction=d, block=b, side=s, adjustedAnchor=a, **row)
            for (h, d, b, s, a), row in sorted(totals.items())]
    if len({(r['block'], r['direction']) for r in rows}) != 12:
        raise ValueError('Expected all six adjacent blocks in each travel direction')
    if any(r['rawAnchor'] != r['longEnough'] for r in rows):
        raise ValueError('An eligible plotted anchor lacks its recorded object and projected station')
    peak_report = root / 'docs/validation/florida-raw-flanks.json'
    peak_runs = json.loads(peak_report.read_bytes())['runs']
    if not peak_runs[0]['end'] <= peak_runs[1]['start'] < peak_runs[1]['end'] <= ledger['start']:
        raise ValueError('Expected chronological peak reference and separate later recording')
    return dict(method='one_second_local_speed_transfer_v1', clock='receipt_debursted',
                start=ledger['start'], end=ledger['end'], sourceHashes=ledger['ref'],
                rawDatabaseSha256=checksums['raw.sqlite3'], previousPeakReportSha256=sha256(peak_report),
                excludedRawTailFrames=manifest['raw_tail_frames_after_published_plot'], sites=sites, rows=rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        result = run(Path(__file__).resolve().parents[1], Path(folder))
    with args.output.open('x') as fp:
        json.dump(result, fp, indent=2, allow_nan=False)
        fp.write('\n')


if __name__ == '__main__':
    main()
