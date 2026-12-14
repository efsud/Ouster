# Why the modeled delay at Essex changed

[Open Essex westbound at 13:21:39](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=2) · [Inspect the simulated link and all four comparisons](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=2#flow)

**On November 24, the missing Renaissance phase reports caused the CTM to hold traffic downstream of Essex.** The effect became much larger when the Boston entry measurement increased from 409 to 1,437 westbound vehicles. The higher input alone raised corridor delay error. Using the phase reports that were available in the incomplete snapshots changed this result.

This is a development-hour comparison using the [gate study](florida-directional-gate-audit.md) measurements for all four cases. It does not establish that a different signal timing plan would reduce actual delay. Neither the [earlier phase study](florida-phase-recovery.md) nor the original accuracy results have been replaced.

## Same observations in all four runs

Each row gives mean absolute error over the intersection of the eligible five-minute approach intervals in all four cases. Delay units are seconds per vehicle. Count units are vehicles per five minutes. Boston westbound and Cranes Roost eastbound are external demand and earn no count credit.

| Error | Pairs | Original inputs | Boston demand only | Recovered reports only | Boston + reports |
| --- | ---: | ---: | ---: | ---: | ---: |
| Corridor delay | 109 | 17.61 | 18.46 | 12.27 | 11.66 |
| Eastbound delay | 48 | 22.62 | 22.75 | 13.61 | 13.62 |
| Westbound delay | 61 | 13.67 | 15.08 | 11.21 | 10.11 |
| Eastbound entries | 36 | 37.76 | 38.17 | 20.13 | 20.05 |
| Westbound entries | 52 | 70.28 | 34.28 | 70.96 | 25.42 |

The **Revised Boston input** view holds Boston demand at 1,437 entries and compares the second and fourth result columns. Delay error falls by 6.80 s/vehicle (36.8%), with lower count error in each direction and no lost pairs. Under the original demand and these revised gate references, recovery alone increases westbound entry error from 70.28 to 70.96. The result depends on both inputs.

Omitting the two most conspicuous Essex intervals, delay error still falls from 17.24 to 11.82 across 107 pairs. Omitting the first 15 minutes everywhere gives 13.49 → 11.85 across 84 delay pairs. In that latter check westbound count error changes only from 23.37 to 23.14 across 42 pairs. Much of the apparent westbound improvement comes from early congestion in this hour.

## Follow the first 620 seconds

The recording starts at 13:16:39.120 in America/New_York. The baseline cannot discharge a movement without a reported green. Its westbound through phase at Renaissance was unknown for 620 seconds. Only Renaissance changes in the trial. Within that gap, 1,722 previously unknown phase-seconds across IDs 1, 2, 3, 6 and 8 are supported by the existing decoder. Several phases can contribute at the same second. The assumed westbound through channel, phase 2, gains 225 seconds of green, 14 of yellow and 155 of red. The other 226 seconds remain unknown. All earlier known colors and every other site remain unchanged. No repeated cycles, forecasts or signal timing edits enter these runs.

In the baseline, the westbound link between Essex and Renaissance reached at least 99% of modeled storage for 377 of the 620 seconds. In the trial that number dropped to 97 seconds. The average occupancy over the gap dropped from 68.38% to 29.44%. The display uses ten-second averages of beginning-of-second stocks. The duration above 99% uses the individual seconds. Occupancy here covers the upstream link cells beyond the final 60 m at Renaissance. Selecting Essex itself shows storage **upstream of Essex**, a different road segment.

| Essex WB interval start | Recorded count | CTM count before → after | Recorded delay | CTM delay before → after | CTM completions before → after | Link to Renaissance before → after |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13:21:39 | 88 | 23.25 → 102.98 | 14.81 | 126.10 → 19.97 | 1.55 → 113.45 | 100.0% → 27.1% |
| 13:26:39 | 130 | 219.23 → 139.50 | 9.84 | 65.70 → 9.31 | 245.59 → 132.88 | 23.8% → 4.1% |

Both intervals had complete local through-phase support at Essex. The first modeled delay was particularly unstable because the baseline had only 1.55 simulated completions. Its local queue p95 reaches the 60 m measurement limit in both intervals. The trial gives 40 m in each. There is no matched mapped-strip queue series for westbound traffic, so these are simulated values only. Eastbound queue proxy error changes from 46.71 to 45.49 m across 33 comparable intervals. Side-street values appear separately, with assumed signal assignments. Queues clipped at the 60 m measurement limit cannot reveal the full length of congestion.

The comparison keeps unknown seconds, excludes unsupported bins and never upgrades a phase-to-movement assumption. The first two Renaissance bins remain unscored even after recovery. The link behavior is a modeled response. Independent traffic or controller observations are needed to verify real spillback, phase assignments and demand.

[Check when the modeled receiving cell blocked traffic on green](florida-phase-supply.md). In the second five-minute interval the archived summaries establish at least 14 fewer Essex green seconds with blocking under revised Boston demand. The direction of change over the full 620 seconds remains uncertain.

## Checks and reproduction

The experiment reuses the three archived predictions and runs one additional physical CTM scenario. Both revised-Boston cases use the same 600-second warm-up, geometry, turn mixes, rates and 2,300 vehicles/hour/lane calibrated arterial capacity. A separate calculation uses the same network and signal clock to check the one-second sending and receiving flows. It carries tagged vehicle mass and elapsed time across the 60 m segment. All 217 cell densities in all 12 bins, entry counts, completed mass and delay were checked in both runs. An early implementation of this separate check omitted cell length from receiving flow. The storage bound caught the mistake. The checker now uses backward wave speed divided by cell length, and the original engine and cached trial predictions stayed unchanged.

- For each modeled approach, end stock equals beginning stock plus incoming traffic minus total discharge. Internal gate entries do not enter this equation a second time. During the gap the trial discharges 241.09 modeled vehicles at Renaissance, including those already present. Of these, 238.31 qualify for the within-hour delay cohort.
- Across the full network, external waiting vehicles count toward stock. The largest one-second conservation residual was below 0.000001 vehicle. Numerical agreement checks implementation only.
- The export contains 504 metric rows, including exclusions and model-minus-observation errors. The prior export stays separate. The Boston input comes from the archived November road strip, without adding incomplete raw tracks.

With the existing private November gate and phase archives and dashboard exports in place, run the following from the repository root. The command preserves the cached result on repeat invocation. The December 10 result is outside this experiment.

```sh
node scripts/sr436_boston_phase.cjs
node --test dashboard/tests/test_boston_phase.js
```
