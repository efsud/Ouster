"""Publish only aggregate November signal tests to the local study page."""
import fcntl
import json
import os
from pathlib import Path

from sr436_phase_evidence import ARCHIVE, AUDIT, check, write_result, runs
from sr436_phase_outages import METHODS, PAIR, TRAIN_END, build, forecast, score

STATIC = Path(__file__).resolve().parents[1]/'dashboard/static'
PAGE = STATIC/'florida-simulation-phase-study.local.json'
OUT = STATIC/'florida-simulation-phase-outages.local.json'


def export():
    report = json.loads((AUDIT/'nov-outages.json').read_bytes())
    check(report == build(), 'Different test results')
    del report['recordHash']
    page = json.loads(PAGE.read_bytes())['periods']['nov']
    check(page['start'] == report['start'], 'Page hour does not match')
    original = json.loads((ARCHIVE/'nov24-ctm.json').read_bytes())['network']['sites']
    for i, site in enumerate(report['sites']):
        replay = original[i]['replay']
        check(replay == page['evidence'][i]['prior'], 'Page phase baseline differs')
        clock = {p: ''.join(s[p-1]*n for n,s in replay) for p in PAIR}
        site['bands'] = {}
        for key in ('long', 'rolling'):
            windows = [site['long']] if key == 'long' else site['rolling']
            panel = {}
            for row in windows:
                a, n = row['cutoff'], row['length']
                info, predicted = forecast(clock, a, n)
                check(info == row['training'], 'Forecast source changed')
                for method in METHODS:
                    for p in PAIR:
                        truth, guess = clock[p][a:a+n], predicted[method][p]
                        check(score(truth, guess) == row['scores'][method][str(p)],
                              'Dashboard timing differs from evaluated timing')
                        panel.setdefault(method, {}).setdefault(str(p), []).extend(guess)
            site['bands'][key] = {m:{p:runs(seq) for p,seq in band.items()} for m,band in panel.items()}
            check(all(len(seq) == 3600-TRAIN_END for band in panel.values() for seq in band.values()),
                  'Forecast window length mismatch')
    return report


if __name__ == '__main__':
    os.umask(0o077)
    with (AUDIT/'work.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        data = export()
        write_result(data, OUT)
        print('Local outage study verified across', len(data['sites']), 'sites')
