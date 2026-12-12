#!/bin/zsh
# Double-click on macOS to enter credentials privately in Terminal.
cd -- "${0:A:h}/.." || exit 1
umask 077
export SSL_CERT_FILE="$PWD/.venv/lib/python3.11/site-packages/certifi/cacert.pem"
export OUSTER_DB="$PWD/data/florida-live.sqlite3"
print 'Florida live map: http://127.0.0.1:8773/?region=Florida'
print 'Live stream; enabled rolling history retains received frames for up to 90 minutes. Keep this Terminal open.'
mkdir -p data/florida-rolling
kpi_python=./.venv-deepctm/bin/python
[[ -x "$kpi_python" ]] || kpi_python=./.venv/bin/python
nohup "$kpi_python" scripts/publish_florida_kpis.py --watch > data/florida-rolling/kpi-publisher.log 2>&1 &
nohup "$kpi_python" scripts/publish_florida_live_heatmap.py --watch >> data/florida-rolling/live-heatmap.log 2>&1 &
nohup nice -n 5 "$kpi_python" scripts/publish_florida_live_heatmap.py --hour --watch >> data/florida-rolling/live-hour-heatmap.log 2>&1 &
./.venv/bin/python scripts/start_connected.py --port 8773 --florida --record-duration 0
result=$?
if [ "$result" -ne 0 ]; then
  read -r "reply?Press Return to close this window."
fi
exit "$result"
