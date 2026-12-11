"""Compare completed approach trips in the KPI graph against held-out raw gate brackets."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import subprocess
import sys
import tempfile

if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from scripts.audit_florida_edge_ownership import collect
from scripts.audit_florida_withheld_gates import GateAudit


def prepare(root, folder):
    references = defaultdict(list)

    def record(end, start, adjusted, gates, isolated):
        period = 1 + (end['half'] if 'half' in end else end['hour'])
        references[start].append(dict(period=period, block=end['block'], indices=end['indices'],
            side=end['side'], key=end['key'], direction=end['direction'], adjusted=adjusted,
            entry=gates['entry'], stop=gates['stop'], isolated=isolated))

    audit = GateAudit(record)
    collect(root, folder, timing_observer=audit.observe)
    previous = json.loads((root/'docs/validation/florida-withheld-gates.json').read_bytes())
    expected = {(run['start'], r['period'], r['direction'], r['block'], r['side'], r['adjusted']):
                {k: v for k,v in r.items() if k not in ('period','direction','block','side','adjusted')}
                for run in previous['runs'] for r in run['rows']}
    if audit.rows != expected:
        raise ValueError('Could not reproduce held-out reference coverage and isolated timing errors')
    for run in previous['runs']:
        start = run['start']
        rows = references[start]
        if len(rows) != sum(r.get('traversal',{}).get('references',0) for r in run['rows']):
            raise ValueError('Missing measured approach traversals')
        with (folder/f'{start}.trips.local.json').open('x') as f:
            json.dump(rows, f, allow_nan=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory() as folder:
        prepare(root, Path(folder))
        subprocess.run(['node','--max-old-space-size=4096',str(root/'scripts/check_florida_chain_delay.cjs'),
                        str(root),folder,str(args.output.resolve())],check=True)


if __name__ == '__main__':
    main()
