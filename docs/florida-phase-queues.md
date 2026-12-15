# When SR-436 delay and queue errors move in opposite directions

[Inspect the November 24 case at Cranes Roost](http://127.0.0.1:8773/florida-phase-study.html?date=nov&metric=queue&site=0&dir=westbound&bin=2#queues) · [Compare December 8 westbound](http://127.0.0.1:8773/florida-phase-study.html?date=dec8&metric=queue&site=3&dir=westbound&bin=10#queues) · [Review the paired signal study](florida-phase-recovery.md)

**Westbound queue error increased on both dates.** All seven westbound intervals in which the model's queue estimate changed had a recorded queue p95 of zero. Their recorded average delays were positive. This makes the measurement of short, slow and disconnected queues a priority before using queue length to select timing.

The original two CTM replays use identical demands, turning proportions, geometry and physics within each date. The trial recovers explicit phase reports. This check uses only their saved paired outputs. No schedule, calibration parameter, measurement or score changed. November 24 is the development recording. December 8 is a previously reviewed comparison. The separate revised Boston demand experiment has no corresponding westbound queue measurements and is excluded.

## One five-minute interval explains the November westbound increase

At Cranes Roost westbound on November 24, starting at 13:21:39 local time, the observed delay covered 74 completed traversals. The reference count covers entries in that interval. The two measures can involve different vehicles.

| Quantity | Recorded | Retained CTM | Trial CTM | Change in absolute error |
| --- | ---: | ---: | ---: | ---: |
| Entries, vehicles | 152 | 12.81 | 113.69 | −100.88 |
| Delay, s/vehicle | 3.96 | 88.07 | 21.04 | −67.03 |
| Queue p95, m | 0 | 20 | 60 | +40 |

The phase clock at Cranes Roost stayed fixed. All additional November reports came from Renaissance. The trial delivered much more simulated traffic to Cranes Roost and completed 94.65 modeled traversals there, up from 7.13. A longer peak queue can coincide with lower average time lost by vehicles that finish the segment. Neither replay measures a change in actual road conditions.

The other 26 scored westbound queue estimates stayed fixed. The single 40 m increase divided by 27 pairs adds **1.48 m** to the westbound mean absolute error (MAE). Eastbound changes offset part of it. Of the 59 corridor pairs, four errors fell, four rose and 51 stayed fixed. The corridor difference was +0.33 m.

## Compare identical observations

Each row in the underlying data is one intersection, direction and five-minute interval. There are 84 possible intervals per direction. Queue scoring requires the original reference eligibility, all 300 seconds of coverage, an applicable gate and both model estimates. Palm Springs westbound has no comparable queue reference. The table uses the original queue score in the third column. The last three columns restrict both metrics to the intersection of their paired samples. Changes are trial minus retained MAE, computed before rounding. A negative value means lower error.

| Recording and scope | Queue pairs | Queue MAE, m | Both scored | Queue change on both, m | Delay change on both, s/vehicle |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nov 24 corridor | 59 | 37.41 → 37.74 | 59 | +0.33 | −6.63 |
| Nov 24 eastbound | 32 | 46.29 → 45.66 | 32 | −0.63 | −10.67 |
| Nov 24 westbound | 27 | 26.88 → 28.36 | 27 | +1.48 | −1.85 |
| Dec 8 corridor | 62 | 28.28 → 24.56 | 60 | −2.84 | −12.22 |
| Dec 8 eastbound | 38 | 38.32 → 30.70 | 36 | −6.38 | −20.74 |
| Dec 8 westbound | 24 | 12.38 → 14.84 | 24 | +2.46 | +0.56 |

On December 8, two Essex eastbound intervals, 10 and 11, have queue scores but lack a retained model delay. Counting those intervals improves the corridor queue comparison from −2.84 to −3.72 m. For the original delay comparison 98 November and 94 December intervals qualify, including many that do not have queue scores. The original eastbound and westbound count MAEs also reproduce on their own fixed sets, with boundary demands excluded.

The signed queue error is simulated minus recorded. Its corridor average was +32.49 → +32.83 m in November and +25.14 → +20.61 m in December. Even the lower errors leave substantial overprediction against this proxy.

## What zero and 60 m mean

- The [trajectory calculation](../scripts/florida_hour_kpis.cjs) samples distances upstream of the stop gate once per second. It requires a usable speed no greater than 2.5 m/s, excludes known turns and skips gaps over three seconds in observed points. The first vehicle must be within 12 m of the gate and consecutive distances at most 12 m apart. A broken line stops the calculation. Frame coverage alone cannot establish that every slow vehicle was tracked or had a usable speed.
- The [physical model](../dashboard/static/florida-simulation-engine.js) uses three shared 20 m cells on each arterial approach. Starting at the stop gate, it adds cells as long as each has more vehicles than its critical occupancy, capacity times cell length divided by free speed. This definition can count congestion above the recorded slow-speed threshold. Both queue measures stop at 60 m. A capped value cannot resolve any farther upstream extent.
- Both series use the same percentile interpolation. With 300 ordered samples the 95th percentile is 95% of sample 285 plus 5% of sample 286, counting from one. Up to 14 positive seconds can still give a zero. Fifteen seconds at 20 m and 285 at zero give 1 m. Delay instead averages elapsed time in the segment less free-flow time over completed traversals, including vehicles that never stopped.

The recorded p95 was zero in 50 of 59 November intervals and 44 of 62 December intervals. All those intervals had positive recorded mean delay, averaging 10.97 and 8.42 s/vehicle respectively when weighted equally by interval. The model p95 reached 60 m in 23 → 22 November pairs and 21 → 11 December pairs. The recorded p95 never reached 60 m on these masks. The saved aggregates cannot separate real short queues from problems with speed availability, geometry, track continuity or the proxy definitions.

## How sensitive is the conclusion to the recorded tail?

For each paired row, hold both predictions fixed. For a possible reference length x, calculate

`g(x) = |trial − x| − |retained − x|`.

Move the same x for both comparisons by at most 12 m from the recorded p95 and keep it within [0, 60] m. The function is monotone or constant, so evaluating the two endpoints gives its exact minimum and maximum. Allow the reference of each interval to vary independently. Average the minima and the maxima separately. The 12 m scale comes from the connectivity rule. It supplies an illustrative stress test only. Actual position error, missing tracks and censoring may behave differently.

| Change in queue MAE, m | Corridor | Eastbound | Westbound |
| --- | ---: | ---: | ---: |
| Nov 24 | −0.07 to +0.44 | −1.38 to −0.44 | +1.48 throughout |
| Dec 8 | −5.84 to −2.59 | −8.61 to −5.78 | −1.46 to +2.46 |

The November corridor sign can reverse. The December overall decrease persists in this exercise, while the westbound sign can reverse. These are deterministic bounds under an assumed perturbation. They do not quantify statistical confidence, validate the reference or establish a safe signal plan.

## Reproduce the check

Use the existing local study export and two retained comparisons. The [audit](../scripts/sr436_phase_queues.cjs) verifies the candidate lock, three-cell geometry, row identity and timing, eligibility, signed errors, scores and contribution of the changed rows. It prints a local JSON report and never calls the simulator.

```sh
node scripts/sr436_phase_queues.cjs
node --test dashboard/tests/test_phase_queues.js
```

On the phase recovery page, select the original November or December recording and **Queue p95**. Expand **Why can delay improve while the queue error grows?** below the chart. Select a time in the list of changed predictions to inspect that approach on the map. The full-hour comparison stays fixed as the map moves. The excluded intervals remain available below it.
