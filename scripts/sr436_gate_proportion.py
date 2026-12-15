"""Can any single relative gate factor balance all uninterrupted November blocks?

Falsification only. Counts, model inputs, scores and gate logic are immutable.
Storage is in tenths of a vehicle. All comparisons use exact fractions.
"""
from contextlib import ExitStack
import csv
import fcntl
from fractions import Fraction
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_peak_storage import BASE, check, peak_rows, runs, series
else:
    from sr436_gate_peak_storage import BASE, check, peak_rows, runs, series

REPORT = 'nov-gate-proportion.csv'
PERIODS = ('am', 'pm', 'nov')


def windows(parts):
    """No flow or initial-stock constraints cross a break."""
    end = 0
    for part in parts:
        check(part and part[0]['bin'] > end, 'Overlapping blocks')
        start = part[0]['bin']
        check(all(r['bin'] == start+j for j, r in enumerate(part)), 'Noncontiguous block')
        check(all(type(r[k]) is int and r[k] >= 0 for r in part for k in ('pe','px')),
              'Invalid observed count')
        end = part[-1]['bin']
        for i in range(len(part)):
            e = x = 0
            for r in part[i:]:
                e += r['pe']
                x += r['px']
                yield start+i, r['bin'], e, x


def fits(groups, cap, m):
    """Independent prefix range test at a fixed nonnegative rational m."""
    check(m >= 0)
    for parts in groups.values():
        for part in parts:
            stock = [Fraction(0)]
            for r in part:
                stock.append(stock[-1]+10*(m*r['pe']-r['px']))
            if max(stock)-min(stock) > cap:
                return False
    return True


def bounds(groups, cap):
    """Return the intersection and one witness for each binding inequality."""
    check(type(cap) is int and cap >= 0 and groups, 'Invalid storage or archives')
    lower, upper = Fraction(0), None
    left = right = zero = None
    total = bins = 0
    supported = True
    for period, parts in groups.items():
        supported &= bool(parts)
        bins += sum(map(len, parts))
        for first, last, e, x in windows(parts):
            total += 1
            source = dict(period=period, first=first, last=last, entries=e, downstream=x)
            if not e:
                if 10*x > cap and zero is None:
                    zero = source
                continue
            lo, hi = Fraction(10*x-cap,10*e), Fraction(10*x+cap,10*e)
            if lo > lower:
                lower, left = lo, source
            if upper is None or hi < upper:
                upper, right = hi, source
    if not supported:
        return dict(bins=bins, windows=total, status='unsupported', unity=None,
                    lower=None, upper=None, left=None, right=None, zero=None)
    if zero is not None:
        status = 'zero-entry conflict'
    elif upper is not None and lower > upper:
        status = 'incompatible'
    else:
        status = 'compatible'
    unity = zero is None and lower <= 1 and (upper is None or 1 <= upper)
    check(unity == fits(groups, cap, Fraction(1)))
    if status == 'compatible':
        check(fits(groups, cap, lower))
        if upper is not None:
            check(fits(groups, cap, upper))
    else:
        check(not fits(groups, cap, lower))
    return dict(bins=bins, windows=total, status=status, unity=unity, lower=lower,
                upper=upper, left=left, right=right, zero=zero)


def results(base=BASE):
    prior = peak_rows(base)
    check(len(prior) == 14, 'Verify the November peak storage report first')
    series_by_site = {}
    for archive, site, direction, cap, rows in series(base):
        item = series_by_site.setdefault((site,direction), {})
        check(archive not in item and archive in PERIODS)
        item[archive] = cap, rows
    check(len(series_by_site) == 14)
    for (site,direction), source in series_by_site.items():
        check(set(source) == set(PERIODS))
        cap, = {c for c,_ in source.values()}
        earlier = {}
        for mask in ('timing','guard'):
            parts = {p:runs(source[p][1], p, mask=='guard') for p in PERIODS}
            for period in (*PERIODS, 'all'):
                groups = parts if period == 'all' else {period:parts[period]}
                result = bounds(groups, cap)
                refs = [prior[site,direction][mask][p] for p in groups]
                check(result['bins'] == sum(v['bins'] for v in refs))
                if all(v['bins'] for v in refs):
                    check(result['unity'] == all(v['entry_excess']==0 and
                                                 v['downstream_excess']==0 for v in refs))
                else:
                    check(result['status'] == 'unsupported')
                if mask == 'timing':
                    earlier[period] = result
                elif result['status'] != 'unsupported':
                    old = earlier[period]
                    check(old['status'] != 'unsupported' and result['lower'] <= old['lower'])
                    if result['upper'] is not None:
                        check(old['upper'] is not None and result['upper'] >= old['upper'])
                    check(old['status'] != 'compatible' or result['status'] == 'compatible')
                yield dict(site=site, direction=direction, mask=mask, archive=period,
                           capacity=cap/10, **result)


def flat(record):
    out = {key:value for key,value in record.items() if key not in ('left','right','zero')}
    for edge in ('left','right','zero'):
        witness = record[edge] or {}
        for name in ('period','first','last','entries','downstream'):
            out[edge+'_'+name] = witness.get(name)
    return {k:'' if v is None else str(v) for k,v in out.items()}


def map_proportion(base=BASE):
    file = base/REPORT
    if not file.exists():
        return {}
    rows = list(results(base))
    with file.open(newline='') as f:
        check(list(csv.DictReader(f)) == [flat(r) for r in rows], 'Proportion evidence changed')
    starts = {p:json.loads((base/name).read_bytes())['start'] for p,name in
              [('am','peak-am-0.json'), ('pm','peak-pm-0.json'), ('nov','nov-0.json')]}
    out = {}
    for r in rows:
        key = r['site'], r['direction']
        item = {k:r[k] for k in ('bins','windows','status','unity','left','right','zero')}
        for k in ('left','right','zero'):
            if item[k]:
                item[k] = {**item[k], 'origin':starts[item[k]['period']]}
        for edge in ('lower','upper'):
            v = r[edge]
            item[edge] = None if v is None else [v.numerator,v.denominator]
        out.setdefault(key, {'timing':{},'guard':{}})[r['mask']][r['archive']] = item
    return out


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage','gate-proportion'):
            f = stack.enter_context((base/(name+'.lock')).open('a'))
            mode = fcntl.LOCK_EX if name == 'gate-proportion' else fcntl.LOCK_SH
            fcntl.flock(f, mode | fcntl.LOCK_NB)
        rows = [flat(r) for r in results(base)]
        check(len(rows) == 112)
        with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
            temp = Path(f.name)
            stack.callback(temp.unlink)
            writer = csv.DictWriter(f,fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        target = base/REPORT
        if target.exists():
            check(target.read_bytes() == temp.read_bytes(), 'Existing proportion report differs')
        else:
            os.link(temp, target)
        return len(rows)


if __name__ == '__main__':
    print('Verified November interval groups:', save())
