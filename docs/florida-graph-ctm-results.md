# Can a graph model improve SR-436 delay estimates?

**Keep the timed physical CTM.** On November 24 the graph pilot reduced average absolute delay error by 0.295 s per vehicle. Eastbound count error rose by 0.216 vehicles per five minutes. Westbound count error also rose by 0.000032. Either increase exceeds the predeclared tolerance. Both comparisons used the same observation masks.

Open the local [eastbound delay map at Palm Springs](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=eastbound&metric=delay&site=5&bin=0#overview) or [westbound delay at Plaza](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=westbound&metric=delay&site=4&bin=0#overview). Select a site, direction, metric and five-minute period to see observations and signed errors. A positive signed error means the model predicted too much. The two CSV downloads retain masked intervals and diagnostic details. The dashboard needs the local November archive and the local pilot export.

## What changed inside the model?

The [frozen protocol](florida-graph-ctm-protocol.md) uses six shared weights to learn from occupancy messages between neighboring cells. The original CTM determines total flow that can move each second. The graph adjusts the mix of through, left and right traffic within that flow on selected shared approaches when some movements have green and others have red. It may shift up to a quarter of the smaller of movable red flow and available green movement capacity. It cannot create signal observations or directly adjust stop-line discharge.

- The 217 cells formed 220 directed neighbor pairs. Sixteen internal links on eight approaches qualified for adjustment. Over the hour the mix changed in 3,379 link-seconds, redistributing 83.08 vehicle-equivalents in total. A vehicle can contribute on more than one link.
- Zero weights reproduced the archived timed control. The pilot preserved arrivals and the phase clock. Maximum imbalance including exterior queues stayed below 3.1 × 10⁻⁹ vehicles. Maximum change in total accepted flow during an individual adjustment was below 3 × 10⁻¹⁶ vehicles.
- Training used 105 evaluations. None of the nine selection candidates met all requirements. The map shows the lowest training objective for diagnosis only. The choice was sealed before later bins and the model carried its state continuously across blocks.

## Where did the errors change?

Each entry shows mean absolute error (MAE) for **timed CTM → graph pilot**. Parentheses give the number of comparable site–direction–interval observations. Delay is measured over the final 60 m on each eligible approach. The pooled result gives each eligible interval equal weight. A vehicle traversing the corridor can contribute at several approaches.

| November 24 block | Delay, s/vehicle | Eastbound entries, vehicles/5 min | Westbound entries, vehicles/5 min |
|---|---:|---:|---:|
| Training, bins 1–4 | 10.255 → 10.136 (35) | 28.783 → 28.773 (12) | 30.539586 → 30.539667 (15) |
| Validation, bins 5–6 | 12.718 → 12.552 (17) | 16.607 → 16.610 (6) | 20.799 → 20.799 (9) |
| Final diagnostic, bins 7–12 | 11.606 → 11.165 (57) | 15.366 → 15.804 (18) | 22.230128 → 22.230145 (28) |
| Full hour | 11.346 → 11.051 (109) | 20.045 → 20.261 (36) | 24.379443 → 24.379476 (52) |

Across 109 paired delay errors, 49 improved, 26 worsened and 34 were unchanged within 10⁻⁸. Eastbound delay MAE fell from 13.618 to 12.958 across 48 pairs. Westbound fell from 9.558 to 9.550 across 61. The first bin starts at 13:16:39.120 America/New_York. Full-hour averages include training. Earlier calibration and demand assumptions already used this recording. These splits provide a chronological diagnostic only.

| Site, west to east | EB count | WB count | EB delay | WB delay |
|---|---:|---:|---:|---:|
| Cranes Roost | Input | 38.28 → 38.28 | 26.89 → 25.04 | 10.36 → 10.36 |
| Hattaway Dr | 24.44 → 24.44 | — | 7.31 → 7.14 | — |
| Renaissance Dr | — | 17.43 → 17.43 | — | 1.76 → 1.76 |
| Essex Ave | — | 19.57 → 19.57 | — | 5.91 → 5.86 |
| Plaza Entrance | 16.77 → 17.14 | 31.55 → 31.55 | 5.85 → 5.80 | 3.12 → 3.12 |
| Palm Springs Dr | 18.92 → 19.21 | 15.13 → 15.13 | 14.42 → 13.85 | 17.40 → 17.40 |
| Boston Ave | — | Input | — | 16.57 → 16.57 |

“Input” marks arterial boundary demands excluded from count scores. A dash means no eligible pair. Site values are rounded to two decimals. The decision uses full precision.

**Why check five-minute counts?** At Plaza eastbound, the two simulated hourly entry totals differed by just 0.07 vehicles. In [bin 10](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=eastbound&metric=count&site=4&bin=10#overview), 120 entries were recorded. Predictions rose from 138.08 to 141.77. In [bin 11](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=eastbound&metric=count&site=4&bin=11#overview), 135 were recorded and predictions fell from 117.32 to 113.75. The hourly sum hides these larger errors in opposite directions.

## Would repeating the previous observation work?

Persistence uses only the immediately preceding eligible five-minute measurement at that location and direction. All columns in each row use exactly the same subset. The benchmark skips the first interval and gaps.

| Full-hour common sample | Pairs | Timed CTM | Graph pilot | Persistence |
|---|---:|---:|---:|---:|
| Delay, s/vehicle | 94 | 11.784 | 11.452 | **6.435** |
| EB entries, vehicles/5 min | 33 | **17.624** | 17.867 | 29.758 |
| WB entries, vehicles/5 min | 44 | **22.48552** | 22.48553 | 32.795 |

The same pattern held over the final 30 minutes. For the 53 comparable delay observations the MAEs were 11.877, 11.403 and 6.457. A recent observation is a strong short-term delay benchmark. Persistence cannot estimate the effect of a new signal schedule.

## Side streets and next steps

Both runs produced 170.27 s per completed side-street vehicle, 52.97 m mean congested length along the last 60 m of the through paths and 876.04 vehicle-equivalents still awaiting admission at the end. These are simulated values on 13 side approaches. Completed delay omits much of the wait for unserved vehicles. The absent Renaissance south approach, constant side arrivals and missing phase reports limit conclusions. A scheduling study needs to account for exterior waiting and terminal stock separately.

No December run, field verification or change of the deployed model followed this experiment. The rejected graph fit should stay out of the signal controller study.

## Reproduction

The study uses the frozen November inputs and the solver at commit `01d9f29`. With an empty private output folder, the sequence is `node scripts/sr436_graph_study.cjs freeze`, then the same command ending in `train`, `validate` and `diagnostic`, in order. The stages refuse to overwrite a sealed result. On an existing completed run, use only the export and checks below.

```sh
node scripts/sr436_graph_export.cjs
node --test dashboard/tests/test_graph_study.js dashboard/tests/test_graph_pilot_map.js
python -B -m unittest dashboard.tests.test_graph_study dashboard.tests.test_graph_pilot_map
```

Keep input packets, fitted parameters, checksums, per-bin exports and case details local.
