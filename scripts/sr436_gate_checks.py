"""Package optional aggregate gate diagnostics for the local SR-436 map.

Reads an existing private gate audit, never the frame archive or CTM runner.
Only selected numeric columns are exported. The comparison CSV stays immutable.
"""
import csv
import fcntl
import hashlib
import json
import math
import os
from contextlib import ExitStack
from pathlib import Path

if __package__:
    from .sr436_gate_overlap import for_site
    from .sr436_gate_storage import map_rows
    from .sr436_gate_peak_storage import peak_rows
    from .sr436_gate_windows import map_windows
    from .sr436_gate_proportion import map_proportion
    from .sr436_gate_capacity import attach_capacity
    from .sr436_gate_influence import attach_influence
else:
    from sr436_gate_overlap import for_site
    from sr436_gate_storage import map_rows
    from sr436_gate_peak_storage import peak_rows
    from sr436_gate_windows import map_windows
    from sr436_gate_proportion import map_proportion
    from sr436_gate_capacity import attach_capacity
    from sr436_gate_influence import attach_influence

ROOT = Path(__file__).resolve().parents[1]
BASE = ROOT / 'data/mgctm/gates-20261214'
STATIC = ROOT / 'dashboard/static'
TARGET = STATIC / 'florida-simulation-gate-checks.local.json'


def read(path):
    return json.loads(path.read_bytes())


def index(path, fields, size):
    with path.open(newline='') as stream:
        rows = list(csv.DictReader(stream))
    result = {tuple(r[f] for f in fields): r for r in rows}
    if len(result) != size or len(rows) != size:
        raise ValueError(f'Incomplete or duplicate groups in {path.name}')
    return result


def counts(row, fields):
    result = {field: int(row[field]) for field in fields.split()}
    if min(result.values()) < 0:
        raise ValueError('Negative observation count')
    return result


def require(condition):
    if not condition:
        raise ValueError('Gate evidence does not match the archived map')


def case_details(base, nov):
    # Keep the specific checks anchored to their sites and hour.
    groups = index(base/'movement-width.csv', ['site', 'direction', 'gate_m', 'group'], 21)
    added = groups['Cranes Roost','eastbound','70','sample_added']
    lost = groups['Essex Ave','westbound','10','sample_lost']
    mix = index(base/'essex-delay-mix.csv', ['bin'], 12)
    excluded = sum(int(r['excluded_left_n']) for r in mix.values())
    require(excluded == int(lost['sample_complete']) and excluded > 0)
    total = sum(int(r['excluded_left_n'])*float(r['removed_turns_mean'] or 0) for r in mix.values())
    repeat = read(base/'boston-nov-identity.json')
    require(repeat['start'] == nov['start'] and repeat['raw_frames']==nov['sites'][6]['raw'])
    clock = read(base/'cranes-clock-composition.json')[4]
    row, = [v for v in nov['rows'] if v['i']==0 and v['direction']=='westbound' and v['bin']==5]
    require(clock['bin']==5 and clock['common']['n']+clock['after_only']['n']==row['revised']['n'])
    return {
        '0-eastbound': dict(gate=70, added=counts(added, 'n sample_left sample_unknown sample_through')),
        '0-westbound': dict(gate=10, timing=dict(shared=clock['common']['n'],
            raw=clock['common']['delay'], adjusted=clock['common_corrected']['delay'],
            more=clock['after_only']['n'], newDelay=clock['after_only']['delay'], full=row['revised']['delay'])),
        '3-westbound': dict(gate=10, lost=dict(n=int(lost['n']), complete=excluded, delay=total/excluded)),
        '6-westbound': dict(gate=70, repeats=[repeat[k]['70']['all_forward_crossings']-repeat[k]['70']['selected']
                                             for k in ('legacy','sampled')])
    }


def reach_bins(obs, rows, kind):
    """Use the downstream event's bin. Do not pair fragments or infer delay."""
    values = []
    source = obs[{'east':'bins', 'hattaway':'by_downstream_bin', 'west':'rows'}[kind]]
    require(len(source) == len(rows) == 12)
    for j, (v, r) in enumerate(zip(source, rows)):
        if kind == 'east':
            require(v['bin'] == j+1)
            fields = dict(incomplete=v['incomplete'], no_upstream=v.get('no_upstream',0))
        elif kind == 'hattaway':
            fields = dict(incomplete=v['missing'], no_upstream=v.get('never_above70',0))
        else:
            fields = dict(incomplete=v['missing'], no_upstream=v.get('no_above70',0),
                          pair=v.get('raw_entry_pair',0), continuous=v.get('raw_continuous',0),
                          beyond=v.get('above_no_pair',0), shared=v.get('sample_entry_key',0))
            require(fields['continuous'] <= fields['pair'])
            require(fields['incomplete'] == fields['no_upstream']+fields['pair']+fields['beyond'])
            require(fields['shared'] <= fields['incomplete'])
        require(all(type(n) is int and n >= 0 for n in fields.values()))
        require(fields['incomplete'] == r['stop'] - r['n'])
        require(fields['no_upstream'] <= fields['incomplete'])
        values.append(fields)
    return values


def build(base=BASE, static=STATIC):
    report = read(static / 'florida-simulation-gate-audit.local.json')
    peaks = read(static / 'florida-simulation-gate-peaks.local.json')
    source = (base / 'gate-comparison.csv').read_bytes()
    require(source == report['csv'].encode())
    keys = ['site', 'direction', 'gate_m']
    samples = index(base/'nov-attrition.csv', keys, 28)
    clock = index(base/'clock-gates.csv', keys, 28)
    blocks = index(base/'nov-block-summary.csv', keys, 28)
    sequences = index(base/'peak-continuity.csv', ['peak', *keys], 56)
    intervals = (index(base/'clock-intervals.csv', ['site','direction','bin'], 168)
                 if (base/'clock-intervals.csv').exists() else None)
    streams = index(base/'peak-clock-streams.csv', ['peak', 'site'], 14)
    balance = index(base/'gate-balance.csv', ['archive', 'site', 'direction'], 28)
    chain = index(base/'nov-essex-chain.csv', ['site', 'bin'], 24)
    result = dict(version=1, comparison=hashlib.sha256(source).hexdigest(), approaches={})
    storage = map_rows(base)
    recurrence = peak_rows(base) if storage else {}
    windows = map_windows(base) if recurrence else {}
    factors = map_proportion(base) if recurrence else {}
    if factors:
        attach_capacity(base, factors)
        attach_influence(base, factors)
    if windows:
        for (name, d, mask, archive), table in windows.items():
            info = recurrence[name,d][mask][archive]
            require(table['5']['starts'] == info['bins'])
            info['windows'] = table
    nov = report['periods']['nov']
    for i, site in enumerate(report['geometry']):
        name = site['name']
        for d in ['westbound', 'eastbound']:
            approach = dict(gates={}, hours={})
            result['approaches'][f'{i}-{d}'] = approach
            for day in ['nov', 'dec']:
                period = report['periods'][day]
                direction = period['sites'][i]['directions'][d]
                gate = 'road' if direction['flags']['entry'] or direction['flags']['stop'] else 'legacy'
                refined = direction[gate]['rows']
                b = balance[day, name, d]
                require(b['strip'] == gate and len(refined) == 12)
                for key, field in [('count', 'entries'), ('n', 'complete'), ('stop', 'downstream')]:
                    require(sum(r[key] for r in refined) == int(b[field]))
                approach['hours'][day] = dict(capacity=float(b['capacity']),
                    near=None if not b['near'] else int(b['near']), visible=int(b['visible_bins']))
                if day == 'nov' and storage:
                    item = storage[name, d]
                    require(item['capacity'] == float(b['capacity']))
                    require([z[:2] for z in item['bins']] == [[r['count'], r['stop']] for r in refined])
                    if recurrence:
                        item['peaks'] = recurrence[name, d]
                        if factors:
                            item['proportion'] = factors[name,d]
                    approach['storage'] = item
            data = nov['sites'][i]['directions'][d]
            for gate, kind in [('70', 'entry'), ('10', 'stop')]:
                key = name, d, gate
                a, c, w = samples[key], clock[key], blocks[key]
                require(int(a['direct']) == data['pairs'][gate]['road'])
                require(int(a['half']) == data['road'][kind]['total'])
                require((w['existing_flag'] == 'True') == data['flags'][kind])
                info = counts(a, 'direct half direct_only half_only no_sample_bracket short_pre_visibility')
                info.update(counts(c, 'unadjusted corrected corrected_exposed_brackets'))
                info.update(counts(w, 'six_passes six_supported'))
                info.update(road=c['reference_strip']=='road', peaks={})
                approach['gates'][gate] = info
                for p in ['am','pm']:
                    archived = peaks[p][i]
                    require(archived['id'] == site['id'])
                    row, stream = sequences[(p, *key)], streams[p, name]
                    direct = archived['directions'][d][gate]
                    require(int(stream['frames']) == archived['raw'])
                    require(int(row['road']) == direct['road'] and int(row['clipped']) == direct['outsideOnRoad'])
                    sel = counts(row, 'clean clean_clipped bins_clean bins_clipped bins_unaffected')
                    sel.update(counts(stream, 'sensor_continuous sensor_break edge'))
                    require(sel['clean_clipped'] <= sel['clean'] <= direct['road'])
                    require(sel['sensor_continuous'] + sel['sensor_break'] + sel['edge'] == archived['gaps'])
                    info['peaks'][p] = sel
            if d == 'eastbound':
                obs = read(base / f'nov-eb-visibility-{i}.json')
                require(obs['name']==name and obs['raw_frames']==nov['sites'][i]['raw'])
                missing = counts(obs, 'incomplete no_upstream')
                kind = 'east'
            elif name == 'Hattaway Dr':
                obs = read(base / 'hattaway-visibility.json')
                require(obs['site']==name and obs['raw']==nov['sites'][i]['raw'])
                missing = dict(incomplete=obs['total']['missing'], no_upstream=obs['total']['never_above70'])
                kind = 'hattaway'
                missing['shorter'] = [sum(r['n'] for r in obs['distance_checks'][g]['bins']) for g in ('50','30')]
            elif (base/f'nov-wb-reach-{i}.json').exists():
                obs = read(base/f'nov-wb-reach-{i}.json')
                require(obs['site'] == name and obs['raw'] == nov['sites'][i]['raw'])
                kind = 'west'
                missing = dict(incomplete=obs['total']['missing'], no_upstream=obs['total']['no_above70'])
            else:
                missing = None
            if missing:
                strip = 'road' if d == 'westbound' else 'legacy'
                bins = reach_bins(obs, data[strip]['rows'], kind)
                for field in bins[0]:
                    total = sum(row[field] for row in bins)
                    if field in missing:
                        require(missing[field] == total)
                    else:
                        key = dict(pair='raw_entry_pair',continuous='raw_continuous',
                                   beyond='above_no_pair',shared='sample_entry_key')[field]
                        require(total == obs['total'].get(key,0))
                        missing[field] = total
                missing['bins'] = bins
                require(missing['incomplete'] == int(balance['nov',name,d]['downstream_only']))
                require(missing['no_upstream'] <= missing['incomplete'])
                approach['missing'] = missing
                if kind == 'west' and intervals is not None:
                    approach['overlap'] = for_site(obs, intervals, data[strip]['rows'])

    # Check the paired, archived trace before offering an interval shortcut.
    trace = []
    for j in range(1,4):
        pair = {}
        for site_id in (2,3):
            c = chain[report['geometry'][site_id]['name'],str(j)]
            r, = [r for r in nov['rows'] if r['i']==site_id and r['direction']=='westbound' and r['bin']==j]
            require(r['known']==int(c['known_s']) and r['revised']['n']==int(c['completed']))
            for m in ('baseline','boston'):
                require(math.isclose(r[m]['trips'],float(c[m+'_trips'])))
            pair[site_id] = c
        trace.append(dict(unknown=int(pair[2]['unknown_s']), linkPct=float(pair[2]['boston_link_pct'])))
    require([r['unknown'] for r in trace]==[300,300,20])
    result['trace'] = trace
    result['cases'] = case_details(base, nov)
    return result


def main():
    os.umask(0o077)
    with ExitStack() as stack:
        for name in ['gate-view','sample','pairs','peaks','balance','bias','continuity','blocks','gate-clock','nov-attrition','hattaway','wb-reach','storage','peak-storage','gate-windows','gate-proportion','gate-capacity','gate-influence']:
            lock = stack.enter_context((BASE / (name+'.lock')).open('a'))
            fcntl.flock(lock, (fcntl.LOCK_EX if name=='gate-view' else fcntl.LOCK_SH) | fcntl.LOCK_NB)
        content = json.dumps(build(),allow_nan=False,separators=(',',':'))
        temp = TARGET.with_suffix('.part')
        with temp.open('x') as stream:
            stream.write(content)
        temp.replace(TARGET)
        print('Prepared local aggregate checks for seven intersections and both directions.')


if __name__ == '__main__':
    main()
