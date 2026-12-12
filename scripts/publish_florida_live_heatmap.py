"""Follow Florida receipts and publish rolling hourly or five-minute KPIs."""
import argparse
import fcntl
import json
import math
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts import publish_florida_kpis as kpis

BUFFER = kpis.WINDOW.parent
OUTPUT = kpis.OUTPUT.with_name('florida-kpi-live-map.json')
CONTEXT_SECONDS = 600
HOUR_STEP = 300


def latest_complete_minute(status, now):
    """A stopped, lagged or empty feed must not advance the map on wall time alone."""
    watermark = status.get('buffer_end')
    if (status.get('ingestion_state') != 'receiving' or not isinstance(watermark, (int, float))
            or not math.isfinite(watermark) or not 0 <= now - watermark <= 120):
        return None
    return 60 * math.floor(watermark / 60)


def publish(end):
    from dashboard.server import sites
    from deepctm.florida_rolling import build_current_hour
    from deepctm.reconstruction_layers import configured_layers

    entries = [s for s in sites() if s['region'] == 'Florida']
    folder = kpis.LAYERS.parent
    report = kpis.read(Path(kpis.read(folder / 'status.json')['report']))
    snapshot = build_current_hour(BUFFER, entries, 'Florida', end, window_seconds=CONTEXT_SECONDS)
    layers = configured_layers(snapshot, report, 'florida', folder)
    attrs = kpis.road_attributes()
    if snapshot.get('time_basis') == 'receipt':
        receipt_sites = {s['id']: s for s in snapshot['sites']}
    else:
        receipt_sites = kpis.receipt_phase_sites(BUFFER / 'buffer.sqlite3', ROOT / 'config',
                                                end, entries, window_seconds=CONTEXT_SECONDS)
    kpis.phase_context(snapshot['start'], end, attrs, receipt_sites)
    token = [end, layers['generated_at']]
    with tempfile.TemporaryDirectory(prefix='sr436-live-map-') as temp:
        window, reconstruction = Path(temp) / 'snapshot.json', Path(temp) / 'layers.json'
        for path, data in ((window, snapshot), (reconstruction, layers)):
            path.write_text(json.dumps(data, allow_nan=False, separators=(',', ':')))
        product = kpis.calculate_product(window, reconstruction, token, attrs, live_map=True)
    if not product or product.get('kind') != 'live-directional-heatmap':
        raise ValueError('Live trajectory window and reconstruction did not agree')
    kpis.replace_json(OUTPUT, product)


def run(watch, *, hour=False):
    BUFFER.mkdir(parents=True, exist_ok=True)
    output = kpis.OUTPUT if hour else OUTPUT
    lock_name = 'live-hour-heatmap.lock' if hour else 'live-heatmap.lock'
    update = kpis.current_hour if hour else publish
    step = HOUR_STEP if hour else 60
    with (BUFFER / lock_name).open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        last = 0
        output_mtime = None
        while True:
            try:
                # The normal hourly publisher can also supply a newer result.
                if output.exists() and output.stat().st_mtime_ns != output_mtime:
                    version = output.stat().st_mtime_ns
                    last = max(last, kpis.read(output)['end'])
                    output_mtime = version
                end = latest_complete_minute(kpis.read(BUFFER / 'status.json'), time.time())
                if end is not None and end - last >= step:
                    update(end)
            except (OSError, ValueError, KeyError, sqlite3.Error, subprocess.SubprocessError) as exc:
                if not watch:
                    raise
                print('Heatmap update pending:', type(exc).__name__, flush=True)
            if not watch:
                return
            time.sleep(3)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--watch', action='store_true')
    parser.add_argument('--hour', action='store_true', help='Publish the trailing hour using the full-hour KPI calculation')
    args = parser.parse_args()
    run(args.watch, hour=args.hour)
