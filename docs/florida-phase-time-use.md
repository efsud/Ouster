# When and where did simulated time change?

[Open the whole hour at Hattaway](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=1&metric=delay&bin=0#sourceQueues) · [Inspect the five minutes containing the end of the gap](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=2&metric=delay&bin=3#sourceQueues) · [Check Boston eastbound](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=6&metric=delay&bin=0#sourceQueues)

**Both directions of SR-436 accumulated less time in the model with the recovered Renaissance reports.** The minimum reductions were 32.92 vehicle-hours eastbound and 17.36 westbound, including the outside queues at the two arterial entrances. **The combined side-street result is uncertain.** The limits allow either an increase of up to 38.83 vehicle-hours or a decrease of up to 125.02.

The two November 24 replays used the same revised Boston input, other arrivals and signal settings. This checks the effects of recovering partial reports during the first 620 seconds. No one changed a signal schedule. These are simulated time totals. They do not measure the field effect of a timing change.

## What the map shows

Open **See side-street delay and queues separately** and select an intersection, direction and time. The location table includes time on modeled roads and waiting to enter. The sentence below it compares the selected main approach and local side streets. Positive time saved means less time with recovered reports. The figures count vehicles wherever they were during the interval, including vehicles that did not complete their trips.

| Location | Before recovery | With reports | Time saved |
|---|---:|---:|---:|
| SR-436 eastbound | 158.50 to 188.69 | 105.85 to 125.58 | 32.92 to 82.83 |
| SR-436 westbound | 103.63 to 107.23 | 82.67 to 86.27 | 17.36 to 24.55 |
| Side streets | 587.81 to 674.79 | 549.77 to 626.64 | −38.83 to 125.02 |
| Entire network | 849.95 to 970.70 | 738.31 to 838.49 | 11.47 to 232.39 |

A vehicle-hour can represent 60 vehicles spending one extra minute each. It includes moving and stopped time. A traffic increase can raise the total even if some vehicles travel more quickly. It is distinct from delay error in seconds per completed vehicle.

## When did the difference appear?

Times use America/New_York. The first ten minutes end 20 seconds before the original gap ends at 13:26:59. The next five-minute interval contains both the last 20 seconds of the gap and 280 seconds after it. We cannot attribute all of that interval to a missing indication.

| Time window | Eastbound saved | Westbound saved | Side streets saved | Network saved |
|---|---:|---:|---:|---:|
| 13:16:39–13:26:39 | 8.25 to 12.05 | 7.37 to 9.17 | −13.28 to 19.07 | 2.35 to 40.27 |
| 13:16:39–13:36:39 | 36.44 to 56.68 | 19.73 to 22.02 | −21.12 to 46.33 | 35.06 to 125.02 |
| 13:36:39–14:16:39 | −3.52 to 26.15 | −2.37 to 2.54 | −40.94 to 99.91 | −46.82 to 128.59 |

The network accumulated at least 35.06 fewer vehicle-hours during the first 20 minutes. The direction of the remaining 40-minute change is unclear. An early decrease larger than the minimum for the full hour is compatible with uncertainty later. The lower endpoints of separate intervals need not occur in the same queue history.

### All twelve intervals

| Five minutes | Eastbound saved | Westbound saved | Side streets saved | Network saved |
|---|---:|---:|---:|---:|
| 13:16:39–13:21:39 | 0.12 to 1.88 | −0.30 to 0.31 | −4.63 to 5.76 | −4.80 to 7.94 |
| 13:21:39–13:26:39 | 8.12 to 10.17 | 7.67 to 8.86 | −8.65 to 13.31 | 7.14 to 32.34 |
| 13:26:39–13:31:39 | 12.89 to 22.93 | 11.59 to 11.98 | −3.89 to 13.81 | 20.59 to 48.71 |
| 13:31:39–13:36:39 | 15.29 to 21.71 | 0.77 to 0.88 | −3.96 to 13.46 | 12.10 to 36.04 |
| 13:36:39–13:41:39 | 8.03 to 9.78 | −0.36 to 0.45 | −9.18 to 17.17 | −1.50 to 27.39 |
| 13:41:39–13:46:39 | 0.78 to 4.01 | −0.73 to 0.80 | −7.98 to 14.45 | −7.92 to 19.25 |
| 13:46:39–13:51:39 | −3.23 to 3.25 | −0.26 to 0.26 | −5.06 to 12.04 | −8.53 to 15.54 |
| 13:51:39–13:56:39 | −2.16 to 2.17 | −0.16 to 0.16 | −8.20 to 15.47 | −10.51 to 17.79 |
| 13:56:39–14:01:39 | −2.74 to 2.74 | −0.22 to 0.22 | −6.75 to 13.88 | −9.70 to 16.82 |
| 14:01:39–14:06:39 | −1.63 to 1.63 | −0.41 to 0.41 | −3.82 to 10.82 | −5.85 to 12.85 |
| 14:06:39–14:11:39 | −1.19 to 1.19 | −0.13 to 0.13 | −4.06 to 11.48 | −5.37 to 12.79 |
| 14:11:39–14:16:39 | −1.41 to 1.41 | −0.15 to 0.15 | −8.07 to 15.03 | −9.62 to 16.58 |

## Which intersections deserve attention?

For each site, add its side-street road cells and outside demand queues. Each interval below is the whole-hour saving in vehicle-hours. At Renaissance only the approach from the north is modeled.

| Side approaches at | Time saved | Interpretation |
|---|---:|---|
| Cranes Roost | −6.22 to 16.75 | Uncertain |
| Hattaway Dr | 7.22 to 38.98 | Less time |
| Renaissance Dr | 2.83 to 8.55 | Less time |
| Essex Ave | 3.57 to 13.71 | Less time |
| Plaza Entrance | −11.76 to 12.06 | Uncertain |
| Palm Springs Dr | −18.32 to 18.32 | Uncertain |
| Boston Ave | −16.18 to 16.68 | Uncertain |

Hattaway's combined result includes a clear reduction from the north and an uncertain result from the south. The two Essex side approaches both show less time. These statements depend on the modeled demand mix and assumed movement phases.

**Boston eastbound is a useful counterexample.** Time on its approach and upstream link rose from 17.34 to 17.47 vehicle-hours, an increase of about 0.14 using unrounded values. The CTM counted 222.72 versus 393.02 entries to the final segment in the first 15 minutes, but 1,682.66 versus 1,689.26 over the whole hour. Volume and arrival timing both matter. Weak two-gate visibility left no paired delay scores for that approach. Its simulated time change cannot establish a change in actual delay.

## Accounting and independent checks

1. Multiply each cell's five-minute average density by its lane count and length in kilometres, then divide by 12 to convert to vehicle-hours. Assign the cell to its receiving approach, including the road leading to it. The 217 cells belong to 14 arterial approaches and 13 side approaches. A turning vehicle's time belongs to its current location.
2. Add outside waiting at Cranes Roost eastbound, Boston westbound and each of the 13 modeled side approaches exactly once. Use the [first-cell and service limits](florida-phase-head.md). For each source the selected interval and its complement must fit its hour. Intersect its own interval with the whole-hour range minus the complementary interval. This can tighten bounds without choosing a particular queue history.
3. For each location subtract the upper limit with recovered reports from the lower limit before recovery to bound the minimum saving. Reverse the endpoints for the maximum. Round limits outward after combining components. A range including zero leaves the direction unresolved.
4. The [independent Python check](../dashboard/tests/test_phase_time_use.py) rebuilds the mesh from the frozen model, then allocates each origin's hourly waiting time across its twelve bins in two opposite orders. It agrees on all 4,836 location and replay combinations across 78 consecutive windows, 27 approaches and four aggregate groups. [JavaScript tests](../dashboard/tests/test_phase_time_use.js) enumerate small feasible histories and check the signs, missing sources and inconsistent densities.

The [map calculation](../dashboard/static/florida-phase-time-use.js) and [offline audit](../scripts/sr436_phase_time_use.cjs) use archived aggregates. Run `node scripts/sr436_phase_time_use.cjs` after the first-cell audit to reproduce the local `nov-time-use.json`. No new observed values, CTM trials, scores or control recommendations enter this check.
