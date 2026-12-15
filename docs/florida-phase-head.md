# What the first road cell tells us about total time on SR-436

[Inspect the November comparison](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=6&metric=delay&bin=0#sourceQueues) · [Inspect Cranes Roost eastbound](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=eastbound&site=0&metric=count&bin=3#sourceQueues)

**The replay with the recovered Renaissance phase reports accumulated at least 11.4 fewer vehicle-hours during the modeled hour.** This includes traffic waiting outside the network. Both archived November 24 runs used the same demand, including 1,437 westbound entries at Boston. The comparison covers 13:16:39–14:16:39 in America/New_York. The signal timings were unchanged.

This is a result about simulated traffic under two versions of the signal record. It does not measure real travel-time savings, establish the correct movements for each signal, or tell us which green duration to recommend. It excludes time after the end of the recording. More than 870 vehicle equivalents remained outside the model on side streets in both runs.

[When and where did the time change?](florida-phase-time-use.md) Both arterial directions showed less time in the model. Hattaway, Renaissance and Essex had lower combined side-street time. The result for all side streets together remains uncertain.

## Why the conclusion changed

The [earlier calculation](florida-phase-wait.md) used greens, completed trips and total time inside every approach. It allowed an entrance to keep traffic outside even with room in the first cell. The actual CTM admits waiting traffic whenever the first cell can receive it. Its archived average density limits how long demand could have remained outside.

| Time during the hour, in vehicle-hours | Before recovery | With recovered reports |
|---|---:|---:|
| Within the 217 road cells | 362.79 | 287.85 |
| Outside the two arterial entrances | 1.08–34.86 | 0.19–23.51 |
| Outside the 13 side streets | 486.08–573.06 | 450.26–527.13 |
| **Total, including outside queues** | **849.95–970.70** | **738.31–838.49** |

The highest total with recovered reports is below the lowest total before recovery. Subtracting those limits and rounding down gives the 11.4 vehicle-hour minimum. The ranges describe physical limits, without assigning probabilities. The side-street ranges still overlap. Avoid interpreting the network total as an improvement for every approach.

The map shows these limits under **See side-street delay and queues separately**. Choose an intersection and an interval to inspect the time spent waiting outside those side approaches. Select Cranes Roost eastbound or Boston westbound to see the corresponding arterial entrance bounds in the map explanation.

## An example at Boston from the north

In the first five minutes, 15.47 vehicle equivalents started outside. The model supplied another 18.83. The first cell averaged 142.37 vehicles per kilometre per lane, compared with jam density 145. Its average occupancy fraction times 300 seconds gives 294.56 fully occupied seconds in equivalent area. This does not mean that the cell was full for 294.56 consecutive seconds.

The receiving branch allows 0.6525 times the vacant fraction per second, subject to a separate cap. The available vacancy can supply at most 0.6525 × (300 − 294.56) ≈ 3.55 admissions. That leaves at least **30.76** waiting at the cut using unrounded values. If the outside queue had emptied, at most 18.83 could have accumulated again. It therefore stayed positive, and the vacancy calculation also gives the upper bound. The integrated waiting time during that interval lies between **1.77 and 2.07 vehicle-hours**.

This side approach is distinct from the westbound SR-436 input at Boston. That arterial entrance has two receiving cells, one for the left turn and one shared by the remaining movements. The outside total at the fifth five-minute cut is about 0.01251 vehicle equivalent. Each cell's queue may hold any part of this total. The calculation never forces an arbitrary split.

## Waiting outside by origin

Only time outside is counted below. Values are vehicle-hours. Each interval is rounded outward. Calculations use unrounded limits.

| Source | Before recovery | With recovered reports |
|---|---:|---:|
| Cranes Roost from west | 1.08–31.27 | 0.19–19.92 |
| Boston Ave from east | 0.00–3.60 | 0.00–3.60 |
| Cranes Roost from north | 92.71–98.02 | 92.71–98.02 |
| Cranes Roost from south | 125.77–132.10 | 120.66–126.73 |
| Hattaway Dr from north | 72.17–79.87 | 54.88–61.50 |
| Hattaway Dr from south | 8.02–17.79 | 3.91–11.62 |
| Renaissance Dr from north | 2.01–7.01 | 0.08–0.81 |
| Essex Ave from north | 0.00–0.05 | 0.00–0.01 |
| Essex Ave from south | 9.77–15.61 | 2.39–6.65 |
| Plaza Entrance from north | 58.48–68.68 | 58.48–68.68 |
| Plaza Entrance from south | 1.79–3.67 | 1.79–3.37 |
| Palm Springs Dr from north | 4.23–16.25 | 4.23–16.25 |
| Palm Springs Dr from south | 35.52–41.84 | 35.52–41.84 |
| Boston Ave from north | 66.63–75.47 | 66.63–75.47 |
| Boston Ave from south | 8.91–16.76 | 8.91–16.26 |

## Calculation

For each first cell, let S be jam storage, n the stock at the start of a second, x = n/S, c the flow capacity, β the backward-wave speed divided by cell length and h = βS. Let q be mass waiting outside, and r the fixed per-second arrival rate for this five-minute block. The engine receives min(c, h(1 − x)) when there is enough demand.

The [network check](../dashboard/static/florida-phase-head.js) verifies that only the assigned source feeds each first cell. It checks each head's turn shares, capacity and physical step size. All rates are below capacity, including the first rate used for warm-up. At the start of warm-up every outside queue was empty.

**Why the receiving cap can be omitted in the queue equation.** If an empty queue grows, the first cell must be above critical stock n* = S − c/β. If the queue remains positive, the first cell accepts its full receiving supply and sends at most c. Its next stock is at least n* + (1 − β)(n − n*), which is at least n*. This proves by induction that a positive queue always has a cell at or above critical stock. When the cell is below critical stock the queue is empty and all arrivals fit. Both cases give the same update.

```
q(t + 1) = max(0, q(t) + r − h(1 − x(t)))
```

For a block of L seconds let D be the sum of x over the block, known from the five-minute density. Any t consecutive seconds in that block have at most min(t,D) occupied seconds and at most min(t,L − D) vacant seconds. If q starts at a and ends at b over those t seconds,

```
b ≥ max(0, a + rt − min(ct, h(L − D)))
b ≤ max(a + rt − h max(0, t − D), r min(t,D))
```

The two upper alternatives cover a queue carried throughout and a queue built after the last zero. Apply the inequalities forward and backward between five-minute cuts and also to each second within a block. Start with the source limits already obtained from [entry and completion balances](florida-phase-origins.md).

### Bounding the time integral

The second-by-second limits allow density to peak at different times for different bounds. A separate constraint prevents using the same occupied seconds repeatedly. Write a and b for starting and ending queues over the entire block.

Within each step integrate the linear queue change with reflection at zero. This is just an arithmetic device for bounding a sum of stocks. All recorded signals, movements and timestamps remain fixed. Where q is positive, its slope is r − h + hx. Multiplying by q and integrating over the block gives

```
(h − r) ∫q = h ∫qx + (a² − b²)/2
∫qx ≤ aD + rD²/2
```

The second inequality follows because the queue can grow by at most rx per second. For beginning-of-step time add (a − b)/2 to the integral for the trapezoid endpoints. A step clearing early can contribute an additional error of at most half its initial queue. Across such steps the total cleared cannot exceed a + rD. An upper bound on the discrete sum is therefore

```
[h(aD + rD²/2) + (a² − b²)/2] / (h − r) + (a − b)/2 + (a + rD)/2
```

Use the largest possible start and smallest possible end. Intersect with the pointwise sums and the previous green, completion and storage bounds. Add time inside the road cells once.

## Independent checks

- [Exhaustive single-cell examples](../dashboard/tests/test_phase_head.js) cover 59,049 histories with saturation, queue clearance and changing demand. The original capped admission equations produced queues inside the reported limits.
- The [independent Python calculation](../dashboard/tests/test_phase_head.py) reconstructs the cell indices and movement shares from the frozen geometry. It agrees on all 360 five-minute and 30 hourly source ranges within 0.000001 vehicle-hour.
- A second calculation uses only discrete steps. Square the reflected queue update and bound the square by the unreflected square. Use x² ≤ x and q(t) ≤ a + r times cumulative prior occupancy. The upper bound replaces the final two terms above with ((h − r)L − hD)/2. This looser calculation still places the later upper total at 840.56, below the earlier lower total of 849.95.
- Using only first-cell densities and the starting and terminal source information leaves overlap. Using only the previous time and green checks also leaves overlap. The separation depends on combining the constraints.

Run `node scripts/sr436_phase_head.cjs` with the earlier local reports. [The script](../scripts/sr436_phase_head.cjs) reads the fixed evidence and saves the ignored `nov-head-density.json`. No simulations or original evaluation files are changed. Direct source queue histories would allow a simpler check of these bounds in a future experiment.
