"""Build a private, aggregate-only Hattaway comparison from the frozen summaries."""
import json
import os

from sr436_hattaway_bounds import ROOT, require, verify

OUT = ROOT / 'dashboard/static/florida-simulation-hattaway-bounds.local.json'


def build():
    periods = {}
    for day in ('nov', 'dec'):
        checked = verify(day)
        periods[day] = {k: checked[k] for k in ('start', 'speed', 'rows', 'scored')}
    return dict(version=1, periods=periods)


if __name__ == '__main__':
    packet = build()
    if OUT.exists():
        require(packet == json.loads(OUT.read_bytes()), 'Existing map comparison differs')
    else:
        os.umask(0o077)
        tmp = OUT.with_suffix('.part')
        with tmp.open('x') as stream:
            json.dump(packet, stream, allow_nan=False)
        try:
            os.link(tmp, OUT)
        finally:
            tmp.unlink()
    print('Verified two hours of Hattaway aggregate diagnostics')
