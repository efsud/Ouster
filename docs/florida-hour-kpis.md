# Florida SR-436 hourly KPI figures

Open **Florida corridor KPIs** from the Florida map or the Ouster menu. The tab opens on **Most recent usable full hour** with estimates included. The corridor, eastbound and westbound views share one recording window in America/New_York. If the newest published hour has recording gaps that fail the coverage test, all three views automatically use the newest retained qualifying hour. **Latest recording** shows the incoming window and its partial results. Choose **Compare all**, **Whole corridor**, **Eastbound** or **Westbound**. Each card labels its time period. In the full-hour view, missing hourly metrics are marked unavailable. In **Latest recording**, a card with no hourly value can show its latest qualifying five-minute interval and the exact interval time. Twelve five-minute points show the variation within it. Hover over a chart or use its arrow keys to inspect a time interval. [Open the local KPI dashboard](http://127.0.0.1:8773/florida-kpis.html)

**Include estimated trajectories** is selected initially. Turning it off recomputes the display from the observed-fragment series for the identical window and gates. All numbers on this tab are provisional. The published Florida products provide approximate corridor stations. The user-confirmed sensor origin gives a reference from which to define virtual gates, but there is no surveyed stop-bar or lane-polygon registration. The observed-fragment comparison uses the same provisional geometry.

## Seven Tier-1 figures

The calculation follows the seven Tier-1 definitions in the supplied KPI specification with explicit substitutions for missing field inputs. In each travel direction the virtual entry, stop and exit are 70, 10 and 0 m upstream of the sensor reference. Forward gate crossings are interpolated within a trajectory segment. An object already inside the approach contributes only to events it actually spans. [Project specification](kpi-specification.tex)

| Figure | Calculation and interpretation |
| --- | --- |
| Control delay | Mean time from entry to stop minus 60 m divided by the directional mapped speed limit. Requires both gates. Negative values are retained for review. |
| Stopped delay | Mean seconds at or below 2.5 m/s from entry through exit for complete traversals with usable speeds. Observed interval speeds come from the rolling trajectories. Model interval speeds are derivatives or the implied travel speed of an adjacent gap hypothesis. Unknown timing does not supply stopped seconds. |
| 95th-percentile queue | Each covered second, start at the virtual stop and follow slow vehicles upstream while successive gaps are at most 12 m. Pool these directional approach-seconds and take their 95th percentile. Report zero in a covered second with no qualifying queue. Adjacent lanes are pooled, the analysis footprint caps the queue at 60 m, and stationary-only tracks or the queue tail can be missing. Queue and split failure can therefore be understated. |
| Arrivals on green | Percentage of classified through vehicles entering the 3 m tolerance at the virtual stop with known green indication. The same-session inferred through-phase assignment and recorded phase states are required. |
| Split failure | Percentage of complete consecutive green-end cycles with positive residual queue extent at the end, observed phase continuity, and adequate frame reception. Both cycle endpoints must lie in the reporting window. |
| Approach volume | Number of distinct forward approach entries divided by window hours. The corridor total sums intersections. One trip can produce an entry at several intersections. |
| Discharge rate | Through vehicles releasing from a stop and crossing the virtual stop in the same known green, divided by visible green lane-hours. OSM directional lanes are used, excluding explicit turn-only lanes where available. Unlabelled lanes, unknown turns and missed releases can bias this estimate. |

The road reference comes from the project's retained OpenStreetMap network. Each virtual approach uses a matching one-way SR-436 carriageway within 30 m of a point 35 m upstream, with a heading within about 37° of travel. The tab lists the OSM way, speed limit and lane basis. Missing tags suppress dependent estimates. The source is a dated map inventory. [OpenStreetMap attribution](https://www.openstreetmap.org/copyright)

Live signal assignments are inferred from stop/release evidence and must agree with the session and provisional orientation. When available, a compatible through-phase assignment from the hour's movement analysis can also supply the mapping. The receipt-clock timeline treats long polling gaps, stale statuses, session changes and ambiguous transitions as unknown. A light displayed green is an approximation of effective green. Controller clock drift, effective-green corrections and direction-to-movement mappings are unverified.

## Trajectory hypotheses and coverage

The inclusive series considers the within-intersection paths, between-intersection paths, individual group-assisted paths, access-screened adjacent hypotheses, and any remaining local Hermite and spatial proposals in the current hour. It joins compatible observed endpoints on strictly increasing time, using provenance or a unique time, position and direction match. Each end and start can be used once. Direct observations retain precedence. Multiple proposed shapes for the same gap count once. Removed constant-slope extensions and co-observation records do not supply additional gap trajectories. The source table reports how many paths were considered, joined, unresolved, competing or screened. Cross-sensor identity is unverified and the inclusive series stays separate from the project's verified counts.

Each approach needs frames in at least 80% of its period's seconds. Signal metrics also require known phase coverage in at least 80% of the period. The card denominator reports contributing directions out of 14 for the corridor or seven for one travel direction. Where only a subset qualifies, the corridor figure summarizes that subset. Delay weights traversals equally. Queue weights approach-seconds equally, AOG weights arrivals, split failure weights cycles and discharge weights green lane-hours. Frame reception cannot establish the paper's 80% lane-visibility requirement. Five-minute samples with fewer than 15 traversals are exploratory. Independent loop counts, signal logs and field observations are still needed for benchmarking.

## Choosing a usable hour

The publisher requires a 3,600-second window covering the seven configured intersections. In each of the twelve five-minute intervals, every site must meet the existing 80% frame-reception threshold. The estimate-inclusive corridor and both directional hourly aggregates must also pass that coverage test for all fourteen directional approaches. A covered period with zero entries is valid. Signal-dependent KPIs require their own phase evidence and can remain blank even in a usable trajectory hour.

The publisher keeps the newest qualifying aggregate in a separate, local file. A newer incomplete live update cannot replace it. A later qualifying hour takes its place automatically, including when the browser has been closed. Both trajectory modes and all three scopes come from the selected aggregate. An older optional PNG remains a separate static export.

A retained trajectory snapshot and its matching reconstruction can be restored explicitly with `--restore-hour SNAPSHOT LAYERS`. When raw frames and phases are unavailable, restoration credits only the seconds directly evidenced by timestamps from observed tracks. It skips timestamp rounding ambiguities and estimates when checking reception. It leaves phase-dependent values unavailable. The live recording and original snapshot are preserved.

## Local operation

The Florida dashboard launchers start the lightweight aggregate publisher. It follows the existing snapshot and reconstruction workers, checks matching window and generation metadata and atomically replaces a local aggregate JSON file. The browser checks every 15 seconds. It keeps the dated figures visible during an update delay and marks recordings at least 30 minutes old as delayed. When no approach meets the hourly coverage threshold, the page reports frame coverage and the number of five-minute intervals with usable data. An optional local export at `dashboard/static/florida-kpi-saved.png` enables the earlier full-hour figures link. The exported figure must carry its recording date and time range. The ordinary recording pipeline publishes a new one-hour window about every 30 minutes. The tab shows the end time and age of the available window.

For an immediate one-off calculation, use the repository's scientific Python environment and Node. The command takes a read-only SQLite snapshot, builds a fresh hour ending at the last complete minute, and uses the existing configured reconstruction model. Temporary trajectory products are discarded after the aggregate is ready.

```sh
.venv-deepctm/bin/python scripts/publish_florida_kpis.py --current
```

The local product is excluded from Git. Tests cover gate timing and sign, censored and joined trajectories, stopped delay, same-green release, split-cycle boundaries, missing phase information and missing coverage. Software and replay checks do not establish field performance.
