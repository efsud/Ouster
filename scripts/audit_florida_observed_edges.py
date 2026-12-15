"""Move the estimated edge to an eligible raw observation, then test a later withheld position."""
import argparse
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.audit_florida_flank_transfer import run as transfer_run, sha256
from scripts.audit_florida_raw_flanks import displayed_position, evaluate
from scripts.recheck_palm_boston import anchored

DECEMBER_HOUR = '20261210T203920Z'
DECEMBER_MANIFEST = 'f50fe1c13a60266799ea51c97e4ba2984570f1115a270cbed5fc2a4235af3afe'


def correction(end, prefix, start, station):
    """Use only the first second of raw positions, ordered from the visible end into the gap."""
    first, last = prefix[0], prefix[-1]
    elapsed = abs(last[0] - first[0])
    if not 0.75 <= elapsed <= 1:
        return 'shortPrefix', None
    if abs(last[4]) <= 18:
        return 'inOriginalStrip', None
    if any(abs(p[3]-station) > 120 or abs(p[4]) > 60 for p in prefix):
        return 'outsideSearchArea', None
    xs = [p[3] for p in prefix]
    low, high = min(xs), max(xs)
    if any(lo <= high and hi >= low for lo, hi in end['accessRanges']):
        return 'mappedAccess', None
    direction = 1 if end['direction'] == 'eastbound' else -1
    time_sign = 1 if end['side'] == 'departure' else -1
    forward = direction * time_sign * (last[3]-first[3])
    if forward < 1 or forward > 35*elapsed or abs(last[4]-first[4]) > forward*math.tan(math.radians(25)):
        return 'directionOrSpeed', None

    curve = end['curve']
    t = last[0] - start
    middle = (curve[0][0] + curve[-1][0]) / 2
    offset = last[3] - displayed_position(curve, t)
    # The correction vanishes at the time midpoint. Each half can be assessed independently.
    left, right = sorted((t, middle))
    knots = [(left, displayed_position(curve, left))]
    knots.extend((u,x) for u,x in curve if left < u < right)
    knots.append((right, displayed_position(curve, right)))
    slope_change = -offset / (middle-t)
    for (u, x), (v, y) in zip(knots, knots[1:]):
        speed = direction * ((y-x)/(v-u) + slope_change)
        if not -1e-9 <= speed <= 35 + 1e-9:
            return 'infeasibleTail', None
    return 'used', (t, middle, offset)


def metrics():
    return dict(n=0, used=0, wins=0, baselineSumM=0., candidateSumM=0.,
                usedBaselineSumM=0., usedCandidateSumM=0.)


def counts():
    return dict(ends=0, eligible=0, rawAnchor=0, continuousTarget=0, decisions=Counter(),
                outside=metrics(), inside=metrics(), observedSecondsAdded=0., observedNetMetresAdded=0.)


class Comparison:
    def __init__(self, accepted_observer=None, timing_observer=None):
        self.timing_observer = timing_observer
        self.accepted_observer = accepted_observer
        self.rows = defaultdict(counts)

    def observe(self, end, raw, start, station):
        period = 1 + (end['half'] if 'half' in end else end['hour'])
        row = self.rows[period, end['direction'], end['block'], end['side']]
        row['ends'] += 1
        curve = end['curve']
        if curve[-1][0]-curve[0][0] <= 7.01:
            return
        row['eligible'] += 1
        departure = end['side'] == 'departure'
        clock = end['clock']
        anchor = {'original_receipt_end' if departure else 'original_receipt_start': clock,
                  'points': [[0, end['flank'][0][1]]]}
        lo, hi = (clock, clock+3.5) if departure else (clock-3.5, clock)
        run = anchored(anchor, raw, departure, lo, hi)
        if not run:
            raise ValueError('Could not reproduce the measured endpoint')
        row['rawAnchor'] += 1
        if not departure:
            run.reverse()
        prefix = [p for p in run if abs(p[0]-clock) <= 1]
        reason, fit = correction(end, prefix, start, station)
        row['decisions'][reason] += 1
        if self.timing_observer is not None:
            self.timing_observer(end, raw, start, station, fit)
        if fit:
            if self.accepted_observer is not None:
                self.accepted_observer(end, prefix, start, fit)
            row['observedSecondsAdded'] += abs(prefix[-1][0]-clock)
            row['observedNetMetresAdded'] += abs(prefix[-1][3]-prefix[0][3])
        target = next((p for p in run if abs(p[0]-clock) >= 3), None)
        if target is None:
            return
        row['continuousTarget'] += 1
        if abs(target[4]) > 60 or abs(target[3]-station) > 120:
            return
        group = row['outside' if abs(target[4]) > 18 else 'inside']
        u = target[0] - start
        baseline = displayed_position(curve, u)
        estimate = baseline
        if fit:
            t, middle, offset = fit
            weight = (middle-u)/(middle-t)
            if not 0 <= weight <= 1:
                raise ValueError('Target crossed the untouched midpoint')
            estimate += offset * weight
        err0, err1 = abs(baseline-target[3]), abs(estimate-target[3])
        group['n'] += 1
        group['baselineSumM'] += err0
        group['candidateSumM'] += err1
        if fit:
            group['used'] += 1
            group['wins'] += err1 < err0
            group['usedBaselineSumM'] += err0
            group['usedCandidateSumM'] += err1

    def report(self, source, clock):
        rows = [dict(period=p, direction=d, block=b, side=s, **row)
                for (p,d,b,s),row in sorted(self.rows.items())]
        if len({(r['block'], r['direction']) for r in rows}) != 12:
            raise ValueError('Expected all twelve directed blocks')
        for r in rows:
            if sum(r['decisions'].values()) != r['eligible'] or r['rawAnchor'] != r['eligible']:
                raise ValueError('Unaccounted eligible end')
        return dict(start=source['start'], end=source['end'], clock=clock, rows=rows)


def run(root, folder, *, accepted_observer=None, timing_observer=None):
    docs = root / 'docs/validation'
    peak_reference = docs/'florida-raw-flanks.json'
    transfer_reference = docs/'florida-flank-transfer.json'
    archive = root/'data/reconstruction/flank-reference'/DECEMBER_HOUR
    if sha256(archive/'manifest.json') != DECEMBER_MANIFEST:
        raise ValueError('Unexpected December recording')
    runs = []
    for i, expected in enumerate(json.loads(peak_reference.read_bytes())['runs']):
        comparison = Comparison(accepted_observer, timing_observer)
        source = evaluate(root, i, folder, endpoint_observer=comparison.observe)
        if source != expected:
            raise ValueError('Peak recording did not reproduce the one-second reference')
        runs.append(comparison.report(source, 'receipt'))
    for later in (None, archive):
        comparison = Comparison(accepted_observer, timing_observer)
        source = transfer_run(root, folder, archive=later, endpoint_observer=comparison.observe)
        if later is None and source != json.loads(transfer_reference.read_bytes()):
            raise ValueError('November 24 raw reference changed')
        result = comparison.report(source, 'receipt_debursted')
        result['sourceHashes'] = source['sourceHashes']
        result['rawDatabaseSha256'] = source['rawDatabaseSha256']
        result['sites'] = source['sites']
        runs.append(result)
    if any(a['end'] > b['start'] for a,b in zip(runs, runs[1:])):
        raise ValueError('Recording windows overlap')
    return dict(method='one_second_observed_edge_three_second_holdout_v1',
                peakReferenceSha256=sha256(peak_reference), novemberTransferReferenceSha256=sha256(transfer_reference),
                decemberManifestSha256=DECEMBER_MANIFEST, runs=runs)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        result = run(Path(__file__).resolve().parents[1], Path(tmp))
    with args.output.open('x') as fp:
        json.dump(result, fp, indent=2, allow_nan=False)
        fp.write('\n')
