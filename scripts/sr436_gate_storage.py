"""Bound absolute discrepancies between 70 m and 10 m crossings.

November 24 only. Inputs are previously audited local aggregates.
Amounts inside solve() are integer tenths of a vehicle. The two endpoints
of every eligible block are free. No estimated corrections enter the CTM.
"""
from contextlib import ExitStack
import csv
from datetime import datetime, timedelta
from decimal import Decimal
import fcntl
from itertools import groupby
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

BASE = Path(__file__).resolve().parents[1] / 'data/mgctm/gates-20261214'
TARGET = BASE / 'nov-gate-storage.csv'
METHODS = ('sampled', 'pairs', 'envelope')
MASKS = ('all', 'screened', 'strict')


def check(condition, message='Inconsistent November gate aggregates'):
    if not condition:
        raise ValueError(message)


def solve(intervals, capacity):
    """Return the minimum sum of absolute residuals and disjoint witnesses.

    Each [lo, hi] bounds downstream minus entry. A feasible stock path
    gives an upper bound. Disjoint intervals give a matching lower bound.
    """
    intervals = list(intervals)
    check(type(capacity) is int and capacity >= 0, 'Invalid capacity')
    # Carry the range of feasible stocks at the lowest cost so far. Spend
    # extra only when the whole reachable range misses the storage interval.
    low, high, paid = 0, capacity, 0
    clip = lambda n: min(capacity, max(0, n))
    for lo, hi in intervals:
        check(type(lo) is int and type(hi) is int and lo <= hi, 'Invalid discrepancy range')
        left, right = low-hi, high-lo
        paid += max(0, left-capacity, -right)
        low, high = clip(left), clip(right)

    # In any subwindow, the stock can change by at most capacity.
    # Find the strongest additive certificate over disjoint subwindows.
    best = [(0, ())]
    for end in range(1, len(intervals)+1):
        result = best[-1]
        lower = upper = 0
        for start in range(end-1, -1, -1):
            lo, hi = intervals[start]
            lower += lo
            upper += hi
            need = max(lower, -upper)-capacity
            prior, windows = best[start]
            if need > 0 and prior+need > result[0]:
                sign = '+' if lower > capacity else '-'
                result = (prior+need, windows+((start, end, sign, need),))
        best.append(result)
    check(paid == best[-1][0], 'Primal and disjoint lower bound disagree')
    return best[-1]


def read_table(path, size, hourly=False):
    with path.open(newline='') as f:
        rows = [r for r in csv.DictReader(f) if r.get('archive', 'nov') == 'nov']
    data = {(r['site'], r['direction'], 0 if hourly else int(r['bin'])): r for r in rows}
    check(len(data) == len(rows) == size, 'Incomplete or duplicate November rows')
    return data


def flag(value):
    check(value in ('True', 'False'))
    return value == 'True'


def inputs(base=BASE):
    by_bin = read_table(base/'gate-balance-bins.csv', 168)
    clocks = read_table(base/'clock-intervals.csv', 168)
    totals = read_table(base/'gate-balance.csv', 14, True)
    check(by_bin.keys() == clocks.keys())
    sites = {s for s, _, _ in totals}
    check(len(sites) == 7 and set(totals) == {
        (s, d, 0) for s in sites for d in ('eastbound', 'westbound')})
    start = datetime(2026, 11, 24, 13, 16, 39)
    for (site, direction, _), total in totals.items():
        strip = 'legacy' if direction == 'eastbound' else 'road'
        cap = Decimal(total['capacity'])*10
        check(cap == int(cap) and cap > 0 and total['strip'] == strip)
        rows = []
        for j in range(1, 13):
            k = site, direction, j
            r, c = by_bin[k], clocks[k]
            stamp = (start+timedelta(minutes=(j-1)*5)).strftime('%Y-%m-%d, %H:%M:%S')
            check(r['start_ny'] == c['local_start'] == stamp)
            check(r['strip'] == strip and Decimal(r['capacity'])*10 == cap)
            for a, b in [('dashboard_entries','corrected_entries'), ('downstream','corrected_stops'),
                         ('complete_exit','corrected_complete'), ('frame_s','corrected_frame_seconds'),
                         ('phase_s','known_phase_seconds')]:
                check(r[a] == c[b])
            e, x, n = (int(r[v]) for v in ('entries','downstream','complete_exit'))
            pe, px = int(c['pairs_70']), int(c['pairs_10'])
            check(min(e, x, pe, px, n) >= 0 and n <= x and x-e == int(r['X_minus_E']))
            visible = x > 0 and n*2 >= x
            check(int(r['visible']) == int(visible))
            receipt, sensor, corrected = map(flag, (c['delivery_gap'], c['sensor_break'],
                                                    c['delivery_correction_window']))
            check(0 <= int(r['frame_s']) <= 300)
            ok = visible and int(r['frame_s']) >= 240 and not receipt and not sensor
            rows.append(dict(bin=j, all=True, screened=ok, strict=ok and not corrected,
                             e=e, x=x, pe=pe, px=px, visible=visible))
        for f, name in [('e','entries'), ('x','downstream'), ('pe','frame_pair_road_E'),
                        ('px','frame_pair_road_X'), ('visible','visible_bins')]:
            check(sum(r[f] for r in rows) == int(total[name]))
        yield site, direction, int(cap), rows


def limits(r, method):
    e, x, pe, px = (r[k] for k in ('e','x','pe','px'))
    if method == 'sampled':
        return (10*(x-e),)*2
    if method == 'pairs':
        return (10*(px-pe),)*2
    check(method == 'envelope', 'Invalid method')
    return 10*(min(x, px)-max(e, pe)), 10*(max(x, px)-min(e, pe))


def blocks(rows, mask):
    check(mask in MASKS)
    return [list(group) for keep, group in groupby(rows, key=lambda r: r[mask]) if keep]


def measure(parts, method, capacity):
    """Independent initial/final stock for each contiguous run. Blank if unsupported."""
    if not parts:
        return dict(minimum=None, block_net_bound=None, extra=None, certificate='')
    cost = net = 0
    witnesses = []
    for part in parts:
        intervals = [limits(r, method) for r in part]
        amount, windows = solve(intervals, capacity)
        cost += amount
        net += max(0, sum(x for x, _ in intervals)-capacity, -sum(y for _, y in intervals)-capacity)
        for start, end, sign, need in windows:
            witnesses.append(f"{part[start]['bin']}-{part[end-1]['bin']} {sign}{need/10:.1f}")
    check(cost >= net)
    return dict(minimum=cost/10, block_net_bound=net/10, extra=(cost-net)/10,
                certificate=' | '.join(witnesses))


def results(base=BASE):
    for site, direction, capacity, rows in inputs(base):
        for mask in MASKS:
            parts = blocks(rows, mask)
            runs = ' | '.join(f"{g[0]['bin']}-{g[-1]['bin']}" for g in parts)
            amounts = {m: measure(parts, m, capacity) for m in METHODS}
            if parts:
                check(amounts['envelope']['minimum'] <= min(amounts[m]['minimum'] for m in METHODS[:2]))
            for method, values in amounts.items():
                yield dict(site=site, direction=direction, capacity=capacity/10,
                           mask=mask, method=method, bins=sum(map(len, parts)), runs=runs, **values)


def required_capacity(parts):
    """Least storage that allows zero discrepancy in the gate envelope."""
    if not parts:
        return None
    required = 0
    for part in parts:
        # Maximum positive sum of lower bounds or negative sum of upper
        # bounds over any contiguous subwindow. No stock crosses a gap.
        above = below = 0
        ranges = [limits(r, 'envelope') for r in part]
        for lo, hi in ranges:
            above, below = max(0, above+lo), max(0, below-hi)
            required = max(required, above, below)
    for part in parts:
        check(solve([limits(r, 'envelope') for r in part], required)[0] == 0)
    return required/10


def map_rows(base=BASE):
    """Check every stored limit before attaching the summary to the gate map."""
    if not (base / TARGET.name).exists():
        return {}
    with (base / TARGET.name).open(newline='') as f:
        archived = list(csv.DictReader(f))
    expected = [{k: '' if v is None else str(v) for k, v in row.items()} for row in results(base)]
    check(archived == expected, 'Storage table differs from its source aggregates')
    table = {(r['site'], r['direction'], r['mask'], r['method']): r for r in archived}
    output = {}
    for site, direction, capacity, rows in inputs(base):
        item = dict(capacity=capacity/10, bins=[[r[k] for k in ('e','x','pe','px')] for r in rows])
        for mask in MASKS:
            parts = blocks(rows, mask)
            values = {m: table[site, direction, mask, m]['minimum'] for m in METHODS}
            item[mask] = dict(kept=[r['bin'] for r in rows if r[mask]],
                              required=required_capacity(parts),
                              **{m: float(v) if v else None for m, v in values.items()})
        output[site, direction] = item
    return output


def save(base=BASE):
    target = base / TARGET.name
    with ExitStack() as stack:
        for name in ('balance.lock', 'gate-clock.lock', 'storage.lock'):
            lock = stack.enter_context((base/name).open('a'))
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        rows = list(results(base))
        with NamedTemporaryFile('w', dir=base, newline='', delete=False) as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        temp = Path(stream.name)
        try:
            if target.exists():
                check(temp.read_bytes() == target.read_bytes(), 'Existing report differs')
            else:
                os.link(temp, target)
        finally:
            temp.unlink()
    return len(rows)


if __name__ == '__main__':
    print('Verified', save(), 'November gate comparisons')
