# Where Plaza westbound traffic spends time

[Zoom to the middle cell](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&cellId=133#overview) · [Compare the three cells](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#plazaCells) · [Inspect 13:51:39](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=8#plazaCells)

**The largest shortfall was 50 to 30 m upstream of Plaza.** On November 24, the 929 fully observed paths spent 2,712 vehicle-seconds in that 20 m section. The timed CTM put only 1,870 vehicle-seconds there across all simulated traffic. The gap remains when restricted to paths provisionally classified as through traffic. Both halves of the hour show the same pattern.

A vehicle-second means one vehicle present for one second. These are totals for a section. The published mean delay errors still use the original 60 m journeys and the original eight scored intervals.

[Can earlier arrivals from Palm Springs close the gap?](florida-plaza-arrival-limits.md) In the five minutes starting at 13:31:39, the full 60 m section was short by at least 391 vehicle-seconds. With the same Palm Springs releases and Plaza exits, even the most favorable time of arrival leaves at least 189 vehicle-seconds unexplained.

## Compare the same pavement

The model divides the 60 m between the two observation gates into three 20 m cells of five shared lanes each. Westbound traffic enters the upstream cell first. The map draws west on the left. The signal location, road geometry and lane use remain approximate.

| Distance upstream | Recorded time, 929 complete paths | Of that, 911 classified through | Timed CTM, all traffic | Observed minimum above CTM |
| --- | ---: | ---: | ---: | ---: |
| 70 to 50 m | 1,930.06 | 1,901.65 | 1,584.50 | 345.56 |
| 50 to 30 m | 2,712.36 | 2,678.79 | 1,869.78 | 842.58 |
| 30 to 10 m | 2,691.66 | 2,595.93 | 5,391.42 | Inconclusive |

If the two sources describe exactly the same crossings and spatial gates, a subset of observed paths should take up no more time in a cell than the entire population. A discrepancy can come from the simulation, different traffic populations, tracking changes, gate placement or timing. The final cell contains more simulated time than the observed subset. Missing paths could account for some or all of that difference. The table cannot establish how much the actual queue extended upstream or how long it lasted.

The existing [order check](florida-plaza-tag-bounds.md) shows that reallocating time among unchanged simulated entries and completions cannot remove more than 5.61% of the full-hour Plaza delay error. This spatial comparison points to a discrepancy in where the simulated traffic accumulates time.

[Why does the simulated queue rarely reach the upstream cell?](florida-plaza-flow-balance.md) During the five minutes starting at 13:31:39, even the smallest receiving supply in the final cell exceeded the largest possible offer from the middle cell. The model let traffic traverse the middle cell without restriction throughout that period.

## Does a clock problem or crossing a five-minute boundary explain it?

All times below are on November 24, 2026 in America/New_York. The last two rows are the two contiguous periods with eligible delay observations and no logged delivery pause, delivery correction window or sensor-time step flag. No flag does not verify absolute clock synchronization.

| Middle cell window | Completed paths | Contained groups only | Observed minimum | Timed CTM | Shortfall per completed path |
| --- | ---: | ---: | ---: | ---: | ---: |
| 13:16:39–13:46:39 | 468 | 1,194.29 | 1,194.29 | 908.95 | 0.610 s |
| 13:46:39–14:16:39 | 461 | 1,334.02 | 1,382.52 | 960.83 | 0.915 s |
| 13:51:39–14:01:39 | 130 | 489.38 | 538.47 | 287.33 | 1.932 s |
| 14:06:39–14:11:39 | 50 | 99.63 | 136.13 | 99.94 | 0.724 s |

The first three rows exceed the model even after dropping every subgroup that might cross the start of the window. The last row needs the additional information about partial crossings. For the full hour the gap is 0.907 seconds per completed path. That is the average overstatement needed to remove the middle-cell shortfall by changing measured durations alone, holding sample membership, model output and time windows fixed. It is not an estimate of clock error.

### How to reproduce the arithmetic

1. **Observed fragments.** Keep the same sampled, unestimated local fragment through all four gates. Restore each cell's elapsed time by adding n × 20 / 17.8816 to the saved sum of delays for n paths. Negative delays stay in the sum. All 929 observations started and ended during the hour. The full-hour recorded total is exact for these archived gate durations. It excludes traffic lacking a complete 60 m path.
2. **Simulated occupancy.** Multiply five-minute mean density in vehicles/km/lane by 0.020 km, five lanes and 300 seconds. This includes initial stock and unfinished traffic. Check the final cell against the sum of 300 individual simulated stocks, and check the three-cell change against the [vehicle-time balance](florida-plaza-vehicle-time.md).
3. **Shorter windows.** Keep completions in the window. Some of those paths started earlier. A group entirely contained in the window contributes its full measured time. For the remaining groups, subtract an upper bound on time that could fall before the window and keep at least zero. This also omits vehicles that finished after the window. Combining two neighboring windows can recover time that was inseparable in either window alone.
4. **No double counting.** Calculate each limit separately under the complete partitions by movement, signal state, their joint labels, earlier and later state lookups, transitions and exit state. Within each partition the groups are disjoint. Use the largest valid lower bound per cell and completion bin. Never add totals across partitions. The partial green-age partition is excluded.

For step 3 let k be the number of paths crossing a five-minute boundary, E the group's sum of positive delay beyond ten seconds, L = 10 + 60 / 17.8816 and a the seconds from the window start to the beginning of the completion bin. For k = 0 or a window starting at the recording origin, all measured time belongs to the window. Otherwise the following bounds the amount of cell time that might lie outside it.

    k × max(0, L − a) + max(0, E − max(0, a − L))

Each crossing can contribute at most L seconds plus its excess to the whole journey. A path must spend at least a seconds inside the window before any of its time can lie before the start. If a exceeds L, the excess must first cover that difference at least once. The bound applies separately to any one cell. It can be conservative.

## What the existing scenarios change

| Saved simulation | Upstream time | Middle time | Near-signal time |
| --- | ---: | ---: | ---: |
| Timed CTM | 1,584.50 | 1,869.78 | 5,391.42 |
| Yellow-only control | 1,584.50 | 1,869.78 | 5,391.42 |
| [Assumed green continuity](http://127.0.0.1:8773/florida-westbound.html?mode=clock&assumption=continuous&date=nov&dir=westbound&site=4&metric=delay&bin=0&layer=after#plazaCells) | 1,584.50 | 1,869.72 | 4,771.51 |
| [3.42 s release](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&ramp=1&date=nov&dir=westbound&site=4&metric=delay&bin=0&layer=after#plazaCells) | 1,584.86 | 1,903.77 | 5,514.94 |
| [6.84 s release](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&ramp=2&date=nov&dir=westbound&site=4&metric=delay&bin=0&layer=after#plazaCells) | 1,585.01 | 1,936.45 | 5,631.87 |

The assumed green changes time almost entirely in the cell nearest the signal. Both release ramps increase time in the middle cell, but even the larger result is 776 vehicle-seconds below the observed subset. None passed the original selection checks. The empirical delay adjustment never changes physical density. This analysis uses November aggregates alone and leaves all scenarios, exclusions and scores intact.

## Map and verification

Choose **Compare Plaza cells** on the Westbound CTM map in the November local study or either timing trial. Select a cell, a map label or an outlined road section. **Fit corridor** returns to the seven sites. The panel follows the selected interval and physical density layer. Expand the timing details to see each measured delay, original exclusions, and the separate bounds for the timed model.

**Export cell checks** saves 1,170 aggregate rows covering 78 contiguous windows, three cells and five saved physical cases. The 60 m timing columns appear only for individual five-minute windows of the baseline and repeat for each of its three cells. Overlapping windows and scenarios must not be summed.

```sh
python -B scripts/sr436_plaza_cells.py
python -B -m unittest dashboard.tests.test_plaza_cells
node --test dashboard/tests/test_plaza_cells.js
```

The checker needs the existing local November archives. It verifies source hashes, cell geometry and both prior studies. Tests include 700 random fragment sets clipped to known time windows, every split of every window, all exported rows, marker selection and return to the whole corridor. These checks verify arithmetic and software behavior only.
