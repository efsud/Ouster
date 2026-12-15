# Florida SR-436 physical CTM | calibration and separate-recording check

[Open the validation tab](http://127.0.0.1:8773/florida-model-check.html) to select an intersection and direction, inspect all twelve five-minute intervals and download the underlying observations, predictions and errors. The timing editor can load either recording with exactly the same calibrated parameters. The earlier [network and signal timing notes](florida-signal-simulation.md) describe the base simulation.

## Two recordings, two roles

| Role | Recorded hour, America/New_York | What the hour supplies |
|---|---|---|
| Calibration | November 24, 2026, 13:16:39.120–14:16:39.120 | Network configuration, movement proportions, effective capacity fit and training targets |
| Separate check | December 8, 2026, 20:01:00–21:01:00 | New signal polls, external demand and comparison observations |

The December hour was archived from the rolling product together with its contemporaneous phase polls and same-hour track snapshot. Both hours use the existing receipt-time series with burst arrivals spread in time (`receipt_debursted`). A model bin begins at the exact start of its recording and lasts 300 seconds. This preserves alignment with the source KPI bins. Frame receipt and poll coverage establish local support. Neither clock synchronization across devices nor the physical gate positions have been independently surveyed.

## What the CTM computes

Seven signal locations span about 1.32 km from Cranes Roost in the west to Boston Avenue in the east. The simulation tracks through, left-turn and right-turn vehicle mass at one-second intervals on 217 finite-storage cells. It uses existing directional lane counts, available turn-lane tags and the November movement proportions. From west to east, the signal stations along the model centerline are 0, 212, 421, 629, 835, 1,029 and 1,315 m. The final 60 m of each approach contains the KPI measurement segment. A dedicated movement group is used when lane information supports it. Shared lanes carry the remaining movements. Geometry is approximate.

For a cell of length L, n vehicles, N spaces, free speed v, backward wave speed w and capacity Q, sending flow is min(v n/L, Q). Receiving flow is min(Q, w (N−n)/L). A movement can discharge on its assigned green if the receiving cell has space. Competing inflows share the available receiving flow proportionally. The model conserves vehicles, including queues waiting outside the network. Unknown signal intervals close the movement. Renaissance Drive and Plaza Entrance retain assumed phase-to-movement assignments on both dates. Other assignments depend on the available site and session records. The ten-minute initialization uses first-bin demand and the local cycle template before measured replay starts.

Each recording supplies observed **eastbound entries at Cranes Roost** and **westbound entries at Boston** as five-minute boundary demand. These counts receive no prediction credit. Side-street arrival rates use each recording's observed, classified hourly movement totals spread uniformly across that hour, with November turning proportions. Between signals, modeled traffic comes from preceding cells. Unmeasured driveway inflow and outflow are set to zero. Counts pool the SDK vehicle classes used by the existing traffic KPI. This replay measures performance conditional on the observed external demand and signals.

Only one parameter was fitted, the effective per-lane arterial capacity. Free speed and jam density (0.145 vehicle/m/lane) stay fixed. For each trial capacity q in vehicles/second/lane, w = q / (0.145 − q/v). The original diagram and a grid of 1,300 to 2,300 vehicles/hour/lane in steps of 50 were evaluated on November alone. Each candidate must retain all training bins scored by the original diagram. The objective weights count MAE and delay MAE equally after dividing each by its original November MAE. The selected value, **2,300 vehicles/hour/lane**, is the upper edge of the grid. It is an effective fit conditional on the signal and demand assumptions. The December replay keeps this parameter and all November movement proportions fixed.

## Matching the observations to the model

- **Entry count** is the number of vehicles crossing the upstream gate 70 m before the intersection reference, binned by entry time. The model integrates flow across that same modeled boundary.
- **Delay** uses only trips observed crossing both the 70 m and 10 m gates in order. For each trip subtract the 60 m free-flow travel time from its measured traversal time, then take the mean by the downstream crossing time. The CTM passes entering mass and accumulated age between cells, carries journeys over bin boundaries and averages excess travel time over completed mass. This is approach-segment delay in seconds per vehicle.
- **Observation support** requires at least 240 seconds of frame coverage and 240 seconds of known through signal in the bin. At least half of observed downstream crossings must also have an upstream crossing on the same intact trajectory. This is a screen for partial visibility. It does not certify every lane. An observed zero without independent gate visibility is withheld. Delay also requires 15 completed observed traversals. A bin with less than one modeled vehicle completed has undefined reported mean delay and is flagged. Raw predicted and reference counts, modeled completions, sample sizes and exclusions remain visible.
- **Signed error** is modeled minus recorded. Positive delay error means the model predicted more delay. The tables summarize absolute errors, with equal weight per scored approach and interval. Observed-only tracks are primary. The matched-track sensitivity changes only the reference values while keeping the fit and observation-support screen fixed. Adding inferred trajectories cannot establish their identities.

## What transferred to December

| Metric | November original → fitted | December original → fitted | December signed bias | December coverage |
|---|---:|---:|---:|---|
| Entry count, vehicles/5 min | 48.2 → 48.7 | 43.1 → 43.2 | −25.7 | 83 of 144 internal approach-bins |
| Mean delay, s/vehicle | 20.0 → 16.8 | 33.0 → 31.6 | +30.2 | 84 of 168 approach-bins |

Of 94 December intervals with adequate delay observations, ten produced less than one completed modeled vehicle. These are missed service that the delay MAE cannot represent. Among scored bins, the fitted model still undercounts entries and substantially overpredicts delay. In the reconstruction-inclusive sensitivity, December count MAE is 45.1 vehicles/5 min and delay MAE is 29.8 seconds/vehicle.

| December intersection | EB count | EB delay | WB count | WB delay |
|---|---:|---:|---:|---:|
| Cranes Roost | Boundary | 21.7 (12) | 80.3 (12) | 6.2 (12) |
| Hattaway Dr | 12.2 (12) | 8.9 (12) | 43.3 (1) | 0.4 (1) |
| Renaissance Dr | 34.2 (11) | 35.2 (10) | — | — |
| Essex Ave | 45.2 (10) | 76.7 (8) | 66.1 (10) | 8.9 (7) |
| Plaza Entrance | 28.5 (7) | 41.1 (7) | 25.6 (7) | 113.6 (7) |
| Palm Springs Dr | 44.9 (12) | 12.8 (8) | 26.4 (1) | — |
| Boston Ave | — | — | Boundary | — |

Entries show MAE with the number of scored intervals in parentheses. A dash means no scored intervals. At Hattaway eastbound from 20:01 to 20:06, 109 recorded entries compared with 119.0 modeled entries (+10.0 vehicles). The 97 completed observed trips averaged 1.6 seconds of delay versus 3.6 seconds in the CTM (+2.0 seconds/vehicle). At Plaza westbound the 113.6-second mean absolute delay error appears over seven bins. Hattaway westbound has only one scored delay bin, so its small error tells us little about the rest of the hour.

The ending December external backlog was about 531 vehicles. Numerical conservation held within 3 × 10⁻⁹ vehicles on both dates. This checks bookkeeping. It gives no independent evidence for the assumed service, midblock demand or physical queue sizes. One evening check does not establish peak-hour performance or justify selecting a field signal plan.

## Reproduce locally

The matched recording packets, phase and KPI inputs, frozen model, report and CSV for this study are stored under `data/mgctm/validation-20261124-20261208T200100/`. The local dashboard loads `dashboard/static/florida-simulation-validation.local.json`. Raw recordings and date-specific replay products stay local. Independent runs use fresh output filenames to preserve the original.

```sh
study=data/mgctm/validation-20261124-20261208T200100
out=$(mktemp -d)
node scripts/calibrate_florida_ctm.cjs fit "$study/nov24-ctm.json" "$out/model.json"
node scripts/calibrate_florida_ctm.cjs check "$out/model.json" "$study/nov24-ctm.json" "$study/check-ctm.json" "$out/report.json"
node scripts/calibrate_florida_ctm.cjs csv "$out/report.json" "$out/errors.csv"
node dashboard/tests/test_florida_ctm_validation.js "$study/nov24-ctm.json" "$study/check-ctm.json" "$out/report.json"
```

To prepare another hour, run `node scripts/prepare_florida_ctm_recording.cjs SNAPSHOT KPI SIMULATION_INPUT OUTPUT` with three products for the exact same hour. The packer checks the archive's observed fragment total, supported gate counts, completed trips and delay against the recorded tracks. The check command verifies the November input fingerprint and requires a later local date. The local report contains both dated input fingerprints and the trial grid.
