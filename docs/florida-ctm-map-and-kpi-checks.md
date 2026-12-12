# Florida CTM map and recorded KPI comparisons

[Open the calibrated December map](http://127.0.0.1:8773/florida-simulation.html?model=fit-check#ctm-map) · [Open recorded vs. modeled figures](http://127.0.0.1:8773/florida-model-check.html#hourly-check)

## Day-one work plan

The 24-hour budget covered six dependent tasks. Each has a check that can be repeated using the two preserved hours.

| Time budget | Task | Completion check |
|---|---|---|
| Hours 0–2 | Pin inputs. Use November 24 for the fit and December 8 for the separate replay. Establish reference class, gates, date and phase support. | Compare each date's 168 approach-bins against its archived trajectory product, for observed and estimate-inclusive counts and delays. |
| Hours 2–7 | Place all seven intersections and model cells on the map. | Walk both carriageways and side-street approaches. Check travel direction, finite coordinates, dimensions, 217 cell IDs, lane groups and approximate geometry labels. |
| Hours 7–11 | Collect modeled density in twelve five-minute intervals for replay and four timing cases. | Confirm the stock telemetry leaves the original counts, delay and vehicle balance unchanged, and that changed schedules can change the mapped density. |
| Hours 11–16 | Pair the seven hourly KPIs at comparable contributing approaches. | Check both dates, three arterial scopes and both reference modes against the original values and contributor lists. Explicitly label proxy definitions. |
| Hours 16–20 | Add five-minute observed and simulated figures at each approach. | Inspect aligned time bins, empty observations, model non-completions, both boundary inputs and the link from a selected cell. |
| Hours 20–24 | Exercise the dashboard, reproduce comparisons, and document the held-out outcome. | Test the map and scenario controls, archive the local aggregate and publish the implementation and limitations. |

## Read the map

Select a recording, signal schedule, approach direction and five-minute interval. Zoom or select a cell by ID. Each cell reports its receiving intersection, movement group, length, lanes, storage and modeled mean density. The arterial link in the inspector opens the selected date, direction and interval in **CTM validation**. That link always checks the recorded-phase replay. A hypothetical timing edit has no matching field outcome.

At one-second step t, cell c holds n(c,t) vehicles. Its density for a five-minute bin is 1,000 × sum of 300 beginning-of-step vehicle stocks / (300 × cell length in metres × lanes). Vehicles waiting outside the network stay in the existing backlog table. A zero-density cell represents an empty modeled cell. The map uses a fixed density scale across scenarios.

Arterial cells follow the six local OSM carriageway polylines in station order between the user-confirmed origins. The two external ends extend the nearest carriageway tangent. Side-street placement follows the near-intersection tangent of the assigned OSM inbound edge when available (13 of 14 approach definitions). The fallback is a labeled cardinal axis. Left and right pockets are displaced 3.5 m for selection. Neither the map footprint nor a model cell's density is a surveyed field observation. Renaissance and Plaza retain assumed phase assignments.

## Read the figures

- The hourly figures compare the **recorded-phase replay** against observed-only trajectories by default. The sensitivity includes matched tracks. Each figure lists its contributing approaches. The CTM recomputes its aggregate using exactly those approaches and its native denominators, including pooled completed vehicles, cycles, green lane time or the pooled queue percentile as appropriate.
- Reference availability within an approach can vary by second, by vehicle and by cycle. Matching the approach list does not equalize all sampling intervals or vehicle cohorts. The denominator for an hourly count includes all contributing approaches, including the two external model inputs. The scored five-minute count errors exclude these inputs.
- **Entries and delay** share gate footprints. **Stopped delay, upstream arrivals on green, queues, split failure and queue discharge** have model-specific approximations. Read the definitions printed on the figures. Upstream arrivals on green uses a projection to the stop gate. The modeled queue is limited to the final 60 m. Side-street effects remain in their own scenario table.
- In the five-minute figures a solid line with circles shows the selected reference on supported observations. A dashed line with squares shows CTM output. A missing value breaks the line. Open circles retain supported track measurements during intervals with insufficient phase data, which are excluded from the error score. A supported measurement is still visible when the model completed less than one vehicle. Boundary counts are marked as supplied demand. The signed error plots, scores, interval table and CSV remain available.

## December 8 check

The separate recording spans 20:01–21:01 in America/New_York. The two references share neither perfect lane coverage nor verified cross-sensor identities. These are trajectory-derived benchmarks. The whole-corridor hourly results with observed tracks were:

| KPI | Recorded | CTM replay | Contributing approaches |
|---|---:|---:|---:|
| Approach entries (vehicles/hour) | 10,483 | 7,990.3 | 14 |
| Mean approach delay (s/vehicle) | 6.5 | 35.8 | 13 |
| Mean stopped delay (s/vehicle) | 5.2 | 27.5 | 13 |
| 95th-percentile visible / modeled queue (m) | 6.4 | 60.0 | 14 |
| Upstream arrivals on green (%) | 86.1 | 71.3 | 6 |
| Split failures (% of cycles) | 1.9 | 10.4 | 6 |
| Queued discharge (veh/green lane-hour) | 62.2 | 201.5 | 6 |

Plaza Entrance westbound is worth inspecting. In the final five-minute interval, 54 observed completions averaged 1.9 seconds of delay. The CTM averaged 790.9 seconds on 20.9 vehicles of discharged mass. The previous five bins each had zero known seconds for its through phase. The replay closed that movement during unknown indications while vehicles continued to cross the recorded gates. This explains a mechanism for accumulated modeled delay. Available data do not determine how much arose from phase assumptions, unmeasured midblock demand or other inputs. The simulation supports signal-scenario exploration. These errors limit the use of its KPI values as rewards for choosing a field schedule. [Calibration, exclusion rules and independent-hour errors](florida-physical-ctm-validation.md)

## Reproduce

Use the original archived study directory and the local directed OSM extract. The builder verifies both recorded hours and both track-reference modes against the validation report, then checks that all replayed five-minute counts, completions and delay match the published model. It writes a new aggregate file. Install that file as `dashboard/static/florida-simulation-figures.local.json` for local use. Source measurements and date-specific replay products stay in the ignored local folders.

```sh
study=data/mgctm/validation-20261124-20261208T200100
out=$(mktemp -d)
node scripts/build_florida_ctm_figures.cjs "$study" data/mgctm/osm/directed.geojson "$out/figures.json"
node dashboard/tests/test_florida_ctm_views.js "$study" "$out/figures.json" dashboard/static/sr436-heatmap-roads.json
```

## Plaza westbound phase-gap experiment, December 8

[Open the revised CTM at Plaza](http://127.0.0.1:8773/florida-simulation.html?model=fit-check&gap=plaza&bin=12#ctm-map) · [View the five-minute plots and table](http://127.0.0.1:8773/florida-simulation.html?model=fit-check&gap=plaza#plaza-study)

The complete-snapshot replay at Plaza lost **all eight channel states from 20:30:23 to 20:56:03 EST**. The archived poll table and the trajectory archive share a single session. Of 776 in-hour Plaza polls, 322 had the initialization flag cleared. The collector clears its cached state on session changes and receipt gaps and marks it initialized again after an absolute message. The poll archive establishes loss of completeness and continued channel updates. It cannot identify the reason the absolute report took so long. In the five full bins with no complete phase 2 signal, trajectories recorded **233 entries and 219 complete gate-to-gate trips**.

**Revised signal input.** Rebuild the original one-second clock from the read-only polls and check for exact equality with the frozen replay. Inspect the phases assigned to Plaza westbound (2 for through/right and 5 for left, both provisional). Inside an incomplete-snapshot epoch, wait for a fresh explicit update to the channel. Require two adjacent polls of that channel, same session, no more than 10 seconds apart and update ages within 180 seconds. Accept an unchanged color with the same update timestamp, or a red → green → yellow → red transition with its timestamp inside the bracket. Unknown, absent, stale, skipped, regressing or unbracketed states give no service estimate on that interval. Fill only original unknowns. Known colors, other channels, the other six intersections, warm-up, demand, geometry, turn shares and November 24 capacity stay identical. The model discharges on green only. Saved partial states are estimates on the receipt clock.

Phase 2 gained **1,482 seconds**, including 1,031 green, on top of 2,047 complete-state seconds. The remaining 71 seconds stay unknown. Phase 5 gained 190 seconds, including 9 green. As a software cross-check, hide initialization independently in each of the first five complete-snapshot five-minute blocks and discard starting cache knowledge. For phase 2 the method returned 1,378 of 1,500 seconds, all agreeing with the strict clock. Phase 5 returned 409, all agreeing. Both clocks use the same polls. Independent controller logs and a verified movement map are still needed to verify the actual signal indications.

| Interval start (EST) | Recorded entries | Original CTM | Revised CTM | Recorded delay (s/veh) | Original CTM | Revised CTM |
|---|---:|---:|---:|---:|---:|---:|
| 20:01 | 58 | 42.7 | 42.7 | 3.3 | 3.1 | 3.1 |
| 20:06 | 42 | 30.8 | 30.8 | 2.4 | 0.7 | 0.7 |
| 20:11 | 54 | 30.8 | 30.8 | 2.3 | 0.4 | 0.4 |
| 20:16 | 68 | 29.3 | 29.3 | 4.0 | 2.2 | 2.2 |
| 20:21 | 38 | 27.6 | 27.6 | 5.2 | 5.0 | 5.0 |
| 20:26 | 58 | 32.4 | 32.4 | 1.2 | 0.6 | 0.6 |
| 20:31 | 43 | 4.4 | 4.4 | 0.2 | — | 13.8 |
| 20:36 | 50 | 4.4 | 4.4 | 0.2 | — | 4.1 |
| 20:41 | 53 | 2.3 | 2.3 | 2.5 | — | 51.8 |
| 20:46 | 46 | 4.9 | 4.9 | 0.9 | — | 16.9 |
| 20:51 | 41 | 1.9 | 1.9 | 1.2 | — | 8.1 |
| 20:56 | 57 | 2.1 | 2.1 | 1.9 | 790.9 | 6.0 |

The mean absolute delay error fell from **113.63 to 1.49 s/vehicle** on the seven bins with comparable delays in both runs. The five newly available bins averaged **17.91 s/vehicle** absolute error. Across all twelve, the revised delay MAE was **8.33 s/vehicle**. A dash indicates less than one completed modeled vehicle. Entries are assigned to their upstream gate-crossing interval and delays to their completion interval. The final bin had only 54 observed completions, and the original model's extremely delayed release drives much of the paired improvement.

Both simulations produced **213.6 entries against 608 observed**, with the same count MAE of 32.87 vehicles per five minutes over all twelve trajectory-supported bins (25.60 on the seven satisfying the original signal threshold). Checking upstream explains part of the shortfall. Boston's westbound through phase had zero known seconds in the last six bins. Immediately upstream of Plaza, modeled westbound completed flow at Palm Springs fell to less than 0.2 vehicles in total over those six bins, despite local through-green service. Increasing local service at Plaza cannot supply those absent upstream arrivals. At 20:41 the revised model still gives 51.8 s/vehicle versus 2.5 recorded. The five originally signal-excluded bins remain outside the original validation score.

The map uses simulated mean density for the selected run in each of the 217 cells. Select the revised or original replay in the signal selector. Selecting a Plaza westbound cell shows the recorded and simulated metrics for its approach. Selecting a time in the comparison table moves the map to that approach. The map coverage is corridor-wide. The revised signal evidence comes solely from Plaza. These results are an offline sensitivity check on one held-out recording.

To reproduce, use a **new** output filename. The builder reads the archived inputs, checks the separate recording fingerprint, November fit, all original Plaza intervals, target counts/delays and the vehicle balance in each run. It writes only a local aggregate.

```sh
study=data/mgctm/validation-20261124-20261208T200100
python3 scripts/build_plaza_gap_study.py "$study" dashboard/static/florida-simulation-plaza-gap.local.json
```
