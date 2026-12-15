# Did the downstream cell block westbound traffic on green at Essex?

[Open the five-minute comparison on the map](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=2#supply) · [Review the Boston demand comparison](florida-boston-phase-interaction.md) · [Review the queue definitions](florida-phase-queues.md)

**Yes, in the November 24 model with revised Boston demand.** From 13:21:39 to 13:26:39 the simulated westbound through movement at Essex had 139 seconds of green in both runs. The cell leading to Renaissance held back some through traffic in all 139 seconds before the additional Renaissance phase reports were used. After recovery the saved results allow between 0 and 125 seconds of such blocking. That is a reduction of **at least 14 seconds** in this five-minute interval. All times use America/New_York.

The recovered reports improved the inputs to a replay of the same hour. Neither a timing intervention nor field spillback has been demonstrated. The saved results do not establish a reduction over the entire 620-second gap.

[Check the recorded through passages at Essex](florida-phase-essex.md). During the second interval, 110 tracks crossed the assumed stop line on stable green under both receipt timestamps. The near-zero modeled discharge before recovery conflicts with that observation.

## What changed in the comparison

| Essex westbound, second five minutes | Recorded reference | Before recovery | With recovered reports |
|---|---:|---:|---:|
| Entries crossing the upstream gate | 88 | 23.25 | 102.98 |
| Mean delay, s/vehicle | 14.81 | 126.10 | 19.97 |
| Modeled completions eligible for delay | — | 1.55 | 113.45 |
| Mean storage use on the link to Renaissance | — | 100.0% | 27.1% |
| Green seconds with some through demand held back | — | 139 | 0–125 |

These two runs have identical Boston inputs of 1,437 westbound entries, identical Essex phases and identical calibrated physics. The baseline delay is especially sensitive to the small amount of traffic completing the segment. The traffic reference supplies no direct measurements of available cell capacity or rejected flow. A vehicle can wait for many seconds, so adding rejected flow over time would double count waiting traffic.

With the original Boston input of 409 westbound entries, the same receiving cell could have had reduced supply on at most 23 green seconds before recovery and 22 afterward. Both lower bounds are zero. That experiment lacks the ten-second movement summaries used below. Demand matters to the interpretation.

## Why the two checks differ

A **reduction in receiving supply** occurs when the first downstream cell could accept less than its normal capacity. **Blocking** also requires through vehicles trying to enter that cell in excess of its available supply. A fully occupied road while Essex is red cannot by itself demonstrate blocking during green.

The calculation uses the archived one-second CTM formulation. Let the head cell have capacity C, jam storage S, length L, backward wave speed w and beginning stock n. Its receiving flow is

```
R = min(C, w × (S − n) / L)
r = 1 − C × L / (w × S)
```

Supply falls below capacity when the fraction n/S exceeds r, here 0.246406. The Essex stop cell and receiving cell have equal capacity. The only competing inflows use phases 4 and 8. Neither is reported green with phase 2 here. Unknown indications supply no simulated service. Under these conditions, blocking of westbound through traffic requires reduced receiving supply. The calculation counts a blocked second when more than 0.000001 modeled vehicle of the requested through flow cannot enter in that step.

### Before recovery

The Essex stop cell stores 11.6 vehicles. Its mean density of 144.778 vehicles/km/lane leaves a total deficit from full storage of 5.329 vehicle-seconds across the entire five minutes. No single one-second step can have more than that deficit. The model also permits turns from the shared stop cell, so treating every vehicle in it as through traffic would exaggerate demand.

A conservative bound on turning stock starts by allowing **all** initial Essex inventory to be turning. Each ten-second block includes every new turning arrival up front. The frozen turn share is (27 + 48) / 1,842. At the end of each block subtract only departures that must have turned, given by the positive part of Essex service minus all inflow to Renaissance. Every Essex through departure must be among those downstream arrivals. This argument uses the frozen model's movement shares and applies to the entire Essex approach.

The resulting upper bound on turning stock during green is 4.842 vehicles. Even concentrating all the stock deficit into one step leaves at least 1.429 through vehicles there. The proportional sending rule offers at least capacity divided by storage times that stock, over 0.31 vehicle in the step. Yet the total inflow to Renaissance from all movements over the full five minutes is below 0.000001 vehicle. Even this deliberately conservative check requires a shortfall every green second.

### With recovered reports

The eight equal-storage link cells exclude the final 60 m at Renaissance. A ten-second link average A, expressed as a fraction, puts an upper bound of 80 × A on the sum of the first cell's occupancy fractions. This gives the first cell the entire observed link stock. At most floor(80 × A / r) seconds in that block can have reduced receiving capacity. The display also checks the separate five-minute cell means and the number of seconds above 99% link storage.

| Ten-second block starting | Essex green seconds | Maximum green seconds with reduced supply | Minimum green seconds with full supply |
|---|---:|---:|---:|
| 13:23:29 | 10 | 5 | 5 |
| 13:23:39 | 10 | 3 | 7 |
| 13:26:19 | 2 | 0 | 2 |
| **Total for these three disjoint blocks** | **22** | **8** | **14** |

The saved averages cannot identify which individual seconds were clear within the first two blocks. Full supply does not mean a vehicle necessarily arrived. For all 310 Essex green seconds during the initial 620-second gap, the blocking ranges are 139–296 before and 0–263 after. Those ranges overlap.

## Reproduction and limitations

[The calculation](../dashboard/static/florida-phase-supply.js) reads existing November model densities, archived ten-second flows, phase colors and geometry. It checks movement connections, turn fractions, green conflicts, conservation, cell capacities and agreement between time scales. The [tests](../dashboard/tests/test_phase_supply.js) include exhaustive short traces with hidden temporal ordering, 500 synthetic one-second comparisons, invalid inputs and the local archived comparison when available. A separate decimal-arithmetic calculation from the private summaries confirmed the five-minute result and the three ten-second contributions.

Run `node --test dashboard/tests/test_phase_supply.js dashboard/tests/test_boston_phase.js` from the repository root. No new model trials, parameter selection, field observations or changes to published scores enter this diagnostic. The original and revised Boston inputs remain separate. Dependence on the assumed Renaissance phase, the gate counts, turn shares and lane geometry remains. The controller record and independent movement observations would be needed to check the physical interpretation.
