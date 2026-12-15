# How much traffic was still waiting outside the model?

[Open side-street queues](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=0&bin=3&metric=count#sourceQueues) · [Inspect the Cranes Roost entry](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=0&bin=3&metric=count) · [Review the completed-trip checks](florida-phase-accounting.md)

**At the end of the November 24 hour with recovered reports, 889.67 vehicle equivalents were waiting to enter the modeled roads. Of those, 876.04 were on the side streets.** This is 98.5% of the outside backlog. Even the largest queue shown inside a 60 m segment can omit a substantial amount of modeled demand.

The two archived replays use the same 1,437 westbound entries supplied at Boston and the same warm-up. Only the additional Renaissance signal reports differ. The source queues represent unadmitted model demand, including traffic left from warm-up. They cannot be interpreted as measured queues on the street.

[How much could the greens serve?](florida-phase-side.md) At least 563.19 of the 876.04 outside the side streets would still be waiting even with unlimited space downstream under the replay’s phase assumptions.

## Where did the traffic go?

The model ran from 13:16:39 to 14:16:39 in America/New_York. The 15 external sources consist of the west end at Cranes Roost, the east end at Boston and 13 side-street approaches. The model has no approach from the south at Renaissance. There are 217 road cells. Source queues are outside these cells.

| Vehicle equivalents | Before recovery | With recovered reports |
|---|---:|---:|
| Initial inventory, including 93.65 waiting outside | 427.92 | 427.92 |
| New demand during the hour | 6,100.00 | 6,100.00 |
| Left the modeled network | 5,332.89 | 5,376.77 |
| Still on modeled roads at the end | 261.48 | 261.48 |
| Waiting outside at the end | 933.55 | 889.67 |
| Of those waiting, side streets | 919.93 | 876.04 |
| Of those waiting, Cranes Roost eastbound | 13.63 | 13.63 |
| Of those waiting, Boston westbound | 0.00 | 0.00 |

Initial inventory plus new demand equals departures plus final road stock plus final outside backlog. Calculations use unrounded values. The model admitted and discharged 43.88 more vehicle equivalents over the hour with recovered reports. The change in the ending backlog is entirely on the side streets. Identical final arterial backlogs can hide earlier differences. At 13:31:39 the Cranes Roost eastbound source had 56.68 waiting before recovery and zero with recovered reports.

## Which side streets account for the change?

The replay with recovered reports saved the final backlog by approach. The earlier archive retained the total and local trip completions. The intervals below are conservative bounds for the earlier run using those totals, known demand and segment storage. All numbers use the direction of origin.

| Intersection | From | Hourly demand | Waiting before recovery | Waiting with reports |
|---|---|---:|---:|---:|
| Cranes Roost | North | 293 | 168.52–169.13 | 168.52 |
| Cranes Roost | South | 400 | 242.56–243.17 | 237.19 |
| Hattaway Dr | North | 304 | 128.19–128.80 | 107.51 |
| Hattaway Dr | South | 135 | 21.86–22.48 | 15.17 |
| Renaissance Dr | North | 123 | 0.00–0.61 | 0.00 |
| Essex Ave | North | 83 | 0.00–0.61 | 0.00 |
| Essex Ave | South | 137 | 16.91–17.53 | 6.40 |
| Plaza Entrance | North | 221 | 99.09–99.70 | 99.09 |
| Plaza Entrance | South | 40 | 3.99–4.60 | 4.00 |
| Palm Springs Dr | North | 445 | 0.00–0.61 | 0.00 |
| Palm Springs Dr | South | 255 | 79.46–80.07 | 79.46 |
| Boston Ave | North | 226 | 122.79–123.40 | 122.79 |
| Boston Ave | South | 127 | 35.90–36.51 | 35.91 |

At four approaches the recovered run finishes below even the lower bound for the original backlog. These are Cranes Roost from the south, Hattaway from both sides and Essex from the south. The lower bound on the decrease is largest at Hattaway from the north, about 20.69 vehicle equivalents. The other ranges do not establish an improvement. Each bound uses the same fixed total, so their endpoints cannot be added.

### How the bounds work

- For every direct external approach, the starting outside queue is accepted volume plus ending backlog minus new demand. Use the saved recovered-run totals to recover that starting value, shared across the two runs. Check the same geometry, warm-up and exogenous demand.
- At either arterial boundary, add the fixed demand and subtract the simulated accepted count every five minutes. The starting point and each five-minute cut are then known. These supplied counts are excluded from the model accuracy scores.
- At each side approach, combine initial backlog and hourly demand, then subtract the number of trips that entered and finished in this hour. Call the remainder M. It must be in the source queue or still inside the 60 m approach. For segment storage S, the ending outside queue lies between max(0, M − S) and M.
- Subtract all other upper bounds from the known side-street backlog to tighten each lower bound. Subtract all other lower bounds to tighten each upper bound. Intersect with the approach's own interval. Round outwards only for display.

## How much time did traffic spend on the modeled roads?

Multiply every cell's average density by its length in kilometres, lanes and five-minute duration in hours. Sum once over all cells and intervals. Each vehicle contributes the time it was present, including free travel and time waiting. The result excludes waiting before entering.

| Modeled vehicle-hours | Before recovery | With reports |
|---|---:|---:|
| Eastbound final 60 m segments | 93.85 | 75.75 |
| Eastbound upstream road cells | 63.57 | 29.91 |
| Westbound final 60 m segments | 61.58 | 54.01 |
| Westbound upstream road cells | 42.06 | 28.67 |
| Side streets inside the network | 101.73 | 99.51 |
| **Total inside the network** | **362.79** | **287.85** |

The difference is **74.94 vehicle-hours inside the road cells**. The ending queues do not reveal how long people waited outside. An optimization that considers only those inside could reward a schedule that prevents traffic from entering.

For each interval of length N seconds, take initial outside queue A, final queue in [B, D], constant demand r per second and maximum physical admission C per second. Relax the admission rule to allow any value from zero to C. At the beginning of second t the outside queue must obey

```
max(0, A + (r − C)t, B − r(N − t)) ≤ queue(t)
queue(t) ≤ min(A + rt, D + (C − r)(N − t))
```

Sum these bounds from t = 0 to N − 1. Use five-minute cuts for the arterial sources and the full hour for side approaches with constant demand. These conservative limits omit the second-by-second signal and downstream restrictions. They also allow different side approaches to attain bounds independently.

| Vehicle-hours including time outside | Before recovery | With reports |
|---|---:|---:|
| Lower bound | 589.38 | 500.50 |
| Upper bound | 1,879.34 | 1,794.59 |

The intervals overlap substantially. This calculation on its own cannot establish a net reduction in total system time. The [later joint check](florida-phase-head.md) adds first-cell densities and green capacity to separate the ranges. Keep the delay and count scores unchanged. Before using the model for coordination decisions, verify side-street arrivals and movement phases and retain the source queues at each time step in future runs.

## Evidence and checks

[Offline verification](../scripts/sr436_phase_origins.cjs) binds the frozen November inputs to the saved Boston sensitivity. [The dashboard calculation](../dashboard/static/florida-phase-origins.js) checks the source and cell balances before displaying the optional local evidence. [JavaScript tests](../dashboard/tests/test_phase_origins.js) enumerate short queue histories. [Independent linear programs](../dashboard/tests/test_phase_origins.py) check all 26 side-street endpoints and 148 waiting-time bounds, including each interval at both arterial boundaries. The checks rely on simulated inputs, approximate phase assignments and modeled storage.

Run `node scripts/sr436_phase_origins.cjs` after the time-accounting check. No new simulations, field counts, phase assignments or changed study scores enter this analysis.
