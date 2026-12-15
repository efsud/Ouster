"""Prepare the local release graphic from checked aggregate counts."""
import fcntl
import json
import os

import sr436_plaza_release as release
from sr436_plaza_timing import PUBLIC, verify
from sr436_plaza_traversals import OUTPUT, read, require

PLOT = PUBLIC.with_name('florida-simulation-plaza-release.local.json')


def package():
    result = read(release.REPORT)
    # Never mix stale or differently aligned arrival and completion studies.
    require(read(PUBLIC) == verify(), 'Different five-second map data')
    require({k: v for k, v in result.items() if k != 'source'} == release.build(),
            'Different completion envelopes')
    rows = []
    for r in result['rows']:
        item = {k: r[k] for k in ('bin', 'release', 'length', 'reason', 'full', 'bracketed',
                                  'stock', 'queue', 'clockSeparated', 'throughSeparated', 'allSeparated')}
        for k in ('observed', 'modeled'):
            item[k] = {name: r[k][name] for name in ('mass', 'share', 'mean')}
        item['incomplete'] = r['selection']['incomplete'] if r['selection'] else None
        rows.append(item)
    for row in result['excluded']:
        rows.append(dict(**row, bin=1+row['release']//300, full=False))
    rows.sort(key=lambda x: x['release'])
    return dict(start=result['start'], version=1, rows=rows)


def main():
    os.umask(0o077)
    with (OUTPUT / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        data = package()
        path = PLOT.with_suffix('.part')
        with path.open('x') as f:
            json.dump(data, f, allow_nan=False, separators=(',', ':'))
        path.replace(PLOT)
        print('Checked green periods', len(data['rows']))


if __name__ == '__main__':
    main()
