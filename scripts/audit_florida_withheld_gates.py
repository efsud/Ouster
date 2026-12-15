"""Check fixed Florida gap curves against gate passages strictly beyond fitted observations."""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.audit_florida_flank_transfer import sha256
from scripts.audit_florida_observed_edges import run as observed_edges
from scripts.audit_florida_raw_flanks import displayed_position
from scripts.recheck_palm_boston import anchored

GATES = {'entry': -70, 'stop': -10}


def directed_crossings(values, gate):
    """Return chronological forward brackets and the number of reverse crossings."""
    forward = []
    reverse = 0
    for i, (a, b) in enumerate(zip(values, values[1:])):
        if a < gate <= b:
            forward.append(i)
        elif b < gate <= a:
            reverse += 1
    return forward, reverse


def observed_gate(points, start, station, sign, gate, access):
    values = [sign * (p[3] - station) for p in points]
    forward, reverse = directed_crossings(values, gate)
    if reverse or len(forward) > 1:
        return 'nonuniqueOrReverse', None
    if not forward:
        return 'unseen', None
    a, b = points[forward[0]:forward[0]+2]
    if any(abs(p[3]-station) > 120 or abs(p[4]) > 60 for p in (a,b)):
        return 'outsideSearchArea', None
    if min(abs(a[4]), abs(b[4])) <= 18 or a[4] * b[4] <= 0:
        return 'touchesPlotStrip', None
    low, high = sorted((a[3], b[3]))
    if any(lo <= high and hi >= low for lo,hi in access):
        return 'mappedAccess', None
    return 'heldOut', (a[0]-start, b[0]-start)


def model_knots(curve, bounds, fit):
    lo, hi = sorted(bounds)
    knots = [(lo, displayed_position(curve, lo))]
    knots.extend((t,x) for t,x in curve if lo < t < hi)
    knots.append((hi, displayed_position(curve, hi)))
    if fit:
        anchor, middle, offset = fit
        return [(t, x + offset * (middle-t)/(middle-anchor)) for t,x in knots]
    return knots


def predicted_gate(knots, station, sign, gate):
    values = [sign * (x-station) for t,x in knots]
    forward, reverse = directed_crossings(values, gate)
    if reverse or len(forward) != 1:
        return None
    i = forward[0]
    a,b = values[i:i+2]
    t,u = knots[i][0],knots[i+1][0]
    return t + (u-t)*(gate-a)/(b-a)


def score(row, label, bracket, baseline, candidate):
    bucket = row.setdefault(label, Counter())
    bucket['references'] += 1
    errors = []
    lo, hi = bracket
    for method, pred in [('baseline', baseline), ('candidate', candidate)]:
        if pred is None:
            bucket[method+'Missing'] += 1
            errors.append(None)
            continue
        error = max(0., lo-pred, pred-hi)
        bucket[method+'Scored'] += 1
        bucket[method+'Inside'] += int(error == 0)
        bucket[method+'ErrorSumS'] += error
        errors.append(error)
    if None not in errors:
        bucket['pairedBaselineErrorSumS'] += errors[0]
        bucket['pairedCandidateErrorSumS'] += errors[1]
        diff = errors[1]-errors[0]
        bucket['worse' if diff > 1e-8 else 'better' if diff < -1e-8 else 'same'] += 1


def travel_bracket(entry, stop):
    if entry and stop and stop[0] >= entry[1]:
        return stop[0]-entry[1], stop[1]-entry[0]
    return None


class GateAudit:
    def __init__(self, on_traversal=None):
        self.on_traversal = on_traversal
        self.rows = defaultdict(dict)

    def observe(self, end, raw, start, station, fit):
        period = 1 + (end['half'] if 'half' in end else end['hour'])
        key = (start, period, end['direction'], end['block'], end['side'], bool(fit))
        row = self.rows[key]
        coverage = row.setdefault('coverage', Counter())
        coverage['eligibleEnds'] += 1
        clock = end['clock']
        departure = end['side'] == 'departure'
        curve = end['curve']
        middle = (curve[0][0]+curve[-1][0])/2
        # Start the common prediction window a full second from the unrounded plot anchor.
        beyond = clock-start + (1 if departure else -1)
        lo, hi = sorted((clock, start+middle))
        anchor = {'original_receipt_end' if departure else 'original_receipt_start': clock,
                  'points': [[0, end['flank'][0][1]]]}
        run = anchored(anchor, raw, departure, lo, hi)
        points = [p for p in run if abs(p[0]-clock) > 1 and lo < p[0] < hi]
        if len(points) < 2:
            return
        coverage['continuousPair'] += 1
        sign = 1 if end['direction'] == 'eastbound' else -1
        references = {}
        for name, gate in GATES.items():
            status, reference = observed_gate(points, start, station, sign, gate, end['accessRanges'])
            row.setdefault(name+'Screen', Counter())[status] += 1
            if reference:
                references[name] = reference
        if not references:
            return
        base = model_knots(curve, (beyond,middle), None)
        adjusted = model_knots(curve, (beyond,middle), fit) if fit else base
        predictions = {}
        for name, reference in references.items():
            pair = [predicted_gate(knots, station, sign, GATES[name]) for knots in (base,adjusted)]
            predictions[name] = pair
            score(row, name, reference, *pair)
            if pair[0] is None:
                # A prediction outside the scored half is a coverage miss, even if the link crosses.
                full_time = predicted_gate(curve, station, sign, GATES[name])
                lo, hi = sorted((beyond,middle))
                if full_time is None:
                    reason = 'noUniquePassageOnWholeLink'
                elif full_time <= lo:
                    reason = 'beforeScoredWindow'
                elif full_time >= hi:
                    reason = 'afterScoredWindow'
                else:
                    reason = 'nonuniqueOnScoredWindow'
                row.setdefault(name+'BaselineMiss', Counter())[reason] += 1
        trip = travel_bracket(references.get('entry'), references.get('stop'))
        if trip:
            predicted = [s-e if s is not None and e is not None and s >= e else None
                         for e,s in zip(predictions['entry'], predictions['stop'])]
            score(row, 'traversal', trip, *predicted)
            if self.on_traversal:
                self.on_traversal(end, start, bool(fit), references, predicted)


def audit(root, temp):
    docs = root/'docs/validation'
    previous = docs/'florida-observed-edges.json'
    guard = docs/'florida-edge-ownership.json'
    ownership = json.loads(guard.read_bytes())
    if ownership['previousReportSha256'] != sha256(previous):
        raise ValueError('Ownership check is for a different candidate')
    audit = GateAudit()
    sources = observed_edges(root, temp, timing_observer=audit.observe)
    if sources != json.loads(previous.read_bytes()):
        raise ValueError('Source recordings or original candidate decisions changed')
    runs = []
    for source, verified in zip(sources['runs'], ownership['runs'], strict=True):
        start = source['start']
        if (start,source['end']) != (verified['start'],verified['end']):
            raise ValueError('Recording windows differ')
        rows = [dict(period=p, direction=d, block=b, side=s, adjusted=a, **row)
                for (r,p,d,b,s,a),row in sorted(audit.rows.items()) if r == start]
        for r in source['rows']:
            related = [x for x in rows if all(x[k] == r[k] for k in ('period','direction','block','side'))]
            for used in (False,True):
                n = sum(x['coverage']['eligibleEnds'] for x in related if x['adjusted'] == used)
                expected = r['decisions'].get('used',0)
                if n != (expected if used else r['eligible']-expected):
                    raise ValueError('Incomplete endpoint coverage')
        for group in verified['coverage']:
            count = sum(r['coverage']['eligibleEnds'] for r in rows if r['adjusted']
                        and (r['block'],r['direction']) == (group['block'],group['direction']))
            if count != group['clear'] or count != group['prefixes']:
                raise ValueError('Raw ownership must be clear for all candidate ends')
        runs.append(dict(start=start,end=source['end'],clock=source['clock'],rows=rows))
    return dict(method='same_sensor_post_prefix_gate_brackets_v1', sourceReportSha256=sha256(previous),
                ownershipReportSha256=sha256(guard), runs=runs)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as folder:
        report = audit(Path(__file__).resolve().parents[1], Path(folder))
    with args.output.open('x') as fp:
        json.dump(report, fp, indent=2, allow_nan=False)
        fp.write('\n')
