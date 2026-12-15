# How much of the delay improvement depends on who finishes?

[Open Essex westbound](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&metric=delay&bin=2) · [See the full hour](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&metric=delay&bin=0) · [Review the Boston input comparison](florida-boston-phase-interaction.md)

**Five of 109 paired intervals account for 51.9% of the net drop in absolute delay error.** Each had fewer than 15 modeled completions in the original replay. All five fall in the second five-minute interval on November 24. On the remaining 104 pairs the mean absolute error still improves from **15.38 to 11.95 seconds per vehicle**.

Both replays use the revised Boston demand of 1,437 westbound entries. They differ in the Renaissance reports available during the first 620 seconds. All seven sites and both directions are included in the accounting. Comparisons retain the original masks. This is a development sensitivity check on a previously reviewed hour. It does not establish a field improvement or justify changing any timing plan.

## Is the result still visible with more completions?

All figures in the table are mean absolute errors in seconds per completed vehicle. Each eligible approach and five-minute interval has equal weight. The second comparison applies the [existing 15-completion screen](florida-phase-windows.md) to both replays. This threshold only measures sensitivity to small samples.

| Direction | Published pairs | Before → with reports | Pairs with at least 15 in each run | Before → with reports |
|---|---:|---:|---:|---:|
| Eastbound | 48 | 22.75 → 13.62 | 45 | 19.47 → 14.21 |
| Westbound | 61 | 15.08 → 10.11 | 59 | 12.25 → 10.23 |
| Both | 109 | 18.46 → 11.66 | 104 | 15.38 → 11.95 |

The five low-completion pairs alone changed from 82.54 to 5.56. Their combined reduction of 384.92 divided by the net reduction of 741.23 over all 109 pairs gives 51.9%. These are sums of changes in absolute errors. They do not measure total time saved. The original count errors retain their own support, 38.17 → 20.05 on 36 eastbound pairs and 34.28 → 25.42 on 52 westbound pairs, in vehicle equivalents per five minutes.

## One interval at Essex

From 13:21:39 to 13:26:39 in America/New_York, the recording had 82 completed trips and mean delay of 14.81 seconds. The model with recovered reports got much closer to this mean. The number finishing also changed dramatically.

| Essex westbound | Before | With reports |
|---|---:|---:|
| CTM completions | 1.55 | 113.45 |
| Mean delay, seconds per completion | 126.10 | 19.97 |
| Absolute mean delay error, seconds | 111.29 | 5.16 |
| Delay summed over completed trips, vehicle-seconds | 196.04 | 2,265.10 |
| Time present in the last 60 m, vehicle-seconds | 8,895.34 | 2,212.53 |
| Entered this hour and still in the segment at the end | 34.80 | 0.08 |

Let T be the number of completions and d the mean delay. Total completed delay is T × d. With subscripts 0 and 1 for before and after, the exact change is

```
T₁d₁ − T₀d₀ = (T₀ + T₁)(d₁ − d₀)/2 + (d₀ + d₁)(T₁ − T₀)/2
```

At Essex the first term is about −6,103 vehicle-seconds. The second is about +8,172. More trips finished and their total delay rose by 2,069 vehicle-seconds, even as the mean fell. The model had much less traffic waiting at the end. The original mean came from a very small amount of exiting flow. The calculation cannot establish how much the same individual vehicles benefited.

## Where a lower mean hides more total delay

Seven of 109 scored pairs show lower mean delay but higher total completed-trip delay. Mean delay error improves in all seven. Time present in the segment actually increases in four. All rows are November 24. Times are local. The count and delay columns show simulated results before → with reports.

| Site and direction | Start | Completions | Mean delay, s | Total completed delay, vehicle-s | All time present, vehicle-s |
|---|---|---:|---:|---:|---:|
| Hattaway EB | 13:16:39 | 93.66 → 112.56 | 4.47 → 3.92 | 418 → 442 | 3,243 → 2,179 |
| Plaza EB | 13:16:39 | 27.19 → 67.20 | 10.99 → 4.86 | 299 → 326 | 779 → 1,148 |
| Cranes Roost WB | 13:21:39 | 7.13 → 217.62 | 88.07 → 10.71 | 628 → 2,332 | 851 → 3,684 |
| Hattaway EB | 13:21:39 | 5.41 → 96.96 | 149.18 → 14.06 | 807 → 1,363 | 10,117 → 2,541 |
| Essex WB | 13:21:39 | 1.55 → 113.45 | 126.10 → 19.97 | 196 → 2,265 | 8,895 → 2,213 |
| Plaza EB | 13:21:39 | 6.18 → 163.25 | 21.49 → 8.83 | 133 → 1,441 | 109 → 1,744 |
| Palm Springs EB | 13:21:39 | 6.97 → 135.56 | 82.56 → 26.83 | 576 → 3,637 | 780 → 4,582 |

At [Plaza westbound five minutes later](florida-phase-plaza.md), completion volume stayed fixed and the time reductions agreed. That special case does not generalize. More vehicles entering can increase total presence time even if each moves faster. Presence includes free travel and traffic that never reaches the downstream gate during the interval.

## What the conservation checks establish

For each approach sum over the distinct CTM cells between 70 m and 10 m before the sensor center. Include the separate turn pockets and count shared lanes once. The CTM tags vehicles entering this segment during the hour. Vehicles already there at the start are untagged.

1. **Unfinished traffic.** At each boundary, tagged traffic remaining equals cumulative entries minus cumulative tagged completions. Total exits minus tagged completions gives the untagged departures. Combining those quantities with a possible initial stock must keep total stock within physical storage. This check also agrees with the available ten-second traces for westbound Renaissance and Essex.
2. **Time present.** Multiply each cell's mean density in vehicles/km/lane by its length in km, its lanes and 300 seconds. Sum across cells. This is the integral of beginning-of-step stock.
3. **Completed travel.** Add the archived total delay to completions times 60 m divided by free speed. This includes earlier time spent by trips finishing in the selected interval. A five-minute difference from time present can have either sign.
4. **Cumulative time.** From the start of the hour through each boundary, time present minus completed travel equals time contributed by untagged vehicles plus the accumulated age of tagged traffic still inside. This quantity must be nonnegative. Bound unfinished age by retaining the youngest or oldest possible entries. Allow each untagged exit between one and 300 seconds in its last interval. Intersect the implied starting-stock ranges across all 12 boundaries and both replays.
5. **Independent feasibility.** A linear program allocates continuous mass among possible entry and departure bins, allowing unfinished trips. It conserves entry counts and completed mass, fits the total travel and occupancy times, enforces at least three model steps of travel and respects segment storage at boundaries. Each approach admits a common initial stock across the two replays. This relaxed test does not recover paths, lane-level histories or identities.

All 336 simulated approach intervals passed the accounting checks, including unscored intervals. The original 109 paired delay scores and exclusion rules remain intact. Treating a small number of completions as a reliable corridor-wide reward could encourage a future optimizer to hold traffic upstream. Any future comparison should keep demand fixed, report unfinished traffic and upstream queues, and distinguish total time in the network from the mean delay of completed trips.

[Where did the waiting traffic go?](florida-phase-origins.md) The full network check includes every road cell and separately accounts for demand still waiting outside.

## Reproduce locally

Run `node scripts/sr436_phase_accounting.cjs` after the Plaza check. The [map calculation](../dashboard/static/florida-phase-accounting.js) reads the existing archived model summaries. Under **Delay**, select a five-minute column for the time and completion totals, or select the whole hour for the sensitivity summary. [JavaScript tests](../dashboard/tests/test_phase_accounting.js) check the identities and exclusions. The [independent optimization](../dashboard/tests/test_phase_accounting.py) uses SciPy. No additional simulation, change to observed trajectories or new scoring rule was used.
