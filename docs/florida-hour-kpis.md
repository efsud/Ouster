# Florida SR-436 hourly KPI figures

Open **Florida corridor KPIs** from the Florida map or the Ouster menu. The tab opens on **Most recent full hour with all seven KPIs** with estimates included. The corridor, eastbound and westbound views share one recording window in America/New_York. If the newest published hour has recording gaps that fail the coverage test, all three views automatically use the newest retained qualifying hour. **Most recent usable trajectory hour** can show a newer hour with missing phase evidence. **Latest recording** shows the incoming window and its partial results. In the default **Compare all** view, each card shows all three hourly values side by side above their five-minute curves. Choose **Whole corridor**, **Eastbound** or **Westbound** to inspect its samples and contributing approaches. Each card labels its time period. In the full-hour view, missing hourly metrics are marked unavailable. In **Latest recording**, a card with no hourly value can show its latest qualifying five-minute interval and the exact interval time. Twelve five-minute points show the variation within it. Hover over a chart or use its arrow keys to inspect a time interval. [Open the local KPI dashboard](http://127.0.0.1:8773/florida-kpis.html)

**Include estimated trajectories** is selected initially. Turning it off recomputes the display from the observed-fragment series for the identical window and gates. All numbers on this tab are provisional. The published Florida products provide approximate corridor stations. The user-confirmed sensor origin gives a reference from which to define virtual gates, but there is no surveyed stop-bar or lane-polygon registration. The observed-fragment comparison uses the same provisional geometry.

The December 3 audit compares the seven figures with cumulative-count delay, an upstream arrival-on-green estimate, and the observed queue and discharge samples. [Read the traffic-theory audit](validation/florida-kpi-theory-2026-12-03.md)

## Matching accuracy below the KPI figures

Open [Matching accuracy](http://127.0.0.1:8773/florida-kpis.html#matching-verification) for the selected hour or [the December 3 audited hour](http://127.0.0.1:8773/florida-kpis.html?window=audited#matching-verification). The report follows corridor and direction selection. Switching estimates on or off changes the KPI delay check. Matching performance uses the same measured reference in both modes.

The replay below uses both complete November 13 peaks at seven sites. The separate field replay checked recorded endpoints, one-to-one use and access exclusions for 38,025 actual adjacent map links. Independent identities through those blind blocks are unavailable. The accuracy denominators below come from masking continuous single-sensor vehicle fragments. They differ from the number of actual map links.

| Peak (America/New_York) | Direction | Correct / proposed (precision) | Correct / eligible (recall) |
| --- | --- | ---: | ---: |
| 07:00–09:00 | Eastbound | 20,123 / 23,984 (83.9%) | 20,123 / 23,042 (87.3%) |
| 07:00–09:00 | Westbound | 5,275 / 7,250 (72.8%) | 5,275 / 5,848 (90.2%) |
| 16:00–18:00 | Eastbound | 19,607 / 24,868 (78.8%) | 19,607 / 23,367 (83.9%) |
| 16:00–18:00 | Westbound | 4,984 / 8,899 (56.0%) | 4,984 / 6,498 (76.7%) |

For each 20-minute interval, hide a 40 m band centered on the virtual stop line. Use recorded vehicle fragments entirely inside the interval with strictly increasing time, steps at most 1.5 s apart and at most 0.3 m backward displacement per step. Give the deployed adjacent matcher the two visible flanks as separate views, withholding source IDs, hidden positions, complete-track movement labels and size. Keep one-sided fragments as competitors. Each source site and direction uses its outgoing adjacent block policy, with the terminal site using its incoming block. Each eligible fragment enters once. Correctness means recovering the original recorded fragment across the mask. This tests neither true sensor-clock offsets nor real access turns in a blind block. Peak recordings have been used in prior method development.

Position error is the mean, over correct pairs with hidden samples, of each pair’s mean absolute longitudinal error. Stop-crossing time error uses linear interpolation between consecutive hidden recorded positions on the original track, compared with the reconstructed crossing, for correct pairs only. For approach-delay error, retain proposed pairs whose departing source fragment also has an observed entry and hidden stop crossing. Compare estimated and recorded delay for that departure even when assigned to the wrong arrival. The shared upstream entry time and reference speed cancel in the difference. Report the mean absolute error, the paired sample and how many were wrong. New hourly products attach aggregate results to the same generation as the figures. Historical results are shown as the selected hour only when start, end and generation token agree. A recording with no eligible reference pairs yields an unavailable recall.

Reproduce the aggregate artifact from the pinned local recordings:

~~~sh
node scripts/verify_florida_kpi_matches.cjs data/frozen/florida \
  data/reconstruction/shape-controls/20261204T043551Z /tmp/florida-match-verification.json
cmp /tmp/florida-match-verification.json dashboard/static/florida-match-verification.json
~~~


### What the verification found

Pooling the two November 13 peaks gives 49,989 correct pairs out of 65,001 proposed (76.9% precision) and 58,755 eligible original tracks (85.1% recall). Afternoon westbound had the lowest precision. Of 8,899 proposed pairs there, 4,984 recovered the sensor track and 3,915 joined different fragments. These are tests on 40 m masks. The proportion of correct identities between physical sensors remains unknown.

The **Matching accuracy** section also reports crossing-time sensitivity on the real map links. In the two peaks, 20,670 of the 38,025 replayed adjacent links crossed the downstream virtual entry gate inside the estimated gap. The measured endpoints or tested motion bounds put 20,501 of these crossings in one five-minute bin and 7,848 in one specific second. The table breaks these figures out by peak and direction. A stable bin depends on the proposed pairing, clocks and gate. Side-road volumes and the number of vehicles physically on the block at the window boundaries remain unknown.

For the December 7 signal-supported hour, 21:39:50–22:39:50 EST, the masked test recovered 4,184 of 5,144 proposed pairs and 4,184 of 4,774 eligible original tracks. With estimates, gate occupancy gave (65,762.77 − 21,367.22) / 6,368 = 6.97 seconds of mean approach delay. Observations alone gave 5.73 seconds across 4,884 eligible traversals. Approach entries rose from 5,883 to 7,048 with estimates. Renaissance westbound and Boston eastbound exceeded 5% unclassified entry movements. Reassigning two arrivals can leave the sum of travel times unchanged.

### Replaying the stopped-time and green-arrival checks

Two additional checks run when the source data support them. The stopped-time check orders the start and end of every clipped slow interval (speed ≤ 2.5 m/s), integrates the number of slow vehicles over time and divides by complete timed traversals. It includes the entire entry-to-exit slow time for the same vehicles selected by stop crossing, even if entry preceded the reporting bin. The signal check counts individual transitions between projected and near-line indications. On the same paired vehicles, the increase in green arrivals equals switches to green minus switches away from green. Both are internal event-accounting checks. Records lacking the interval or transition totals show the check as unavailable.

The [archived frame and phase replay](http://127.0.0.1:8773/florida-kpis.html?window=replay#checks) on this installation spans November 24, 13:16:39–14:16:39 EST. Including estimates, the slow-count integral was 115,639.95 vehicle-seconds over 15,998 complete trips, reproducing 7.23 s/vehicle. For 10,680 paired arrivals the green count rose from 9,490 to 10,482. Exactly 1,006 changed to green and 14 changed away, giving the same increase of 992. These counts use sensor-inferred indications. Inspect each direction separately using the scope controls.

To reproduce this optional local replay from the sealed source, run the command below. The publisher verifies the archived trajectory, reconstruction, raw database and configuration hashes before replaying. The recording selector identifies the source interval, and the default option continues to select the latest qualifying hour.

~~~sh
.venv-deepctm/bin/python scripts/publish_florida_kpis.py --restore-frozen-hour data/frozen/florida/20261124T194525Z
~~~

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

Live signal assignments are inferred from stop/release evidence and must agree with the session and provisional orientation. The publisher also compares movements and phase polls from the same recorded hour on their common receipt clock, even when the trajectory plots use corrected delivery times. When both the live and hourly methods give a through-phase assignment, they must agree. The receipt-clock timeline treats long polling gaps, stale statuses, session changes and ambiguous transitions as unknown. A light displayed green is an approximation of effective green. Controller clock drift, effective-green corrections and direction-to-movement mappings are unverified.

## Reading the calculation guide and consistency checks

The [calculation guide](http://127.0.0.1:8773/florida-kpis.html#calculations) gives the equation, units, event time and eligibility for each measure. Each figure links to its own entry. The [consistency checks](http://127.0.0.1:8773/florida-kpis.html#checks) use unrounded values for the selected hour or five-minute period. In Compare all, the checks refer to the corridor. Selecting a direction restricts the checks and the observed-versus-estimated comparison to that direction. Arithmetic uses a relative numerical tolerance of 10⁻⁷ with an absolute floor of 10⁻⁷. Missing exposures are shown as unavailable. The volume, signal and discharge checks can run on earlier products with the necessary totals.

For the same set of entry-to-stop traversals, independently order the entry and stop timestamps and integrate the number of vehicles between those gates. The area is measured in vehicle-seconds. Subtract the sum of each vehicle’s free-flow travel time and divide by the number of traversals. This must reproduce mean measured segment delay. Assign each traversal to its stop-crossing interval and integrate the **full** traversal even when it entered before that interval. The check uses the same measured or estimated events as the displayed delay, so it can expose a computation error while a wrong identity shared by both calculations can still pass.

Additional checks compare green and non-green counts and intersection subtotals, aggregate directional delay with vehicle weights, bound stopped seconds by each trip’s duration, and check the visible queue against the 60 m footprint. Counts of positive and covered queue seconds determine whether the pooled 95th percentile should be zero. For turning movements, compare left + through + right with entries at each approach. Conflicting or absent turn labels are counted as unclassified. List approaches above 5% unclassified even if the sum including unknown labels balances. The queue–delay correlation uses eligible five-minute bins with a common contributing set and at least 15 pooled delay traversals per bin. A constant series makes correlation undefined. The correlation describes a pattern and has no pass threshold.

The observed-only and estimate-inclusive columns use the same window and explicitly show the effect of joining fragments. Changes can reflect differences in eligible samples. To check conservation on a physical block, both gate flows, side flows and the vehicles present at the beginning and end of the window must refer to the same directed control volume. Those independent measurements are unavailable. A second count, synchronized controller records and surveyed gates would let us investigate shared sensor, phase or association errors.

The [December 3 saved audit hour](http://127.0.0.1:8773/florida-kpis.html?window=audited#checks) spans 22:35–23:35 America/New_York. Adding the new checks preserved all 702 previously published readings, including upstream and paired stop-line arrivals, across both modes, three scopes and 13 periods. With estimates, 835 of 49,846 covered approach-seconds had a positive queue. A pooled 95th percentile of zero is consistent with those samples. Three approaches exceeded 5% unclassified entries, Hattaway westbound and Boston in both directions. The earlier independent extraction of the observed counts and delays is documented in the [traffic-theory audit](validation/florida-kpi-theory-2026-12-03.md).

## Upstream and stop-line arrivals on green

The arrivals-on-green figure gives the whole corridor and both directions, or the single scope selected in the toolbar. **Upstream projection** estimates arrival at the virtual stop line as entry time plus 60 m divided by the mapped directional speed in m/s. **Stop line · paired** samples the indicated through phase when each of those same vehicles first reaches the 3 m stop-line tolerance. **Stop line · all** preserves the existing result for every eligible near-line crossing. Every percentage shows its green numerator and classified denominator. Directional and corridor percentages pool vehicle counts across contributing approaches.

A pair requires a through movement, ordered entry and near-line crossings, usable timing at both gates, a positive mapped speed, and known indications at both evaluation times within the recorded hour. Estimates are included by default in the existing reconstruction network. A path with explicitly uncertain gate timing cannot classify that crossing. Both paired samples use the five-minute interval of the near-line crossing, including when the projected arrival falls in a preceding interval. An empty denominator leaves a gap. The most recent signal-supported hour now requires a paired sample in each direction as well as the seven original hourly KPIs.

The intersection table lists actual green/classified counts separately for each contributing direction and method. Every other figure lists its contributors under **Contributing intersections**. Hovering or keyboard-stepping through a five-minute chart identifies that interval’s sources. The December 3 traffic-theory audit is also available in the recording selector on installations with its local aggregate. [Open the audited hour](http://127.0.0.1:8773/florida-kpis.html?window=audited#arrivals-on-green)

## Trajectory hypotheses and coverage

The inclusive series considers the within-intersection paths, between-intersection paths, individual group-assisted paths, access-screened adjacent hypotheses, and any remaining local Hermite and spatial proposals in the current hour. It joins compatible observed endpoints on strictly increasing time, using provenance or a unique time, position and direction match. Each end and start can be used once. Direct observations retain precedence. Multiple proposed shapes for the same gap count once. Removed constant-slope extensions and co-observation records do not supply additional gap trajectories. The source table reports how many paths were considered, joined, unresolved, competing or screened. Cross-sensor identity is unverified and the inclusive series stays separate from the project's verified counts.

Each approach needs frames in at least 80% of its period's seconds. Signal metrics also require known phase coverage in at least 80% of the period. The card denominator reports contributing directions out of 14 for the corridor or seven for one travel direction. Where only a subset qualifies, the corridor figure summarizes that subset. Delay weights traversals equally. Queue weights approach-seconds equally, AOG weights arrivals, split failure weights cycles and discharge weights green lane-hours. Frame reception cannot establish the paper's 80% lane-visibility requirement. Five-minute samples with fewer than 15 traversals are exploratory. Independent loop counts, signal logs and field observations are still needed for benchmarking.

## Choosing a usable hour

The default view retains the most recent qualifying published hour that also has finite, evidence-supported hourly values for all seven KPIs in each of the three scopes with estimates included. Genuine zeros qualify. Arrivals on green requires classified arrivals, split failure requires complete cycles, and discharge requires positive green lane-seconds. Each contributing signal approach must have a known phase state for at least 80% of the hour. Each direction can have a different number of qualifying approaches, which the tab displays for each signal metric. A qualifying hourly result can still have missing five-minute points. Switching to observations only keeps the same hour and can reduce support.

The publisher saves this selection separately from the latest recording and the most recent usable trajectory hour. Neither a direction missing a signal metric nor a later trajectory-only restoration can displace it. If a qualifying product has never been saved, the selector reports this explicitly. The other window choices remain available.

The publisher requires a 3,600-second window covering the seven configured intersections. In each of the twelve five-minute intervals, every site must meet the existing 80% frame-reception threshold. The estimate-inclusive corridor and both directional hourly aggregates must also pass that coverage test for all fourteen directional approaches. A covered period with zero entries is valid. Signal-dependent KPIs require their own phase evidence and can remain blank even in a usable trajectory hour.

The publisher keeps the newest qualifying aggregate in a separate, local file. A newer incomplete live update cannot replace it. A later qualifying hour takes its place automatically, including when the browser has been closed. Both trajectory modes and all three scopes come from the selected aggregate. An older optional PNG remains a separate static export.

A retained trajectory snapshot and its matching reconstruction can be restored explicitly with `--restore-hour SNAPSHOT LAYERS`. When raw frames and phases are unavailable, restoration credits only the seconds directly evidenced by timestamps from observed tracks. It skips timestamp rounding ambiguities and estimates when checking reception. It leaves phase-dependent values unavailable. The live recording and original snapshot are preserved.

For a sealed Florida folder with matching raw frames and phase polls, `--restore-frozen-hour FOLDER` checks its SHA-256 manifest and replays the archived geometry on receipt-timed tracks to estimate through-phase assignments. The original snapshot and reconstruction supply observed and estimated trajectories. Phase coverage and colors come from the same archived raw database and session. This operation writes only aggregate archives after all seven hourly metrics qualify in both directions and the corridor.

## Local operation

The Florida dashboard launchers start the aggregate publisher using the reconstruction environment when available. The basic dashboard environment can still use accepted live phase assignments without the NumPy-dependent receipt-clock replay. It follows the existing snapshot and reconstruction workers, checks matching window and generation metadata and atomically replaces a local aggregate JSON file. The browser checks every 15 seconds. It keeps the dated figures visible during an update delay and marks recordings at least 30 minutes old as delayed. When no approach meets the hourly coverage threshold, the page reports frame coverage and the number of five-minute intervals with usable data. An optional local export at `dashboard/static/florida-kpi-saved.png` enables the earlier full-hour figures link. The exported figure must carry its recording date and time range. The ordinary recording pipeline publishes a new one-hour window about every 30 minutes. The tab shows the end time and age of the available window.

For an immediate one-off calculation, use the repository's scientific Python environment and Node. The command takes a read-only SQLite snapshot, builds a fresh hour ending at the last complete minute, and uses the existing configured reconstruction model. Temporary trajectory products are discarded after the aggregate is ready.

```sh
.venv-deepctm/bin/python scripts/publish_florida_kpis.py --current
```

The local product is excluded from Git. Tests cover gate timing and sign, censored and joined trajectories, stopped delay, same-green release, split-cycle boundaries, missing phase information and missing coverage. Software and replay checks do not establish field performance.

## Florida network heatmap

The left panel opens the [live map and trajectories](http://127.0.0.1:8773/?region=Florida), [corridor KPIs](http://127.0.0.1:8773/florida-kpis.html), and [KPI heatmap](http://127.0.0.1:8773/florida-heatmap.html). Click a KPI heading to map its recording generation, direction and trajectory mode. Compare all opens both directions pooled together. The map also offers all twelve five-minute intervals. Follow recording updates releases a pinned figure. The live selector shows the time of the published recording in America/New_York and checks for an update every 30 seconds.

The seven circles mark the user-confirmed sensor origins. Their values come from the same approach events and denominators as the corridor figures. The six road segments identify adjacent pairs on the retained OpenStreetMap network. Select a circle, a segment, or its table row to see the underlying value and its sample size. The two color scales span the available intersection and block values separately for the selected view. A missing sample leaves a gray mark. A measured zero has a numeric value and a color.

| Selected KPI | At each intersection | Between adjacent intersections |
| --- | --- | --- |
| Control delay | Mean excess time from entry to virtual stop line | Mean block travel time less block length divided by the mapped speed limit. Requires agreeing positive limits at both ends. Block excess time can include non-signal causes. |
| Stopped delay | Mean time at or below 2.5 m/s from entry through exit | Mean seconds at or below the same threshold during a complete block traversal with usable speeds. A modeled path supplies modeled speeds. |
| Approach volume | Entry-gate crossings per reporting hour | Complete traced block traversals per reporting hour. Vehicles entering or leaving partway, or lost across a blind block, do not count as complete traversals. |
| Visible queue, arrivals on green, split failure, queue discharge | The same queue, timed arrival, cycle, or queued-departure samples used in the figures, pooled at the selected site | These measures need the local stop line, queue or through phase. The map displays them at approaches only. |

A directional block begins at the upstream origin (approach exit) and ends at the virtual entry gate 70 m before the next origin. Its colored road identifies the pair. Each vehicle chain must cross both gates in order and within the recording. Its downstream crossing assigns it to a five-minute interval. A connected chain contributes once per directed block. Separate fragments, backward returns before entry, broken endpoints and unmodeled observation gaps over three seconds cannot complete a traversal. Both sensors must report frames in the same seconds for at least 80% of the selected period. An absence of complete traces leaves the block unavailable because its traffic could be unobserved.

Including estimates uses the same one-to-one reconstruction as the figures, with local and cross-sensor matches. The block table gives both the eligible sample size for the chosen KPI and the number of completed traces using an estimated portion inside that block. Both-direction delay weights individual eligible trips equally. A block rate measures traced traffic, so adding it to approach entries would count some vehicles twice. Link geometry and cross-sensor identity remain provisional. Older aggregates without spatial summaries show only the intersection values recoverable from retained local counts.
