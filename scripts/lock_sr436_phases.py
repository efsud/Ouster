"""Freeze the development replay before comparing a second recording."""
import fcntl
import hashlib
import json
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
BASE = Path('data/mgctm/validation-20261124-20261208T200100')
STUDY = Path('data/mgctm/phase-study-20261214')
FILES = (
    Path('scripts/sr436_phase_evidence.py'),
    Path('scripts/sr436_phase_replay.cjs'),
    Path('scripts/build_plaza_gap_study.py'),
    Path('scripts/build_florida_simulation.py'),
    Path('scripts/calibrate_florida_ctm.cjs'),
    Path('dashboard/static/florida-simulation-engine.js'),
    BASE / 'frozen-model.json', BASE / 'validation-report.json',
    STUDY / 'nov-signals.json', STUDY / 'nov-replay.json',
)
RULE = ('Use only explicit partial reports where archived states are unknown. Keep original '
        'score masks. Test delay improvement without reducing paired coverage or increasing '
        'either count MAE. Treat queues separately as descriptive.')


def main():
    work = ROOT / STUDY
    with (work / 'work.lock').open('a') as mutex:
        fcntl.flock(mutex, fcntl.LOCK_EX | fcntl.LOCK_NB)
        dest = work / 'candidate-lock.json'
        files = {str(p): hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in FILES}
        if dest.exists():
            saved = json.loads(dest.read_bytes())
            if saved['files'] != files or saved['rule'] != RULE:
                raise ValueError('Locked inputs or rule changed')
            print('Verified existing phase lock', saved['at'])
            return
        if any(work.glob('dec8-*replay*')) or (work / 'dec8-retained.json').exists():
            raise ValueError('Cannot register a candidate after the comparison')
        now = datetime.now(ZoneInfo('America/New_York')).isoformat()
        with dest.open('x') as stream:
            json.dump(dict(at=now, rule=RULE, files=files), stream, indent=2)
        print('Locked phase trial', now)


if __name__ == '__main__':
    main()
