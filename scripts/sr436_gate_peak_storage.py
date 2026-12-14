"""Compare the Nov 13 peaks and Nov 24 using saved all-movement pairs only."""
from contextlib import ExitStack
import csv
from datetime import datetime
import fcntl
from itertools import groupby
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo

if __package__:
    from .sr436_gate_storage import BASE, check, flag, inputs, measure, read_table, required_capacity
else:
    from sr436_gate_storage import BASE, check, flag, inputs, measure, read_table, required_capacity

TARGET = BASE/'nov-peak-gate-storage.csv'
PEAK = {'am': 7, 'pm': 16}
NY = ZoneInfo('America/New_York')


def table(path, keys, n):
    with path.open(newline='') as f:
        rows = list(csv.DictReader(f))
    result = {tuple(r[k] for k in keys.split()): r for r in rows}
    check(len(result) == len(rows) == n, f'Invalid or duplicate keys in {path.name}')
    return result


def load(path):
    return json.loads(path.read_bytes())


def series(base=BASE):
    """Verify both gates against per-stream timing and independent aggregate totals."""
    bins = table(base/'peak-continuity-bins.csv', 'peak site direction gate_m bin', 1344)
    streams = table(base/'peak-clock-streams.csv', 'peak site', 14)
    clocks = read_table(base/'clock-intervals.csv', 168)
    meta = {}
    for i in range(7):
        nov = load(base/f'nov-{i}.json')
        site = nov['name'].split(' &')[0]
        clock = load(base/f'nov-clock-{i}.json')
        check(clock['site'] == site and clock['start'] == nov['start'])
        meta[site, 'nov'] = clock
        for peak, hour in PEAK.items():
            old = load(base/f'peak-{peak}-{i}.json')
            src = load(base/f'continuity-{peak}-{i}.json')
            stream = streams[peak, site]
            check(src['site'] == site and old['id'] == nov['id'] and old['invalid'] == 0)
            check(old['peak'] == src['peak'] == peak and old['end'] - old['start'] == 7200)
            check(old['start'] == datetime(2026, 11, 13, hour, tzinfo=NY).timestamp())
            check(old['orientation'] == 'Nov 24 projection assumed stable, unverified')
            check(src['raw'] == old['raw'] == int(stream['frames']))
            breaks = dict(src['sensor_breaks'])
            lost = set(src['flagged_bins'])
            check(len(lost) == 24-int(stream['bins_unaffected']))
            check(sum(breaks.values()) == old['timeBreaks']-1 == int(stream['all_sensor_breaks']))
            check(len(src['receipt_gaps']) == old['gaps'] == int(stream['receipt_gaps']))
            check(lost == {j for gap in src['receipt_gaps'] for j in gap['bins']})
            series_by_gate = {(r['direction'], str(r['gate'])): r['bins'] for r in src['directions']}
            check(len(series_by_gate) == 4 and all(len(b) == 24 for b in series_by_gate.values()))
            meta[site, peak] = old, breaks, lost, series_by_gate

    for site, direction, cap, nov_rows in inputs(base):
        clock = meta[site, 'nov']
        raw = clock['directions'][direction]['evidence']
        rows = []
        for j, r in enumerate(nov_rows, 1):
            times = clocks[site, direction, j]
            grid = clock['clock']['grid'][j-1]
            gap, broken = flag(times['delivery_gap']), flag(times['sensor_break'])
            check(gap == bool(grid.get('delivery')))
            check(broken == any(grid.get(k) for k in
                  ('session_change','nonpositive','short_sensor','long_sensor')))
            e, x = (raw[g]['direct']['road_bins'][j-1] for g in ('70','10'))
            check((e, x) == (r['pe'], r['px']))
            rows.append(dict(bin=j, gap=gap, broken=broken, pe=e, px=x, e=e, x=x))
        yield 'nov', site, direction, cap, rows
        for peak in PEAK:
            old, breaks, lost, totals = meta[site, peak]
            rows = []
            for j in range(1, 25):
                stamp = datetime.fromtimestamp(old['start']+(j-1)*300, NY).isoformat()
                values = []
                for gate in ('70', '10'):
                    b = bins[peak, site, direction, gate, str(j)]
                    check(b['start_ny'] == stamp and int(b['receipt_gap']) == int(j in lost))
                    check(int(b['sensor_breaks']) == breaks.get(j, 0))
                    v = int(b['road'])
                    check(v >= 0 and v == totals[direction, gate][j-1].get('road', 0))
                    values.append(v)
                e, x = values
                rows.append(dict(bin=j, gap=j in lost, broken=j in breaks, pe=e, px=x, e=e, x=x))
            for gate, key in [('70','pe'), ('10','px')]:
                check(sum(r[key] for r in rows) == old['directions'][direction][gate]['road'])
            yield peak, site, direction, cap, rows


def runs(rows, peak, guard):
    """Peak breaks flag the arrival bin. Nov 24 flags both sides already."""
    check(peak in ('am','pm','nov') and [r['bin'] for r in rows] == list(range(1, len(rows)+1)))
    def keep(r):
        j = r['bin']
        if guard and (j in (1,len(rows)) or (peak != 'nov' and rows[j]['broken'])):
            return False
        return not (r['gap'] or r['broken'])
    return [list(g) for eligible, g in groupby(rows, keep) if eligible]


def side_minimum(part, capacity, sign):
    """One-sided minimum in tenths. Start full and discard excess for free.

    A downstream excess can be covered from stock until it is empty.
    The opposite problem is identical using empty space as stock.
    """
    stock, need = capacity, 0
    for r in part:
        stock -= 10*sign*(r['px']-r['pe'])
        need += max(0, -stock)
        stock = max(0, min(capacity, stock))
    return need


def summarize(parts, capacity):
    result = measure(parts, 'pairs', capacity)
    subset = [r for g in parts for r in g]
    pos = neg = e = x = rate = net = None
    if subset:
        e, x = (sum(r[k] for r in subset) for k in ('pe','px'))
        net = x-e
        pos, neg = [sum(side_minimum(part, capacity, s) for part in parts) for s in (1,-1)]
        check(round(10*result['minimum']) == pos+neg, 'Disjoint and signed bounds disagree')
        rate = round((pos+neg)/(10*len(subset)), 3)
        pos, neg = pos/10, neg/10
    return dict(bins=len(subset), runs=' | '.join(f"{g[0]['bin']}-{g[-1]['bin']}" for g in parts),
                entries=e, downstream=x, net=net, downstream_excess=pos, entry_excess=neg,
                per_bin=rate, required_storage=required_capacity(parts), **result)


def results(base=BASE):
    for peak, site, direction, cap, rows in series(base):
        for guard in (False, True):
            yield dict(archive=peak, site=site, direction=direction, capacity=cap/10,
                       available=len(rows), delivery_limit_s=1.5 if peak=='nov' else 3,
                       mask='guard' if guard else 'timing',
                       **summarize(runs(rows, peak, guard), cap))


def peak_rows(base=BASE):
    """Only publish verified aggregates. No private IDs, steps or trajectories."""
    target = base/TARGET.name
    if not target.exists():
        return {}
    with target.open(newline='') as f:
        disk = list(csv.DictReader(f))
    rows = list(results(base))
    check(disk == [{k: '' if v is None else str(v) for k, v in r.items()} for r in rows],
          'Peak storage table differs from its source aggregates')
    keep = ('bins', 'available', 'entries', 'downstream', 'downstream_excess', 'entry_excess', 'per_bin')
    out = {}
    for r in rows:
        item = out.setdefault((r['site'], r['direction']), {'timing': {}, 'guard': {}})
        item[r['mask']][r['archive']] = {k: r[k] for k in keep}
    return out


def save(base=BASE):
    target = base/TARGET.name
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage'):
            f = stack.enter_context((base/(name+'.lock')).open('a'))
            mode = fcntl.LOCK_EX if name == 'peak-storage' else fcntl.LOCK_SH
            fcntl.flock(f, mode | fcntl.LOCK_NB)
        rows = list(results(base))
        check(len(rows) == 84)
        with NamedTemporaryFile('w', dir=base, newline='', delete=False) as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        temp = Path(f.name)
        try:
            if target.exists():
                check(target.read_bytes() == temp.read_bytes(), 'Existing peak report differs')
            else:
                os.link(temp, target)
        finally:
            temp.unlink()
    return len(rows)


if __name__ == '__main__':
    print('Verified', save(), 'November comparisons from aggregate counts')
