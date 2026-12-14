# Does the count gap persist over the same number of minutes?

[Compare Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#equalWindows) · [Inspect Essex westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=3&metric=visibility#equalWindows) · [Review the original timing screens](florida-gate-peak-storage.md)

**At Boston westbound, the downstream excess recurs in separate ten-minute windows in both November 13 peaks.** On November 24 only one ten-minute window survived the timing checks. No uninterrupted 15-minute window was available there. Comparing the three full-period totals would give the November 24 result too much weight.

[A test of a fixed percentage adjustment](florida-gate-proportion.md) found no common entry factor across all three periods on any of the 14 approaches under the assumed storage limits. The analysis leaves the counts unchanged.

## What the two gates counted at Boston

Each row below is the largest ten-minute downstream excess remaining in that recording after applying the additional edge exclusions. The table illustrates how the arithmetic works. Choosing the largest discrepancy deliberately emphasizes extreme cases. The map also shows the median over all eligible starts.

| Local window in America/New_York | 70 m upstream | 10 m upstream | Difference | Minimum beyond storage |
|---|---:|---:|---:|---:|
| Nov 13, 08:35–08:45 | 302 | 372 | 70 | 26.5 |
| Nov 13, 16:30–16:40 | 331 | 439 | 108 | 64.5 |
| Nov 24, 13:46:39–13:56:39 | 288 | 335 | 47 | 3.5 |

The 60 m segment can store 43.5 vehicle equivalents under the frozen assumptions. Even if it starts full and ends empty in the afternoon example, 439 − 331 − 43.5 = **64.5** remains. This combines side traffic, geometry, differences in detection, identity changes and potential errors in the assumed capacity. The result cannot tell us how many vehicles to add to an input.

During the morning peak, five of 13 eligible starts showed excess. Three of those windows can be chosen without overlap. In the afternoon, seven of 14 starts showed excess and five can be chosen without overlap. On November 24 the preceding and following gaps leave just the one usable ten-minute window. All three conclusions about the number of disjoint positive windows also hold under the original timing screen.

## Why duration matters

In a single five-minute interval at Boston, each peak has just one excess beyond storage under the additional exclusions. A more sustained difference appears when two adjacent bins must share the same stock of vehicles. Treating every bin as a fresh start could supply the entire 43.5 vehicles twice.

At Essex westbound, at least **four morning, four afternoon and three November 24** nonoverlapping ten-minute windows have a downstream excess under the extra exclusions. At Hattaway eastbound, the morning has no excess in any usable ten-minute window. The small morning discrepancy over longer blocks is sensitive to how interruptions are treated.

The following counts use the extra exclusions. Each cell compares the maximum number of nonoverlapping ten-minute windows showing a downstream excess with the maximum number of nonoverlapping windows available. These two selections can use different starts. They describe the available evidence, without implying independent trials or an estimated error probability.

| Direction | Nov 13, 07–09 | Nov 13, 16–18 | Nov 24, 13:16:39–14:16:39 |
|---|---:|---:|---:|
| Cranes Roost EB | 0 of 7 | 1 of 7 | 0 of 1 |
| Hattaway Dr EB | 0 of 5 | 3 of 9 | 1 of 1 |
| Renaissance Dr EB | 6 of 6 | 8 of 8 | 2 of 2 |
| Essex Ave EB | 1 of 5 | 4 of 4 | 3 of 3 |
| Plaza Entrance EB | 0 of 7 | 6 of 9 | 0 of 3 |
| Palm Springs Dr EB | 2 of 6 | 3 of 6 | 1 of 3 |
| Boston Ave EB | 7 of 7 | 8 of 8 | 1 of 1 |
| Cranes Roost WB | 0 of 7 | 0 of 7 | 0 of 1 |
| Hattaway Dr WB | 5 of 5 | 9 of 9 | 1 of 1 |
| Renaissance Dr WB | 5 of 6 | 2 of 8 | 2 of 2 |
| Essex Ave WB | 4 of 5 | 4 of 4 | 3 of 3 |
| Plaza Entrance WB | 7 of 7 | 8 of 9 | 3 of 3 |
| Palm Springs Dr WB | 2 of 6 | 1 of 6 | 1 of 3 |
| Boston Ave WB | 3 of 7 | 5 of 8 | 1 of 1 |

For ten minutes, eight directions had the opportunity to show two separate excesses in **each** of the three periods. Four did so under both timing screens, namely both directions at Renaissance and westbound at Essex and Plaza Entrance. For 15 minutes, six directions had that opportunity and three met it, both directions at Essex and westbound at Plaza Entrance. The repeated Plaza westbound result spans all three window lengths. This does not verify the cause.

## How to check a different case

1. Select a site and direction on the November gate map. Use the checkbox above the comparison to remove the first and final bins and the bin preceding each November 13 sensor break. Receipt thresholds remain 3 seconds on November 13 and 1.5 on November 24. The recordings differ in traffic, timing quality and opportunities for observing a long discrepancy.
2. Choose five, ten or fifteen minutes, then the upstream or downstream side. The gate inputs are the archived all-movement adjacent-frame counts on the same mapped road strip. Turns are included. Each retained block yields every fully contained start at five-minute spacing. Omitted bins always break continuity.
3. Let cumulative downstream minus upstream crossings start at zero. With only changes in vehicle stock, the capacity required to explain a window equals its highest cumulative value minus its lowest. The map shows the maximum required capacity across starts. The minimum discrepancy on each side uses the original [finite storage calculation](florida-gate-storage.md) and retains reversals even when the end-to-end net difference vanishes.
4. To count nonoverlapping windows, keep the earliest ending one, discard starts that would overlap it and repeat. Apply this separately to each sign and all eligible starts. Never sum costs from overlapping windows. A missing result means there was no uninterrupted block of that length.

Run `python scripts/sr436_gate_windows.py` on the verified local November aggregates, then `python scripts/sr436_gate_checks.py` to package the optional map extension. The protected local CSVs contain 252 combinations and 2,446 candidate starts, including both timing screens. The tests check independent enumeration of the bounds, all usable starts and the nonoverlapping counts. No new frames, tracks, phases or model trials entered this comparison. The original comparison CSV and scores remain unchanged.
