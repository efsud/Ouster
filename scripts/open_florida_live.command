#!/bin/zsh
cd -- "${0:A:h}/.." || exit 1
export OUSTER_DB="$PWD/data/florida-live.sqlite3"
print 'Florida map: http://127.0.0.1:8773/?region=Florida'
print 'Saved map view only. Use connect_florida.command for current objects.'
mkdir -p data/florida-rolling
kpi_python=./.venv-deepctm/bin/python
[[ -x "$kpi_python" ]] || kpi_python=./.venv/bin/python
nohup "$kpi_python" scripts/publish_florida_kpis.py --watch > data/florida-rolling/kpi-publisher.log 2>&1 &
nohup "$kpi_python" scripts/publish_florida_live_heatmap.py --watch >> data/florida-rolling/live-heatmap.log 2>&1 &
nohup nice -n 5 "$kpi_python" scripts/publish_florida_live_heatmap.py --hour --watch >> data/florida-rolling/live-hour-heatmap.log 2>&1 &
./.venv/bin/python -m dashboard.server --port 8773
