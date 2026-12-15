# SR-436 phase recovery and the trips that finish before the hour ends

[Inspect the November opening](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=0&dir=westbound&metric=delay&bin=2#windows) · [Inspect the December close](http://127.0.0.1:8773/florida-phase-study.html?date=dec8&site=3&dir=eastbound&metric=delay&bin=10#windows) · [Original paired study](florida-phase-recovery.md)

**The recovered phases improve overall delay accuracy in both hours, but the westbound result depends on when we look.** Across November 24, westbound count error falls by 0.48 vehicles per five minutes. In the middle 40 minutes it rises by 2.83. Four comparisons in the second five-minute interval explain 54.4% of the net November delay improvement. This limits the case for changing the default model. No signal schedule is recommended.

## Where the error falls

This check reads the saved paired runs using the original demand. November 24 is the development recording and December 8 is a previously reviewed comparison. The [revised Boston experiment](florida-boston-phase-interaction.md) uses a different reference and is separate. The three windows were fixed before this audit. Ten minutes matches the model warm-up duration. The opening window ends 20 seconds before the end of the original 620-second Renaissance gap. All windows come from one continuous replay per arm. Traffic carries through the boundaries.

Each cell shows retained → trial mean absolute error (MAE) with the number of five-minute pairs in parentheses. Delay is measured in seconds per completed vehicle. Entry counts are vehicles per five minutes. Each pair uses the same location, direction, interval and reference in both arms. Each pair has equal weight. The two prescribed boundary demands remain excluded from count scoring. Rows are grouped by elapsed minutes from the actual start, 13:16:39.120 on November 24 and 20:01:00 on December 8, America/New_York.

| Date and minutes | Corridor delay | Westbound delay | Eastbound count | Westbound count |
| --- | ---: | ---: | ---: | ---: |
| Nov 24 · 0–10 | 29.00 → 11.22 (15) | 21.43 → 11.24 (7) | 82.76 → 43.90 (6) | 86.73 → 69.09 (6) |
| Nov 24 · 10–50 | 14.54 → 11.33 (67) | 8.42 → 9.05 (35) | 31.88 → 15.16 (24) | 61.00 → 63.82 (30) |
| Nov 24 · 50–60 | 13.85 → 13.85 (16) | 12.53 → 12.53 (8) | 16.25 → 16.25 (6) | 52.78 → 52.78 (8) |
| Dec 8 · 0–10 | 7.79 → 7.79 (17) | 5.36 → 5.36 (6) | 28.18 → 28.18 (9) | 52.60 → 52.60 (6) |
| Dec 8 · 10–50 | 14.66 → 8.78 (63) | 5.00 → 5.19 (25) | 26.10 → 14.27 (34) | 48.16 → 44.85 (23) |
| Dec 8 · 50–60 | 60.57 → 7.96 (14) | 4.04 → 5.18 (6) | 63.54 → 13.72 (9) | 57.53 → 51.50 (6) |

The opening ten minutes account for **55.4%** of November's net reduction in summed absolute delay error. December's final ten minutes account for **66.5%**. These shares divide the change in the sum of absolute errors over one window by the change over the entire hour. They are unrelated to the proportion of traffic in each window. The same recordings cannot establish how often the improvement will recur. Changes use unrounded values, so the displayed differences may differ by 0.01.

## Why the number of completions matters

The [CTM](../dashboard/static/florida-simulation-engine.js) follows fractions of a vehicle. It records crossings into the final 60 m and tags only the flow entering during the hour. Delay is credited to the interval in which that flow leaves the segment. Each mean divides accumulated delay by completed tagged flow. Fewer than one completed vehicle equivalent leaves simulated delay unavailable. The observed delay screen requires at least 15 completed trajectories plus the original visibility and timing conditions.

In November's second interval the retained simulation had few completions at four approaches. Their errors are absolute delay errors in seconds per vehicle.

| Approach | Recorded completions | Simulated completions | Absolute error |
| --- | ---: | ---: | ---: |
| Cranes Roost WB | 74 | 7.13 → 94.65 | 84.11 → 17.08 |
| Hattaway Dr EB | 95 | 5.41 → 96.96 | 141.42 → 6.30 |
| Plaza Entrance EB | 115 | 12.24 → 164.90 | 7.39 → 1.01 |
| Palm Springs Dr EB | 70 | 8.10 → 136.68 | 60.41 → 7.01 |

Together these four pairs account for 54.4% of the net November delay improvement. They are included in the 55.4% opening share. Requiring at least 15 simulated completions from each arm for a separate sensitivity check leaves 94 of 98 November pairs. Overall delay MAE still falls from 14.23 to 11.89. Westbound MAE rises from 9.41 to 9.77 on 49 pairs. December retains 92 of 94 pairs, with overall MAE falling from 19.17 to 8.43. The check selects on a model outcome, so it cannot replace the original comparison. Count eligibility stays fixed.

Seven further eastbound December intervals have a trial delay where the retained model had less than one completion. These are Renaissance interval 11, Essex 10–11 and Palm Springs 8–11. Together they contain 513 recorded completed traversals. Their mean absolute trial error is 8.89 s/vehicle. All seven remain outside the paired improvement. Neither hour lost a scored delay pair.

## What is still waiting at the end?

The number of tagged vehicles remaining within each measurement segment at a five-minute boundary is the cumulative sum of simulated entries minus completed tagged flow since the start. No tagged vehicles exist at the start, even though the model already contains warm-up traffic. No observed counts are used in this balance.

| Simulated stock at the end, vehicle equivalents | Nov 24 | Dec 8 |
| --- | ---: | ---: |
| Tagged stock in 14 arterial segments | 91.95 → 91.95 | 236.12 → 60.76 |
| All modeled road cells, including tagged stock | 215.74 → 215.74 | 768.18 → 138.55 |
| Waiting outside network sources | 919.54 → 886.17 | 442.39 → 320.61 |
| Of that source backlog, side streets | 905.91 → 872.54 | 442.39 → 320.61 |

These rows overlap and must not be added together. Backlog is demand the model has yet to admit, including any carried over from warm-up. It gives no measured queue length. Unfinished vehicles may have accumulated substantial delay. Their final delays are unknown. The large December difference means each run finishes with a different mix of traffic still inside the network. No final travel time was invented or carried across recordings.

## Verification

The [read-only check](../scripts/sr436_phase_windows.cjs) verifies archived hashes and all 336 published rows. It reconciles the three windows with the original paired counts and delay MAEs, checks every modeled tag balance against segment storage, and checks hourly completions and total delay against each approach's aggregate. Initial vehicles plus external arrivals minus departures must equal the final road stock plus source backlog. All checks passed. This verifies the accounting and leaves the original scores, phase clocks and CTM settings intact. A separate recording with coverage on both sides of the analysis hour would help assess unfinished trips.

```sh
node scripts/sr436_phase_windows.cjs
node --test dashboard/tests/test_phase_windows.js
```

In **Phase recovery**, open **Does the delay improvement last through the hour?** below the coverage table. Select an interval for the corresponding map, time and direction. Selecting any five-minute delay interval also shows simulated completions and the number remaining in that approach's measurement segment.
