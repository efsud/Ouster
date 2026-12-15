# How much side-street demand could the signal indications serve?

[See Cranes Roost on the map](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=0&metric=count&bin=0#sourceQueues) · [Inspect the first gap at Renaissance](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=2&metric=count&bin=0#sourceQueues) · [How outside queues were measured](florida-phase-origins.md)

**At least 563.19 of the 876.04 vehicle equivalents still waiting outside the modeled side streets could not have cleared even with unlimited space downstream.** This accounts for 64.3% of the exterior queue in the November 24 replay with recovered reports. The result depends on assumed side-street phase assignments, demand and lane capacity. The replay allows discharge only with an explicit green. It therefore withholds service during an unknown indication.

As a stress check, I allowed every unknown indication to serve its movement at full capacity, even if that would conflict with other movements. The minimum fell to **46.95**, all from the south at Cranes Roost. This extreme allowance measures sensitivity to missing reports. It gives no feasible signal plan and assigns no colors to the observations.

The two archived physical CTM replays have the same Boston input, initial state and arrivals. They differ only in reports recovered during the first 620 seconds at Renaissance. The side-street minimum is 563.19 in both runs. The simulated outside queue fell from 919.93 to 876.04. The minimum alone cannot explain that change.

[How long could those queues have lasted?](florida-phase-wait.md) Combining the available greens and road densities narrows the bounds on total network time. The ranges overlap until we [also account for first-cell densities](florida-phase-head.md).

## One shared stop at Cranes Roost

Traffic from the south uses assumed phase 4 for all three movements. The model supplies 400 new arrivals evenly over the hour, plus 13.85 already waiting outside. The four road cells can hold 8.70 vehicle equivalents. They share one stop with capacity 0.46519 per second.

- During the 381 reported green seconds the stop could release at most 177.24. Serving left turns and through vehicles simultaneously still uses that one capacity.
- Even if the segment held 8.70 at the end, at least **413.85 − 177.24 − 8.70 = 227.91** would have to wait outside. The archived CTM had 237.19 there.
- Adding all 391 unknown seconds would give 772 potential seconds. The simpler total-capacity bound gives 46.02 outside. Accounting for when arrivals could first reach the stop raises this to **46.95**. Neither value is an estimate of the field queue.

At Boston from the north the same test allows zero outside while the CTM has **122.79**. At Plaza from the north it allows zero against **99.09**. The difference could involve shared-lane blocking, finite road space, competition for downstream supply or the assumed movement assignments. A zero lower bound cannot identify which constraint was active.

## The first 620 seconds at Renaissance

In the initial replay both relevant indications are missing. The model receives 21.18 vehicle equivalents from the north and cannot release any. Even allowing 8.70 on the road leaves at least **12.48 outside** at 13:26:59 Eastern.

The partial reports provide 54 seconds of green for the two active movements together. Their assumed phases 3 and 8 have overlapping greens in this window. The shared stop receives 54 seconds of opportunity. For 276 seconds the indications remain unknown. After allowing for the arrival sequence the best case still has 4.82 unfinished, within storage, so the minimum outside falls to **zero**. The archives do not report the actual source queue at this cut. The model has no approach from the south at Renaissance.

## Where to check the assumptions

These figures use the recovered reports, 13:16:39–14:16:39 in America/New_York on November 24. Phase IDs follow the assumed through, left and right movements in that order. Green counts seconds with any active movement on green. Missing counts seconds with at least one active indication unknown. These columns can overlap. Queue columns are vehicle equivalents outside the 60 m segment at hour end.

| Approach | Phase IDs | Green s | Missing s | Minimum outside | CTM outside | Minimum if all unknowns serve |
|---|---|---:|---:|---:|---:|---:|
| Cranes Roost from north | 8/8/8 | 311 | 455 | 159.82 | 168.52 | 0.00 |
| Cranes Roost from south | 4/4/4 | 381 | 391 | 227.91 | 237.19 | 46.95 |
| Hattaway Dr from north | 8/8/8 | 448 | 288 | 98.79 | 107.51 | 0.00 |
| Hattaway Dr from south | 4/7/4 | 742 | 517 | 0.00 | 15.17 | 0.00 |
| Renaissance Dr from north | 8/3/8 | 350 | 617 | 0.00 | 0.00 | 0.00 |
| Essex Ave from north | 8/8/8 | 377 | 412 | 0.00 | 0.00 | 0.00 |
| Essex Ave from south | 4/4/4 | 287 | 485 | 2.85 | 6.40 | 0.00 |
| Plaza Entrance from north | 8/3/8 | 523 | 732 | 0.00 | 99.09 | 0.00 |
| Plaza Entrance from south | 4/7/4 | 239 | 2606 | 0.00 | 4.00 | 0.00 |
| Palm Springs Dr from north | 8/8/8 | 510 | 337 | 0.00 | 0.00 | 0.00 |
| Palm Springs Dr from south | 4/4/4 | 416 | 355 | 70.76 | 79.46 | 0.00 |
| Boston Ave from north | 8/3/8 | 699 | 1046 | 0.00 | 122.79 | 0.00 |
| Boston Ave from south | 4/7/4 | 645 | 1584 | 3.06 | 35.91 | 0.00 |

On the map, select the revised Boston input and open **See side-street delay and queues separately**. Choose the intersection and a five-minute interval. The text beneath the table gives the minimum at the end of that interval, measured from the start of the hour. The table itself remains an hourly comparison.

## How the check works

1. Use each direct side origin's starting backlog B and constant arrival rate r. The model applies the same receiving fraction to every movement entering its shared first cell. The outside queue preserves the input proportions because it starts empty before warm-up and receives the same split each second. Existing road stock is allowed to disappear without using any service in this upper bound on new completions.
2. At time T, for each subset U of the three movements, compute its share of B + rT. Subtract stop capacity times the seconds where at least one member of U could serve. The largest positive excess cannot have crossed. Across the 13 approaches, subtracting each approach's road storage and keeping positive amounts gives **557.28** outside.
3. For a tighter check, let each new arrival pass through the four cells in the earliest four one-second steps. Allow all starting outside demand to enter at once. Allow overtaking, unlimited waiting at the stop and unrestricted downstream supply. A movement may cross only when eligible and all movements share the stop capacity. Count arrivals still in transit as unfinished.
4. The calculation finds a minimum cut in this time-dependent flow network. For each second and subset U, store the largest excess from a previous subset contained in U, add newly eligible arrivals for U and subtract one second of shared capacity if any member is eligible to cross. A movement carried forward across time has unlimited waiting capacity, so a finite cut can add movements to its source side but cannot remove them. The largest excess, including the empty subset, plus arrivals still in transit gives the minimum unfinished at that cut.
5. Subtract full road storage separately for each approach and keep positive amounts. The resulting **563.19** is a lower bound on exterior queues. It allows different ideal allocations at different times. The separate minima cannot establish a trajectory of actual queues or give an optimal green duration.

The [browser calculation](../dashboard/static/florida-phase-side.js) uses archived aggregates. The [offline check](../scripts/sr436_phase_side.cjs) verifies the road mesh, the 13 sources and both phase histories. [JavaScript tests](../dashboard/tests/test_phase_side.js) enumerate short allocation histories. [Independent linear programs](../dashboard/tests/test_phase_side.py) maximize departures directly over intervals of constant indications. All 676 comparisons agreed within 0.000001 vehicle equivalent across 13 approaches, 13 time cuts, two archived clocks and two treatments of unknown indications.

To reproduce locally, run `node scripts/sr436_phase_side.cjs` after the source accounting check. The results stay in the ignored `nov-side-service.json`. No new CTM trials, timing edits or score changes were used. Verify the side-street movement assignments, lane inventory and demand before using this result for coordination.
