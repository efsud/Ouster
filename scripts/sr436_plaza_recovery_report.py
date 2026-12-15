"""Publish only the checked November aggregates for the local timing panel."""
import fcntl
import json
import os

import sr436_plaza_recovery as study

PUBLIC = study.WEB / 'florida-simulation-plaza-recovery.local.json'


def package():
    saved = study.read(study.OUTPUT)
    for name, expected in saved.pop('source').items():
        path = (study.ROOT / name).resolve()
        study.check(path.is_relative_to(study.ROOT) and path.suffix in {'.py', '.json'}
                    and study.digest(path) == expected, 'Saved diagnostic source changed')
    study.check(saved == study.build(), 'Stale recovery study')
    saved.pop('ledger')
    trace = study.read(study.CONTROL)['run']['trace']
    for gap in saved['gaps']:
        gap['ctmCompletions'] = sum(x['trips'] for x in trace[gap['a']:gap['b']])
        study.equal(gap['ctmCompletions'], 0)
    return saved


def main():
    os.umask(0o077)
    with (study.FOLDER / 'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        result = package()
        temp = PUBLIC.with_suffix('.part')
        with temp.open('x') as f:
            json.dump(result, f, allow_nan=False, separators=(',', ':'))
        temp.replace(PUBLIC)
        print('Local recovery spells', len(result['gaps']))


if __name__ == '__main__':
    main()
