# Why did westbound delay change at Plaza with the same five-minute count?

[Open the Plaza comparison](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=4&bin=3#plazaFlow) · [Check arrival timing at Essex](florida-phase-carry.md) · [Review the earlier Essex restriction](florida-phase-supply.md)

**The CTM moved roughly the same amount of traffic at different times.** In the five minutes starting at 13:26:39 on November 24, the two replays both counted 161.36 vehicle equivalents entering the Plaza measurement segment. With additional signal reports at Renaissance, the average delay at Plaza fell from 21.60 to 1.21 seconds per completed vehicle. The recording gave 2.67 seconds. The entry count still exceeded the recorded count by 53.36.

Both replays used the revised Boston demand of 1,437 westbound entries. Only the available Renaissance signal information changed. The Plaza westbound assignment to phase 2 is an assumption. These times use America/New_York.

| Plaza westbound, 13:26:39–13:31:39 | Recorded reference | Before recovery | With reports |
|---|---:|---:|---:|
| Entries at 70 m | 108 | 161.36 | 161.36 |
| Completed trips used for delay | 89 | 159.12 | 159.12 |
| Mean delay, s/vehicle | 2.67 | 21.60 | 1.21 |
| Signed delay error, s/vehicle | — | +18.93 | −1.46 |
| 95th percentile queue, m | Unavailable | 60 | 20 |
| All movements admitted into the link toward Essex | Unavailable | 153.02 | 153.02 |

The 70 m entry count, completed trips and inflow to Essex refer to different boundaries and movements. A queue of 60 m reaches the end of the reported segment. No comparable mapped queue was available for this approach.

## The critical thirty seconds

The 620-second Renaissance gap ended at 13:26:59. In each of the next 30 simulated seconds before recovery the eight upstream cells of the Essex approach were at least 99% full **in aggregate**. This does not require every cell to be 99% full. The table gives the first receiving cell all available space on the entire link to obtain a conservative upper bound.

| Ten seconds starting | Admitted before | Upper limit before | Admitted with reports | Minimum seconds with greater receiving flow available |
|---|---:|---:|---:|---:|
| 13:26:59 | 0.27561 | 0.27845 | 17.91177 | 7 |
| 13:27:09 | 0.00627 | 0.00712 | 17.80517 | 7 |
| 13:27:19 | 0.00026 | 0.14469 | 8.83406 | 4 |
| **Total** | **0.28215** | **0.43026** | **44.55100** | **18** |

Upper limits are rounded up and totals use unrounded values. Even if the first cell had all available storage, the original replay could not have accepted the later replay's 44.55 vehicle equivalents during this half-minute. The saved totals do not reveal the original requests for each second. They cannot identify 18 seconds of actual blocking or 44 individual missing vehicles.

The 12 ten-second blocks with different inflows span 13:26:49–13:28:49. Over that span phase 2 was green throughout in both replays. The other two modeled movements entering the link use phases 7 and 8. Phase 7 was unknown for 120 seconds. Phase 8 was unknown for 21 seconds and red for the remainder. During the selected 30 seconds phase 8 was red. Unknowns remain unknown in the observations and receive no simulated service. Thus all modeled changes during these blocks came from the westbound through movement. Real side turns cannot be ruled out.

## Two independent calculations

**Receiving capacity.** Let C be the first cell's capacity per second, L its length, w its backward wave speed and V(t) its available space. The receiving rate is the lesser of C and wV(t) / L. If S is storage for the eight link cells together and A their mean occupancy fraction over ten seconds, the sum of all first-cell vacancies cannot exceed 10 S (1 − A).

- The block can receive at most 10 S (1 − A) w / L, capped at 10 C. A second at or above 99% link occupancy can receive at most 0.01 S w / L, also capped at C.
- Call this upper limit U for the original block and the flow actually admitted after recovery F. A second of increased receiving capacity can contribute at most C to the excess. The number of such seconds must therefore be at least the ceiling of max(0, F − U) / C.
- Sum the three disjoint lower bounds. A separate optimization assigned stocks to all eight cells each second. It maximized the original receiving flow, then minimized the number of seconds needed for the additional flow using binary indicators. All 12 changed blocks agreed with the analytic limits. The optimization relaxes within-block dynamics. It cannot recover the exact seconds of blockage.

**Time in the Plaza segment.** Multiply each of the three 20 m cells' mean density in vehicles/km/lane by 0.02 km, five lanes and 300 seconds. Sum the results to measure vehicle-seconds present in the segment. Independently, multiply the number of modeled completions by mean delay and add their free travel time of 60 / 17.8816 seconds each.

| Time measure, vehicle-seconds | Before recovery | With reports | Reduction |
|---|---:|---:|---:|
| Time present from cell densities | 3,974.82 | 731.19 | 3,243.62 |
| Total travel time of trips completing in the interval | 3,970.15 | 726.53 | 3,243.62 |
| Delay of those completed trips | 3,436.25 | 192.62 | 3,243.62 |

Presence and completed-trip travel time differ by 4.66 vehicle-seconds in each replay because the interval and completed-trip accounting use different boundaries. Those residuals happen to cancel here, and both runs have the same number of completions. That explains the matching reductions. Do not assume these measures are interchangeable for other intervals. Agreement checks the internal accounting of a model. It cannot establish whether the model reproduced the actual traffic.

[Do the same time reductions agree across all seven intersections?](florida-phase-accounting.md) The corridor check includes seven intervals where mean delay fell while the delay summed over completed trips rose.

## Reproduction

Run `node scripts/sr436_phase_plaza.cjs` after the [joint Essex check](florida-phase-carry.md). The [dashboard code](../dashboard/static/florida-phase-plaza.js) reads the existing local aggregate files. [JavaScript tests](../dashboard/tests/test_phase_plaza.js) check 1,500 synthetic cases and the archived comparison. The [independent optimization](../dashboard/tests/test_phase_plaza.py) uses SciPy. No new CTM run, schedule change, fitted demand or revision of the study scores was needed.
