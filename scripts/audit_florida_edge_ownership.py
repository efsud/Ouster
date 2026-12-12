"""Audit raw sample ownership and replay entry counts without changing the map."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import subprocess
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.audit_florida_observed_edges import DECEMBER_HOUR, run as observed_edges


def collect(root, temp, *, timing_observer=None):
    candidates = defaultdict(list)

    def record(end, prefix, start, fit):
        candidates[start].append(dict(block=end['block'], side=end['side'], indices=end['indices'],
            key=end['key'], direction=end['direction'], fit=fit, curve=end['curve'],
            points=[[p[0], p[6], p[3], p[7]] for p in prefix]))

    original = observed_edges(root, temp, accepted_observer=record, timing_observer=timing_observer)
    expected = json.loads((root/'docs/validation/florida-observed-edges.json').read_bytes())
    if original != expected:
        raise ValueError('Source recordings or original candidate decisions changed')
    ids = ['20261113T140000Z','20261113T230000Z','20261124T194525Z',DECEMBER_HOUR]
    for ident, run in zip(ids, original['runs'], strict=True):
        records = candidates[run['start']]
        if len(records) != sum(row['decisions'].get('used', 0) for row in run['rows']):
            raise ValueError('Missing admitted prefixes in ownership audit')
        with (temp/(ident+'.local.json')).open('x') as fp:
            json.dump(records,fp,separators=(',',':'),allow_nan=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as folder:
        collect(root, Path(folder))
        subprocess.run(['node','--max-old-space-size=4096',str(root/'scripts/check_florida_edge_ownership.cjs'),
                        str(root), folder, str(args.output.resolve())],check=True)


if __name__ == '__main__':
    main()
