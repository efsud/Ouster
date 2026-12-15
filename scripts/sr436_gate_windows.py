"""Compare fixed-length windows in the saved SR-436 November gate reports."""
from contextlib import ExitStack
import csv
import fcntl
import os
from pathlib import Path
from statistics import median
from tempfile import NamedTemporaryFile

if __package__:
    from .sr436_gate_peak_storage import BASE, check, peak_rows, runs, series, summarize
else:
    from sr436_gate_peak_storage import BASE, check, peak_rows, runs, series, summarize

SUMMARY = 'nov-gate-windows.csv'
DETAILS = 'nov-gate-window-starts.csv'
METRICS = ('net', 'minimum', 'downstream_excess', 'entry_excess', 'required_storage')


def windows(parts, width, capacity):
    """Only evaluate starts fully contained in an eligible block."""
    check(type(width) is int and width in (1,2,3), 'Unsupported window width')
    end = 0
    for part in parts:
        check(part and part[0]['bin'] > end, 'Overlapping source blocks')
        start = part[0]['bin']
        check(all(r['bin'] == start+j for j,r in enumerate(part)), 'Noncontiguous source block')
        end = part[-1]['bin']
        for j in range(len(part)-width+1):
            section = part[j:j+width]
            stats = summarize([section], capacity)
            cumulative = [0]
            for r in section:
                cumulative.append(cumulative[-1]+r['px']-r['pe'])
            check(stats['required_storage'] == max(cumulative)-min(cumulative))
            check((stats['minimum']>0) == (10*stats['required_storage']>capacity))
            yield dict(first=start+j, last=start+j+width-1, entries=stats['entries'],
                       downstream=stats['downstream'], **{k:stats[k] for k in METRICS})


def pack(rows, side=None):
    """Maximum number of disjoint intervals via earliest finish.

    Filter hypotheses first. The three packs need not choose the same starts.
    """
    check(side in (None,'downstream_excess','entry_excess','minimum'))
    selected = []
    end = 0
    for r in sorted(rows, key=lambda v:v['last']):
        if r['first'] > end and (side is None or r[side]>0):
            selected.append(r['first'])
            end = r['last']
    return selected


def describe(rows):
    result = dict(starts=len(rows), disjoint=len(pack(rows)))
    for k in METRICS:
        vals = [r[k] for r in rows]
        result[k+'_min'] = min(vals, default=None)
        result[k+'_median'] = round(median(vals),2) if vals else None
        result[k+'_max'] = max(vals, default=None)
    for k in ('downstream_excess','entry_excess','minimum'):
        selected = pack(rows,k)
        result[k+'_positive'] = sum(v[k]>0 for v in rows) if rows else None
        result[k+'_disjoint'] = len(selected) if rows else None
        result[k+'_first_bins'] = ' '.join(map(str,selected))
    return result


def results(base=BASE):
    prior = peak_rows(base)
    check(len(prior) == 14, 'Verify the November peak report first')
    summaries, details = [], []
    for archive,site,direction,capacity,observations in series(base):
        for mask in ['timing','guard']:
            parts = runs(observations, archive, mask=='guard')
            old = prior[site,direction][mask][archive]
            check(sum(map(len,parts)) == old['bins'])
            for width in (1,2,3):
                fields = dict(archive=archive,site=site,direction=direction,mask=mask,
                              minutes=width*5,capacity=capacity/10)
                rows = list(windows(parts,width,capacity))
                if width==1:
                    for key in ('entries','downstream'):
                        check(sum(v[key] for v in rows)==old[key])
                stats = describe(rows)
                check(stats['disjoint']==sum(len(g)//width for g in parts))
                for side in ('entry_excess','downstream_excess'):
                    # A free starting stock for each disjoint window relaxes
                    # the problem. Its cost cannot exceed the whole-block cost.
                    selected = pack(rows,side)
                    cost = sum(round(10*v[side]) for v in rows if v['first'] in selected)
                    check(cost <= round(10*old[side]))
                details.extend({**fields,**r} for r in rows)
                summaries.append({**fields,**stats})
    check(len(summaries)==252)
    return {SUMMARY:summaries,DETAILS:details}


def verified(base=BASE):
    """Fail closed on an incomplete or changed local audit."""
    if not any((base/f).exists() for f in (SUMMARY,DETAILS)):
        return []
    new = results(base)
    for name,rows in new.items():
        with (base/name).open(newline='') as f:
            old = list(csv.DictReader(f))
        check(old==[{k:'' if v is None else str(v) for k,v in r.items()} for r in rows],
              'Window results differ from their sources')
    return new[SUMMARY]


def map_windows(base=BASE):
    output = {}
    for r in verified(base):
        value = dict(starts=r['starts'], disjoint=r['disjoint'], storage=r['required_storage_max'])
        for k in ('downstream_excess','entry_excess'):
            value[k] = {v:r[k+'_'+v] for v in ('positive','disjoint','median','max')}
        key = r['site'],r['direction'],r['mask'],r['archive']
        output.setdefault(key,{})[str(r['minutes'])] = value
    return output


def save(base=BASE):
    with ExitStack() as stack:
        for name in ('balance','gate-clock','peaks','continuity','peak-storage','gate-windows'):
            f = stack.enter_context((base/(name+'.lock')).open('a'))
            fcntl.flock(f, (fcntl.LOCK_EX if name=='gate-windows' else fcntl.LOCK_SH)|fcntl.LOCK_NB)
        reports = results(base)
        prepared = []
        for name,rows in reports.items():
            with NamedTemporaryFile('w',dir=base,newline='',delete=False) as f:
                temp = Path(f.name)
                stack.callback(temp.unlink)
                writer = csv.DictWriter(f,fieldnames=list(rows[0]))
                writer.writeheader()
                writer.writerows(rows)
            target = base/name
            if target.exists():
                check(target.read_bytes()==temp.read_bytes(), 'Existing report differs')
            else:
                prepared.append((temp,target))
        for temp,target in prepared:
            os.link(temp,target)
    return {k:len(v) for k,v in reports.items()}


if __name__=='__main__':
    print(save())
