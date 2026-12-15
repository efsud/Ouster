# Could missed detections explain the delay discrepancy at Plaza?

[Inspect a period without local timing flags](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=8#plazaCoverage) · [Inspect 13:31](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4#plazaCoverage) · [Check the full hour](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#plazaCoverage)

**Missed detections alone cannot account for the timing difference in the November 24 replay.** Even if any simulated traffic can go undetected, the model often has too few vehicles available precisely when traffic was recorded. At one point the recording shows 12 completions. The simulation released 2.02 vehicle equivalents during a wider interval. Even with perfect discharge at Plaza, its opening stocks and upstream releases could supply only 2.43.

The earlier [arrival check](florida-plaza-arrival-limits.md) rescaled each five-minute entry profile to the CTM count to isolate timing. This check keeps the original observations. We allow the observed vehicles to be any subset of the simulated traffic. A successful comparison would only establish that the amounts could fit. The clock, gate locations, labels and individual vehicle identities remain unverified.

The [Palm Springs access check](florida-palm-turn.md) examines whether a missed right turn could supply the extra traffic and shows where a vehicle could exit between Plaza’s two gates.

## A short example from each half of the hour

Both examples use the original five-second blocks. Give each observed event another five seconds on each side of its own block. The model can use a different time adjustment for every event. This is more permissive than one clock correction shared by all events. Times are in America/New_York on November 24, 2026.

| Downstream observation | 13:31:39–13:32:39 | 13:53:59–13:54:14 |
| --- | ---: | ---: |
| Recorded complete paths crossing the 10 m gate | 42 | 12 |
| Allowed simulation interval | 13:31:34–13:32:44 | 13:53:54–13:54:19 |
| Assumed Plaza phase 2 indicating green | 70 of 70 s | 25 of 25 s |
| Timed CTM service in allowed interval | 24.576 | 2.023 |
| Already inside the 60 m section | 1.855 | 1.585 |
| Already between Palm Springs and the 70 m gate | 3.895 | 0.098 |
| New Palm releases that could reach the gate in time | 18.876 | 0.752 |
| Maximum supply with these opening stocks | 24.626 | 2.434 |
| Plaza clock or delivery flag | Adjusted time | None logged |

The maximum is the sum of the last three supply components using unrounded values. All traffic present at the start can leave, even if waiting in a distant cell. New arrivals from Palm Springs need at least seven one-second transfers to reach the entry gate and three more to complete the approach. Count both through traffic and side-street turns released early enough. This calculation ignores any further waiting. In the second example the recorded Palm phase 2 also shows green through all 15 seconds when a new release could have arrived in time.

**Why timing upstream matters.** In the second example the full 25 seconds of releases plus opening inventory would supply 19.82 vehicles if travel took no time. Most of that traffic entered the link too late. In the first example even instant travel only gives 24.63. Neither comparison establishes the actual queue, the timing at an installed stop line, or which signal setting would help. A changed signal earlier could also change the opening inventories.

The largest shortfall in one full-hour set of disjoint conflicts was at 13:46:34–13:46:59. The 22 measured completions face only 0.22 simulated service. The expanded window crosses a delivery correction, and three upstream seconds have missing phase reports. The dashboard keeps the warning visible. These examples were selected after looking at the data and are illustrative.

## How much recorded traffic cannot fit?

The 70 m gate saw **1,073 entries**. The 10 m comparison uses **929 continuous 60 m traversals** grouped by completion. We test each gate independently, without connecting detections or assuming every recorded entry has a downstream observation. The full simulation has 1,416.92 admissions and 1,437.20 departures including warm-up traffic.

Each number below is the minimum recorded volume left without corresponding modeled flow, in vehicle equivalents. Smaller is better. Fractions arise because the CTM moves divisible amounts. The columns use different constraints and cannot be added.

| Extra time either side | Entries, timed CTM | Entries, flexible timing | Completions, timed CTM | Completions, green capacity alone |
| --- | ---: | ---: | ---: | ---: |
| 0 s | 455.95 | 382.17 | 375.66 | 19.00 |
| 1 s | 413.39 | 365.04 | 329.30 | 17.00 |
| 2 s | 380.93 | 348.03 | 295.87 | 14.00 |
| 5 s | 314.50 | 279.28 | 233.03 | 12.00 |
| 10 s | 223.28 | 198.01 | 135.77 | 8.00 |
| 15 s | 160.59 | 140.62 | 80.16 | 3.00 |
| 30 s | 59.79 | 51.06 | 21.95 | 0.00 |
| 60 s | 14.01 | 13.39 | 12.44 | 0.00 |

- **Flexible timing** retains actual simulated five-minute admission totals, Palm Springs supply bounds and Plaza exits. It gives arrivals as much freedom as the [relaxed cumulative limits](florida-plaza-arrival-limits.md) allow. At ±5 seconds, at least 279.28 / 1,073 or 26.0% still cannot fit. Relaxing five-minute totals while keeping the hour total produces the same rounded result. Keeping only the Palm supply and five-minute totals leaves 67.27. Keeping only the Plaza exit constraints and five-minute totals leaves 108.71. A single arrival history must satisfy both at once. The costs of imposing the two constraints cannot be added.
- **Green capacity alone** assumes enough traffic for the full shared capacity of 3.19444 vehicles per second whenever either of the modeled phases 2 or 5 indicates green. It ignores queues, movement mix and downstream blocking. It counts capacity only once per second. The calculation adds no green indications and makes no assertion about actual red during reporting gaps. The 12 unsupported completions at ±5 seconds are a lower limit under this reported-green rule. The difference from 233.03 does not measure the benefit of a new signal plan.
- **Wide tolerances blur separate traffic pulses.** At ±60 seconds the first and last intervals account for the remaining full-hour conflicts. Restricting observations to the ten interior intervals yields zero in all four columns. That does not verify alignment. The extra time is a sensitivity test. No observed time has been edited and no tolerance has been selected for the CTM.

### Does it persist later or when there are no timing flags?

Each row allows only the indicated observations to compete for simulated volume in the full hour. A block near an interval boundary may use neighboring capacity within the allowed range. The exact row optima can share that capacity, so they do not necessarily sum to the joint optimum. The eligibility filter in this table refers to the original **delay** mask.

| Observation group at ±5 s | Upstream entries | Unexplained with flexible arrivals | Completed paths | Unexplained with timed service |
| --- | ---: | ---: | ---: | ---: |
| First 30 minutes | 550 | 160.39 | 468 | 122.95 |
| Later 30 minutes | 523 | 118.87 | 461 | 110.07 |
| Eight delay intervals | 736 | 205.32 | 647 | 180.35 |
| Three delay intervals without timing flags | 195 | 40.44 | 180 | 43.86 |
| Ten interior intervals | 908 | 221.00 | 795 | 189.98 |

Finally, retain only completions whose **entire 15-second allowance** lies within the selected periods and the assumed Plaza through green. During the three unflagged intervals this leaves 157 events. At least **40.17** of them still lack corresponding timed service. Across the hour the result is 186.59 of 835. An absent flag cannot establish synchronization. Both measurement quality and upstream demand remain plausible explanations.

## How the limits were checked

Use the original completed paths and entries, with no estimates added. Group j covers seconds [5j, 5j + 5). With tolerance d, it may use simulated volume during [5j − d, 5j + 5 + d), clipped to the recorded hour. A simulated unit can explain at most one unit of observed volume per gate.

1. **Construct an assignment.** Step forward, using available simulated flow for the earliest expiring observation first. When admission timing is flexible, respect the lower and upper cumulative limits L and U and the one-second capacity Q. Fill any required minimum with unobserved traffic. The realized assignment gives an upper bound on unexplained volume.
2. **Prove a lower bound independently.** A consecutive group of observations can only use simulation steps within a window [a,b). At most min(U[b] − L[a], Q × (b − a)) units can lie in that window. Any demand above this limit is necessarily unexplained. Use dynamic programming to select disjoint groups of observations maximizing the sum of these shortfalls. Their allowed simulation windows may overlap because each shortfall applies to a separate set of observations.
3. **Require equality.** For each group endpoint, compare skipping it with every possible last group. Two running maxima evaluate the two capacity expressions. Recompute each winning shortfall from the original counts. The program refuses to report an exact limit unless its sum and the feasible assignment agree within 0.0000001 vehicle equivalents. This certifies the totals for the specified relaxation. Many assignments can attain the same result.
4. **Cross-check.** Tests compare 1,000 constructed examples with exhaustive interval searches and 80 with a separate linear program. The LP tracks cumulative simulated, assigned and retained observation volumes with release and expiration inequalities. It also agrees within 0.00001 on all seven full-hour comparisons at 0, 5 and 30 seconds of extra tolerance.

Under **Can arrivals from Palm Springs explain the time spent at Plaza?**, expand **Could missed detections explain the difference?** in the timed November view. The five-second setting shows a conflict example when one exists. **Export unscaled checks** saves 18 selections × 8 tolerances, including the two half hours, all individual intervals, signal-only capacity, one-sided limits, timing flags and exclusions. The examples are a subset of recorded events and never represent an identity match. All original physical and adjusted scores remain unchanged.

```sh
.venv-deepctm/bin/python -B scripts/sr436_plaza_coverage.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_coverage
node --test dashboard/tests/test_plaza_coverage.js
```
