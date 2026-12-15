# Plaza discharge replay checks

[Experiment protocol](florida-plaza-discharge.md) · [Westbound arrival and release timing](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay#plazaRelease) · [Earlier observations](florida-plaza-hattaway.md)

## Read the comparison on the map

[Open the November trials](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&date=nov&dir=westbound&site=4&metric=delay&ramp=2) on the local dashboard. The map opens on the 6.84 s trial selected during the first half of the hour. Either duration can be inspected in both directions. The date stays on November 24. Neither trial replaced the timed CTM.

- **Read the map** by selecting any of the seven sites and a five-minute interval. The error labels compare the timed model with the trial. The small text gives the recording. The cell layer switches separately between their physical densities. Count inputs at Boston westbound and Cranes Roost eastbound are supplied demand. The model may hold some of that demand in an external queue.
- **Compare [Plaza’s delay](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&date=nov&dir=westbound&metric=delay&site=4&bin=8&ramp=2#detail)** with [Essex just before](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&date=nov&dir=westbound&metric=count&site=3&bin=6&ramp=2#overview) and [after the half hour](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&date=nov&dir=westbound&metric=count&site=3&bin=7&ramp=2#overview). The chart dots are observations. Gray diamonds show the earlier empirical adjustment only where applied. Shading marks excluded intervals. Expand the queue and coverage table for the two signal clocks and the linked tracks behind each inclusion decision.
- **Export both trials** to obtain 336 rows from 2 durations × 7 intersections × 2 directions × 12 time intervals. Each row has a UTC timestamp and a local time in America/New_York. Signed error equals model minus observation. The change column subtracts baseline absolute error from trial absolute error. Negative changes are improvements. Blank error fields mean no paired score. The separate estimate column carries the original timed value where the adjustment flag is false. The download includes each duration's raw predictions even when excluded. Never add the two scenarios together.

## Decision from November 24

**Keep the timed physical baseline.** Both ramps reduced Plaza westbound and corridor delay MAE. Both increased westbound five-minute count MAE. Eastbound count error stayed unchanged to numerical precision. The longer ramp made the better early fit, but failed on the later half of the hour. Under the [predeclared decision rule](florida-plaza-discharge.md), neither ramp advanced to the separate December recording.

Each count error is in vehicles per five minutes and each delay error in seconds per vehicle. The same 52 westbound count, 36 eastbound count and 109 delay intervals were scored throughout the full hour. Eight delay intervals were at Plaza westbound.

| November comparison | WB count MAE | EB count MAE | Corridor delay MAE | Plaza WB delay MAE |
| --- | ---: | ---: | ---: | ---: |
| Timed physical baseline | 24.37944 | 20.04523 | 11.34593 | 3.12235 |
| 3.42 s ramp | 24.38137 | 20.04523 | 11.33907 | 3.04336 |
| 6.84 s ramp | 24.41436 | 20.04523 | 11.33216 | 2.96805 |
| Separate empirical adjustment | 24.37944 | 20.04523 | 11.23308 | 1.58476 |

The empirical adjustment uses November delay observations directly. Its result on this same hour measures fit. It does not change traffic flow, predict queue response to new signal timings or compete in the physical selection. The ramp changes sending flow and propagates through the connected cells.

### What changed at the half-hour mark

Both candidates stopped at the end of interval 6. The code saved the input fingerprints, early scores, supported records, decision and fingerprints of both early output snapshots before either could advance. It then continued from the same stocks, reservoirs, signal history and in-progress traversal times. The whole November recording informed the hypothesis. This split checks consistency over time within development data.

| 6.84 s ramp versus timed baseline | WB counts | EB counts | Corridor delay | Plaza WB delay |
| --- | ---: | ---: | ---: | ---: |
| First half | 26.887 → 26.887 | 24.725 → 24.725 | 11.0603 → 11.0595 | 3.400 → 3.318 |
| Second half | 22.230 → 22.295 | 15.366 → 15.366 | 11.6065 → 11.5809 | 2.844 → 2.618 |

At **Essex westbound**, the longer ramp moved 1.8154 modeled vehicle equivalents across the 13:46:39 Eastern interval boundary. This explains the full increase in westbound MAE to rounding.

| Interval start | Recorded entries | Baseline | 6.84 s ramp | Original count eligibility |
| --- | ---: | ---: | ---: | --- |
| 13:41:39 | 100 | 111.29 | 109.47 | Excluded, 81/165 visible at both gates |
| 13:46:39 | 120 | 172.77 | 174.58 | Included, 89/174 visible at both gates |

The same volume reached Essex over the two intervals combined. The first interval fell below the fixed 50% visibility requirement. Only the second interval contributed to scoring. The added error was 1.8154 / 52 = 0.03491 vehicles per five minutes. The shorter ramp moved 0.10035 across this boundary and increased MAE by 0.00193. Neither increase met the count safeguard. Removing the troublesome interval or rounding the two errors before comparison would give a misleading result.

At Plaza, the longer ramp lowered absolute delay error by 0.74 s/vehicle in the interval starting at 13:51:39. It raised error by 0.44 in the incomplete-report interval at 13:41:39. The tendency to serve simulated vehicles too early varies by cycle. Across all ten ways to omit a contiguous 15-minute block without refitting, the longer ramp lowered corridor delay MAE by 0.0044–0.0196 and Plaza delay MAE by 0.083–0.303. It met all requirements for only two omissions. These overlapping comparisons do not establish statistical significance.

The longer ramp activated eight times and limited phase 2 offers in 49 one-second steps. The model retained all unsent traffic. Both scenarios conserved network volume to within 4 × 10⁻⁹ vehicles, retained the original phase sequence, and finished with the same external queue total as the baseline. These are properties of the model. They cannot verify the actual discharge capacity or the causes of incomplete tracks.

## The disabled rule reproduces the physical baseline

The separate one-second solver in `scripts/sr436_plaza_discharge.cjs` consumes the archived network, signal replay and Boston input profile. It receives no measured internal arrivals or delay targets. The physical comparison starts with the timed replay. The per-vehicle Plaza correction remains a separate comparator.

The November 24 control used zero ramp duration. Its 168 main-road approach records matched the original timed replay across entries, completed mass, total delay and mean delay. Maximum absolute difference across those fields was below 1.1 × 10⁻¹¹. All 2,604 five-minute cell densities agreed within 8 × 10⁻¹³ vehicles/km/lane. At Plaza, 720 five-second bins agreed with the previously saved entry flows, exits, completions, total delay, phase states and mean queue lengths.

The conservation check includes vehicles waiting outside the network. Initial stock of 427.923 vehicles plus 6,100 arrivals minus 5,375.050 exits left 1,152.872 vehicles at the end, including 889.668 in external queues. Totals here are rounded. The maximum absolute residual before rounding was below 3.1 × 10⁻⁹ vehicles. Source backlogs are distinct from the modeled through queue, which counts consecutive congested cells within the final 60 m working upstream from the stop cell. Neither measure verifies an actual field queue.

The solver tracks the mass crossing the 70 m interface and the accumulated vehicle-seconds carried by that mass. The 10 m interface records completions and elapsed time. Starting stock inside the segment may leave without a recorded-hour entry and is excluded from completion delay. Conservation checks follow both the tagged mass and its accumulated time. No vehicle identities are reconstructed.

## Two signal coverage measures

The first control check exposed a difference between coverage for **scoring** and coverage for **replay**. The original scoring exclusions use the frozen archive. The running model already uses [additional archived phase reports](florida-phase-recovery.md). Only six November approach intervals differ. All are at Renaissance, where the phase assignment remains assumed.

| Interval start in America/New_York | Eastbound phase 6, original → replay (s) | Westbound phase 2, original → replay (s) |
| --- | ---: | ---: |
| 13:16:39 | 0 → 70 | 0 → 78 |
| 13:21:39 | 0 → 274 | 0 → 300 |
| 13:26:39 | 280 → 296 | 280 → 296 |

For example, the second interval still fails the original 240-second signal requirement even though the replay uses 300 known seconds westbound. All comparisons retain the original mask. The verifier checks each saved indication at all eight phase IDs, counts known seconds separately in each clock and verifies the sequence of simulated states. Unknown reports break the history required for a discharge ramp. Simulation inputs and gate definitions remain unchanged.

## Reproduction

Use the project root and the archived private November inputs described in the [timing checks](florida-plaza-hattaway.md). Only aggregate model results and source hashes are stored locally.

```sh
node --test dashboard/tests/test_plaza_discharge.js dashboard/tests/test_discharge_metrics.js
node scripts/sr436_discharge_baseline.cjs
node scripts/sr436_discharge_study.cjs
node scripts/sr436_discharge_map.cjs
node --test dashboard/tests/test_discharge_map.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_discharge_study dashboard.tests.test_discharge_export
```

When the locked outputs already exist, only the map command and tests are needed. The map builder checks the saved decision, all support masks, results and prior adjustment before writing the local dashboard file. The download test recomputes every row from the archive and both saved runs.

The baseline command verifies only the disabled rule. It reuses a saved result when its input hashes still match. The November study command locks the choice before the second half and reads the existing result on subsequent calls. The Python tests independently rebuild the masks, comparisons, omission results and boundary effect from the saved files. Synthetic tests cover known and unknown signal histories, phase-specific scaling before receiving limits, preservation of delayed stock, the half-hour boundary, late input changes and independent flow comparisons. These are implementation checks. They do not demonstrate an improvement in traffic predictions.
