# The 31-second gap at Plaza Entrance

[Inspect the six gaps on the November map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay&bin=6#plazaRecovery) · [Compare arrivals and waits](florida-plaza-hattaway.md) · [Physical discharge trials](florida-plaza-discharge-results.md)

**Most of the modeled travel time came after reports resumed.** On November 24, phase 2 disappeared at 13:43:49 and returned red at 13:44:20. For the traffic that entered the last 60 m during this gap and finished in the same five-minute interval, average CTM travel time was 97.63 seconds. About 26.27 seconds elapsed from entry to the return of reports, then 71.36 seconds from that timestamp to completion. Subtract 3.355 seconds at the 40 mph reference speed to get **94.28 seconds of modeled delay per vehicle in this group**.

The whole interval starting at 13:41:39 had a much smaller mean delay. The timed CTM gave **9.77 s/vehicle** and the 75 observed traversals averaged **3.86**. Vehicles entering during the gap accounted for 465.59 vehicle-seconds / 110.72 completed vehicle equivalents, or **4.21 s/vehicle** of the modeled mean. The 465.59 also represents 95.4% of modeled delay for vehicles entering on an unknown indication across the eight scored intervals. Neither fraction establishes how much error a different signal input would remove.

## What the recording establishes

Both gates are upstream of the signal. A continuous measured traversal crosses the first gate at 70 m and the second at 10 m. Phase 2 is the assumed westbound through phase. Times use America/New_York and retain the recording’s five-minute boundaries.

| Local time | What is available |
| --- | --- |
| 13:43:49 | A missing phase 2 report follows a reported green. |
| During the next 31 s | 13 continuous measured tracks crossed both gates. The CTM completed zero traversals. |
| 13:44:20 | Phase 2 reports resume at red and stay red for 70 seconds. |
| 13:44:54 | Simulated phase 5 releases a small amount of turning traffic. |
| 13:45:30 | The simulated phase 2 movement starts releasing traffic. |

The 13 measured traversals averaged **3.32 s over 60 m**. All were labeled through by the tracking pipeline. None had an observed sample at or below 2.5 m/s within that distance. This is evidence of passage upstream. Actual indications and crossing of the physical stop line during the gap remain unverified. No signal relationship or state changed in this check.

### Why the same 13 tracks must have reached both gates inside the gap

Equal totals at two gates alone would be insufficient. This check uses existing counts of continuous traversals and a travel-time limit on that specific group.

1. Thirteen continuous traversals that finished in this interval entered during an unknown phase. None entered in an earlier five-minute interval. This is the only gap within the interval.
2. Every one of those traversals had at most 10 seconds of measured delay. Even the last possible entrant would therefore finish less than 13.356 seconds after reporting resumed.
3. The 10 m data contain **no completed traversal** in the five-second buckets covering that possible late-exit period. The bounds force all 13 to finish while the clock was unknown. Looking up the phase one second earlier or later throughout the calculation gives 12 or 13 such traversals. These sensitivity checks do not synchronize the clocks.

## Can the model account for the time?

Track mass first seen at the 70 m interface during the hour. At step *t*, let *N* be this mass in the segment before new flow, *I* the entering mass and *C* the completing mass. The next stock is *N + I − C*. Each second adds the opening stock to accumulated vehicle-seconds. On exit, subtract that step’s delay-seconds plus *C × 60 / 17.8816*. Opening traffic from warm-up can leave without an observed-hour entry and stays outside this calculation.

For the entire November hour, integrating tagged stock gives 8,609.731505 vehicle-seconds. Completed trips account for 8,609.729861 and remaining tags carry 0.001644. The audit also compares stock with all 720 saved five-second segment snapshots and with the original five-minute completion and delay sums.

For the 31-second gap the model admitted 4.938803 vehicle equivalents. The same interval recorded 4.938647 completions with unknown phase at entry. Earlier such arrivals still in the segment totaled less than 10⁻¹² at the interval start. We allow for that stock and for the small fraction still in the segment at the end.

- To bound the time before reporting resumed, assign the minimum required completed mass to the latest possible arrivals, then to the earliest, allowing a fractional final second’s flow. Use the step timestamp differences between entry, return of reports and exit. The post-return interval includes the first recovered clock step. Subtract the resulting 26.2675–26.2680 s from the bounded total traversal time. The post-return mean lies between **71.3625 and 71.3631 s**.
- A second lower bound uses exit flow alone. Assign as many early completions as possible to this group, including any separately controlled turns. Even then, the mean time after reports resumed must be at least **70.04 s**. Only 0.0551 vehicle equivalents or fewer finished before the phase 2 release. At least **98.88%** of the group finished at or after that release. The calculation does not identify each vehicle’s movement.
- A separate linear program checks that eligible fractional entries and exits can produce the completed mass and total vehicle-seconds simultaneously. It also bounds the possible mean exit time without using the time total. These are numerical consistency checks on the recorded simulation.

## The other missing periods

The six visible portions total 71 seconds. There was zero simulated service on phases 2 and 5 during each portion. The start and end of the hour censor the first and last gap. Observations here count **completions during the gap**, regardless of entry time. The optional CSV also reports upstream entries separately.

| Visible gap start | Seconds | Measured completions | CTM completions | Delay score for containing interval |
| --- | ---: | ---: | ---: | --- |
| 13:16:39 | 6 | 2–4 | 0 | Excluded |
| 13:18:40 | 10 | 4–6 | 0 | Excluded |
| 13:43:49 | 31 | 13 | 0 | Included |
| 13:48:38 | 14 | 0 | 0 | Included |
| 14:03:25 | 5 | 1 | 0 | Excluded |
| 14:16:34 | 5 | 1 | 0 | Excluded |

A five-second bucket fully inside a gap contributes all its completions. A bucket touching either edge can contribute anywhere from zero to its full count. The archived total with unknown phase at exit tightens those bounds. For instance, the first two spells must sum to eight, so their two upper bounds cannot occur together. Missing fields in the CSV mean the hour ended, a gap could not be isolated, or the cohort could not be bounded.

The model’s handling of unavailable reports can miss a discharge opportunity and hold traffic into a long red. The recorded evidence cannot tell us when the real green ended. It also cannot rule out movement assignment, road geometry or clock errors. Treat this as a priority for controller records or an independent synchronized observation. The physical model, all scores, the separate delay adjustment and every original exclusion remain unchanged. The [signal receipt audit](florida-plaza-phase-support.md) explains why even a shared yellow update cannot establish when both greens started.

## Reproduce locally

Use the existing locked November control and archived aggregates. The builder checks their fingerprints and clock, preserves the original outputs and never starts a replay.

```sh
.venv-deepctm/bin/python -B scripts/sr436_plaza_recovery.py
.venv-deepctm/bin/python -B scripts/sr436_plaza_recovery_report.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_recovery
node --test dashboard/tests/test_plaza_recovery.js
```
