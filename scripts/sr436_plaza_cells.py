"""Plaza WB, November 24. Compare time spent in each 20 m cell by
observed fragments with the entire simulated stock. No trajectories are
completed, matched or rescored. All inputs are saved aggregate summaries.
"""
import fcntl
import json
from math import fsum, isfinite
import os
from pathlib import Path
import subprocess

if __package__:
    from . import sr436_plaza_tag_bounds as tags
    from . import sr436_plaza_missing_delay as gaps
else:
    import sr436_plaza_tag_bounds as tags
    import sr436_plaza_missing_delay as gaps

ROOT, FOLDER = tags.ROOT, tags.FOLDER
STATIC = ROOT/'dashboard/static'
OBS = FOLDER/'nov-plaza-traversals.json'
OUTPUT = FOLDER/'nov-plaza-cells.json'
WEB = STATIC/'florida-simulation-plaza-cells.local.json'
SENSITIVITY = ['yellow', 'continuous', 'ramp1', 'ramp2']
PARTITIONS = ['byState', 'byMovement', 'stateMoves', 'earlier', 'later', 'transitions', 'exitStates']
BALANCE = FOLDER/'nov-plaza-vehicle-time.json'
CLOCK = FOLDER/'nov-plaza-clock-results.json'
RAMP = FOLDER/'nov-plaza-discharge-results.json'
SOURCES = [Path(__file__), tags.RESULT, gaps.LOCAL, OBS, tags.CONTROL, tags.WEST,
           BALANCE, CLOCK, RAMP, ROOT/'scripts/sr436_plaza_traversals.py']
FREE = tags.FREE/3
check, close, digest = tags.check, tags.close, tags.digest


def elapsed(g):
    n = g['n']
    check(type(g['crossesBin']) is int and type(g['over10']) is int)
    check(type(n) is int and 0 <= g['crossesBin'] <= n and 0 <= g['over10'] <= n)
    check(len(g['cellSeconds']) == 3 and g['excess'] >= 0)
    check(bool(g['excess']) == bool(g['over10']))
    close(fsum(g['cellSeconds']), g['seconds'])
    cells = [x+n*FREE for x in g['cellSeconds']]
    check(all(isfinite(x) and x >= -1e-7 for x in cells))
    check(g['excess']+g['over10']*(10+3*FREE) <= fsum(cells)+1e-7)
    check(fsum(cells) <= g['excess']+n*(10+3*FREE)+1e-7)
    return cells


def validate(row, reference):
    total = row['all']
    times = elapsed(total)
    check(total['n'] == reference['n'] and total['n'] > 0)
    close(total['seconds']/total['n'], reference['observed'])
    for name in PARTITIONS:
        groups = list(row[name].values())
        for field in ['n', 'crossesBin', 'seconds', 'over10', 'excess']:
            close(fsum(g[field] for g in groups), total[field])
        cells = [elapsed(g) for g in groups]
        for i in range(3):
            close(fsum(c[i] for c in cells), times[i])
    sub = [g for k, g in row['stateMoves'].items() if k.endswith('_EW')]
    through = row['byMovement']['EW']
    for field in ['n', 'crossesBin', 'seconds', 'excess']:
        close(fsum(g[field] for g in sub), through[field])
    for i in range(3):
        close(fsum(g['cellSeconds'][i] for g in sub), through['cellSeconds'][i])


def outside(g, offset):
    """Upper bound on time before the left boundary in any single cell.
    Exits in the current bin occur at least offset seconds after the boundary.
    Only the k tracks crossing a bin boundary could contribute earlier time.
    """
    k = g['crossesBin']
    if not k:
        return 0.
    cutoff = 10+3*FREE
    # For offset above the cutoff, any positive spill must spend the
    # difference at least once before contributing to the excess.
    return k*max(0., cutoff-offset)+max(0., g['excess']-max(0., offset-cutoff))


def contribution(row, offset, starts_at_recording):
    """Take the strongest lower bound for each cell across complete partitions.
    The same fragments appear in multiple partitions. Never sum across them.
    """
    known, floors, through = ([0.]*3 for _ in range(3))
    for name in PARTITIONS:
        subset, low, ew = ([0.]*3 for _ in range(3))
        for label, g in row[name].items():
            bound = 0. if starts_at_recording else outside(g, offset)
            for i, delay in enumerate(g['cellSeconds']):
                time = delay+g['n']*FREE
                if not bound:
                    subset[i] += time
                low[i] += max(0., time-bound)
                if (name == 'byMovement' and label == 'EW') or (name == 'stateMoves' and label.endswith('_EW')):
                    ew[i] += max(0., time-bound)
        for i in range(3):
            known[i] = max(known[i], subset[i])
            floors[i] = max(floors[i], low[i])
            through[i] = max(through[i], ew[i])
    for i, exact in enumerate(elapsed(row['all'])):
        check(max(known[i], through[i]) <= floors[i]+1e-7 and floors[i] <= exact+1e-7)
        if starts_at_recording or not row['all']['crossesBin']:
            close(floors[i], exact)
    return dict(contained=known, minimum=floors, through=through)


def cell_geometry():
    js = """
const west=require('./dashboard/static/florida-simulation-westbound.local.json');
const {network}=require('./dashboard/static/florida-simulation-engine.js');
const mesh=network({sites:west.geometry},west.physics);
process.stdout.write(JSON.stringify(mesh.cells.filter(c=>c.approach==='4E' && c.inside)));
"""
    cells = json.loads(subprocess.check_output(['node', '-e', js], cwd=ROOT))
    check(len(cells) == 3)
    for i, c in enumerate(cells):
        check(c['id'] == 132+i and c['start'] == -70+20*i and c['end'] == -50+20*i)
        check(c['group'] == 'shared' and c['dx'] == 20 and c['lanes'] == 5)
        close(c['storage'], 14.5)
        close(c['dx']/c['speed'], FREE)
    return cells


def integrations(cells, start):
    archive = json.loads(BALANCE.read_bytes())
    for name, expected in archive['source'].items():
        check(digest(ROOT/name) == expected, 'Earlier vehicle-time evidence changed')
    control, clock, ramp = (json.loads(p.read_bytes()) for p in (tags.CONTROL, CLOCK, RAMP))
    check(control['start'] == start == archive['start'] == clock['start'] == ramp['start'])
    check([t['mode'] for t in clock['trials']] == SENSITIVITY[:2])
    check([t['periods'] for t in ramp['late']] == [1, 2])
    runs = [control['run']]+[x['run'] for x in clock['trials']+ramp['late']]
    result = {}
    for name, run in zip(['timed']+SENSITIVITY, runs):
        check(len(run['density']) == 12 and len(run['trace']) == 3600)
        series = []
        for j, band in enumerate(run['density']):
            check(len(band) == 217)
            values = [band[c['id']]*c['dx']*c['lanes']*300/1000 for c in cells]
            check(all(0 <= v <= c['storage']*300+1e-7 for v, c in zip(values, cells)))
            close(values[2], fsum(t['stock'] for t in run['trace'][j*300:(j+1)*300]))
            series.append(values)
        result[name] = series
    check([x['id'] for x in archive['cases']] == SENSITIVITY)
    for case in archive['cases']:
        plaza = next(x for x in case['rows'] if x['key'] == '4E')
        for j, row in enumerate(plaza['bins']):
            close(fsum(result[case['id']][j])-fsum(result['timed'][j]), row['gate'])
    return result


def window(first, last, rows, cells, flags):
    # Half-open zero-based interval internally, inclusive one-based bins on export.
    indices = range(first, last)
    parts = [contribution(rows[j], 300*(j-first), first == 0) for j in indices]
    summed = {k: [fsum(t[k][i] for t in parts) for i in range(3)] for k in parts[0]}
    simulated = {k: [fsum(v[j][i] for j in indices) for i in range(3)] for k, v in cells.items()}
    n = sum(rows[j]['all']['n'] for j in indices)
    return dict(first=first+1, last=last, n=n,
                throughN=sum(rows[j]['byMovement']['EW']['n'] for j in indices),
                crossBin=sum(rows[j]['all']['crossesBin'] for j in indices),
                scored=sum(not flags[j]['reasons'] for j in indices),
                flagged=sum(any(flags[j][f] for f in ('step', 'gap', 'adjusted')) for j in indices),
                simulated=simulated, **summed)


def build():
    dependencies = [digest(f) for f in SOURCES]
    timing, evidence = tags.verify(), gaps.verify()
    obs = json.loads(OBS.read_bytes())
    expected = ['data/mgctm/local-approaches/nov-4.json', 'data/mgctm/phase-study-20261214/nov-signals.json',
                'scripts/sr436_local_evidence.py', 'scripts/sr436_hattaway_cohorts.py']
    check(obs['source'] == [digest(ROOT/f) for f in expected])
    start = timing['start']
    check(start == obs['start'] == evidence['start'])
    cells = cell_geometry()
    simulated = integrations(cells, start)
    rows, flags = obs['rows'], []
    gate = [x for x in evidence['rows'] if x['i'] == 4 and x['direction'] == 'westbound']
    check(len(gate) == len(timing['rows']) == len(rows) == 12)
    for j, (r, ref, g) in enumerate(zip(rows, timing['rows'], gate)):
        check(ref['start'] == start+j*300 == g['start'] and g['bin'] == j+1 == ref['bin'])
        check(ref['reasons'] == g['reasons'] and ref['n'] == g['complete'])
        validate(r, ref)
        flags.append({k: g[k] for k in ('reasons', 'step', 'gap', 'adjusted')})
    windows = [window(i, j, rows, simulated, flags) for i in range(12) for j in range(i+1, 13)]
    tag = {k: timing[k] for k in ('rows', 'early', 'later', 'full')}
    packet = dict(version=1, start=start, windows=windows, tags=tag, flags=flags,
                  cells=[{k: c[k] for k in ('id', 'dx', 'start', 'end', 'lanes')} for c in cells])
    check(dependencies == [digest(f) for f in SOURCES])
    return dict(source=dependencies, packet=packet)


def verify():
    result = build()
    check(result == json.loads(OUTPUT.read_bytes()), 'Stored cell study changed')
    check(result['packet'] == json.loads(WEB.read_bytes()), 'Local map packet changed')
    return result['packet']


if __name__ == '__main__':
    os.umask(0o077)
    with (FOLDER/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = build()
        gaps.save(OUTPUT, result)
        gaps.save(WEB, result['packet'])
        print('Checked windows', len(verify()['windows']), digest(OUTPUT))
