"""Check mapped gap paths against unused, continuous observations from each endpoint sensor."""
import argparse
import bisect
from collections import defaultdict
import json
from pathlib import Path
import subprocess
import sys
import tempfile

if __name__ == "__main__":
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.recheck_palm_boston import anchored, read_tracks


def flank_velocity(points):
    """Two-second visible flank, at least one second, signed in station coordinates."""
    first = last = points[0]
    for point in points[1:]:
        elapsed = abs(point[0] - first[0])
        if not 0 < abs(point[0] - last[0]) <= 1.5 or elapsed > 2:
            break
        last = point
    dt = last[0] - first[0]
    return (last[1] - first[1]) / dt if abs(dt) >= 1 else None


def displayed_position(curve, t):
    i = bisect.bisect_left(curve, t, key=lambda p: p[0])
    if not 0 < i < len(curve):
        raise ValueError("Evaluation point must be inside the gap")
    (t0,x0),(t1,x1) = curve[i-1:i+1]
    return x0 + (x1-x0)*(t-t0)/(t1-t0)


def error_totals():
    return dict(n=0, candidateAvailable=0, originalSumM=0., candidateSumM=0., candidateWins=0)


def new_row():
    return dict(anchors=0, longEnough=0, rawAnchor=0, measured=0,
                insideStrip=error_totals(), outsideStrip=error_totals())


def assess(e, raw, start, station, row, horizon_s=1.):
    """Score the first continuous sample at the horizon and return its strip and paired errors."""
    row['anchors'] += 1
    curve = e['curve']
    reach_s = horizon_s + 0.5
    if curve[-1][0]-curve[0][0] <= 2 * reach_s:
        return
    row['longEnough'] += 1
    dep = e['side']=='departure'
    t, x = e['clock'], e['flank'][0][1]
    tr = {'original_receipt_end' if dep else 'original_receipt_start': t, 'points': [[0,x]]}
    # Captured receipts must match the visible anchor exactly. The helper also requires
    # consecutive same-session frames, ordered clocks and physically continuous positions.
    run = anchored(tr,raw,dep,t if dep else t-reach_s,t+reach_s if dep else t)
    if not run:
        return
    row['rawAnchor'] += 1
    target = next((r for r in (run if dep else reversed(run)) if abs(r[0]-t)>=horizon_s),None)
    if target is None:
        return
    row['measured'] += 1
    if abs(target[4]) > 60 or abs(target[3]-station) > 120:
        return
    strip = 'outsideStrip' if abs(target[4]) > 18 else 'insideStrip'
    group = row[strip]
    group['n'] += 1
    check = target[0]-start
    baseline = displayed_position(curve, check)
    velocity = flank_velocity(e['flank'])
    direction = 1 if e['direction']=='eastbound' else -1
    alternative = baseline
    if velocity is not None and 0 <= direction*velocity <= 35:
        group['candidateAvailable'] += 1
        alternative = x+velocity*(check-e['flank'][0][0])
    baseline_error, alternative_error = abs(baseline-target[3]),abs(alternative-target[3])
    group['originalSumM'] += baseline_error
    group['candidateSumM'] += alternative_error
    group['candidateWins'] += alternative_error < baseline_error
    return strip, abs(target[3] - x), baseline_error, alternative_error


def evaluate(root, peak, folder, *, endpoint_observer=None):
    local = folder / f'peak-{peak}.json'
    subprocess.run(['node','--max-old-space-size=4096',str(root/'scripts/export_florida_raw_flanks.cjs'),
                    str(root),str(peak),str(local)], check=True)
    data = json.loads(local.read_bytes())
    rows = defaultdict(new_row)
    counts,checks = {},{}
    for site in data['devices']:
        keys = {tuple(e['key']) for e in site['endpoints']}
        tracks,n,hashes = read_tracks(root/'data/sr436'/data['capture'],site,site['transform'],keys,data['start'],data['end'])
        if n != site['expectedReceipts']:
            raise ValueError('Raw receipt count differs from the peak manifest for '+site['id'])
        counts[site['id']] = n
        checks[site['id']] = sorted(hashes.values())
        for e in site['endpoints']:
            key=e['hour']+1,e['direction'],e['block'],e['side']
            series = tracks.get(tuple(e['key']), [])
            assess(e, series, data['start'], site['station_m'], rows[key])
            if endpoint_observer is not None:
                endpoint_observer(e, series, data['start'], site['station_m'])
        del tracks
    return dict(capture=data['capture'],start=data['start'],end=data['end'],hashes=data['ref'],
                raw_sha256=checks,raw_frames=counts,rows=[dict(hour=h,direction=d,block=b,side=s,**r)
                for (h,d,b,s),r in sorted(rows.items())])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as temp:
        runs=[evaluate(root,i,Path(temp)) for i in range(2)]
    assert runs[0]['end'] <= runs[1]['start']
    for run in runs:
        assert len({(r['hour'],r['block'],r['side']) for r in run['rows']})==48
    with args.output.open('x') as fp:
        json.dump(dict(method='outside_lateral_strip_one_second_raw_flank_v1',runs=runs),fp,indent=2,allow_nan=False)
        fp.write('\n')


if __name__=='__main__':
    main()
