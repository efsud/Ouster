"""Test local endpoint speed against full-rate measurements 2, 5 and 10 s into plotted gaps."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.audit_florida_flank_transfer import run as transfer_run, sha256
from scripts.audit_florida_raw_flanks import assess, evaluate, new_row

HORIZONS = (2, 5, 10)


class HorizonComparison:
    def __init__(self):
        self.rows = defaultdict(new_row)
        self.paired = defaultdict(lambda: dict(n=0, displayed2SumM=0., speed2SumM=0.,
                                              displayed5SumM=0., speed5SumM=0.))

    def observe(self, end, raw, start, station):
        period = (end['half'] if 'half' in end else end['hour']) + 1
        key = period, end['direction'], end['block'], end['side']
        outside = {}
        for horizon in HORIZONS:
            row = self.rows[(*key, horizon)]
            outcome = assess(end, raw, start, station, row, horizon)
            if outcome is None:
                continue
            strip, displacement, displayed_error, speed_error = outcome
            group = row[strip]
            group['absoluteDisplacementSumM'] = group.get('absoluteDisplacementSumM', 0.) + displacement
            group['withinTwoMetres'] = group.get('withinTwoMetres', 0) + (displacement <= 2.)
            if strip == 'outsideStrip':
                outside[horizon] = displayed_error, speed_error
        # Restrict this comparison to identical ends with observations at both horizons.
        if 2 in outside and 5 in outside:
            paired = self.paired[key]
            paired['n'] += 1
            paired['displayed2SumM'] += outside[2][0]
            paired['speed2SumM'] += outside[2][1]
            paired['displayed5SumM'] += outside[5][0]
            paired['speed5SumM'] += outside[5][1]

    def result(self, source, clock, period_minutes):
        rows = []
        for (period, direction, block, side, horizon), row in sorted(self.rows.items()):
            if row['longEnough'] != row['rawAnchor']:
                raise ValueError('Eligible end lacks a verified raw anchor')
            for strip in ('outsideStrip', 'insideStrip'):
                row[strip].setdefault('absoluteDisplacementSumM', 0.)
                row[strip].setdefault('withinTwoMetres', 0)
            rows.append(dict(period=period, direction=direction, block=block, side=side, horizonS=horizon, **row))
        if len({(r['direction'], r['block']) for r in rows}) != 12:
            raise ValueError('Expected all six blocks in both directions')
        paired = [dict(period=p, direction=d, block=b, side=s, **row)
                  for (p, d, b, s), row in sorted(self.paired.items())]
        return dict(start=source['start'], end=source['end'], clock=clock, periodMinutes=period_minutes,
                    rows=rows, pairedTwoAndFive=paired)


def run(root, temp):
    validation = root / 'docs/validation'
    peaks_file = validation / 'florida-raw-flanks.json'
    later_file = validation / 'florida-flank-transfer.json'
    expected_peaks = json.loads(peaks_file.read_bytes())['runs']
    expected_later = json.loads(later_file.read_bytes())
    runs = []
    for index, expected in enumerate(expected_peaks):
        comparison = HorizonComparison()
        source = evaluate(root, index, temp, endpoint_observer=comparison.observe)
        if source != expected:
            raise ValueError('Peak sources or one-second control differ from the pinned aggregate')
        runs.append(comparison.result(source, 'receipt', 60))
    comparison = HorizonComparison()
    source = transfer_run(root, temp, endpoint_observer=comparison.observe)
    if source != expected_later:
        raise ValueError('November 24 sources or one-second control differ from the pinned aggregate')
    runs.append(comparison.result(source, 'receipt_debursted', 30))
    if any(a['end'] > b['start'] for a,b in zip(runs, runs[1:])):
        raise ValueError('Evaluation windows overlap')
    return dict(method='continuous_raw_endpoint_horizons_v1', horizonsS=HORIZONS,
                primaryStrip='outsideStrip', peakSourceReportSha256=sha256(peaks_file),
                laterSourceReportSha256=sha256(later_file), runs=runs)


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
