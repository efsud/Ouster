# Can earlier arrivals from Palm Springs explain the missing time at Plaza?

[Open 13:31 on the local map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4#plazaSupply) · [Compare the following five minutes](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=5#plazaSupply) · [View the full hour](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#plazaSupply)

**Earlier arrivals alone cannot account for the five minutes starting at 13:31:39.** The timed CTM put 552 vehicle-seconds between the Plaza gates. Even giving traffic from Palm Springs every advantage in reaching Plaza, the model can supply at most 754 with the same releases and exits. The 104 complete recorded paths alone occupied that section for at least 943 vehicle-seconds.

The result depends on the assumed gates, opening stocks and boundary flows. The November 24 clock had a delivery adjustment during this interval. The 70 m and 10 m gate locations, sampled traffic and assumed signal movements may also differ from the field. The calculation identifies a conflict between two accounts of traffic. It cannot establish which input to change.

## What the map shows

A vehicle-second means one vehicle present for one second. Time in the entire 60 m section equals the sum of the [three cell totals](florida-plaza-cells.md). Changing how time is distributed among those cells leaves the sum unchanged if entry, exit and opening inventory stay fixed. All time columns below are in vehicle-seconds. All intervals use America/New_York on November 24, 2026.

| Window | Complete paths | Observed minimum | Timed CTM | Optimistic ceiling | Minimum still missing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 13:31:39–13:36:39 | 104 | 943.44 | 552.21 | 754.13 | 189.32 |
| 13:36:39–13:41:39 | 84 | 591.20 | 505.54 | 711.61 | Inconclusive |
| Both intervals together | 188 | 1,548.00 | 1,057.75 | 1,465.74 | 82.26 |
| 13:51:39–14:01:39 | 130 | 1,262.79 | 1,260.24 | 1,658.93 | Inconclusive |
| Entire hour | 929 | 7,334.07 | 8,845.70 | 11,617.39 | Inconclusive |

We examined all 78 contiguous windows with endpoints on five-minute boundaries. The first and third rows are the only two whose minimum measured time exceeds the ceiling. They overlap. The ten windows whose minimum exceeds the actual timed CTM also overlap. The two intervals starting at 13:51:39 have no recorded timing flag. Their combined shortfall of only 2.55 vehicle-seconds before allowing any change in admissions is too small to distinguish from a slight timing difference. The full-hour total conceals a much larger [difference in where time accumulates](florida-plaza-flow-balance.md).

### Worked example at 13:31:39

- The [mean delay](florida-plaza-tag-bounds.md) was 6.189 s/vehicle in the recorded sample and 2.220 in the timed CTM. The occupancy check also includes simulated traffic that was in the segment when this interval began or remained inside at its end.
- The CTM started with 1.713 vehicles in the 60 m section. It admitted 94.385 and released 96.001, leaving 0.096. The unrounded balance closes.
- Increasing total time by 391.24 vehicle-seconds with the same opening inventory and exits would require entries to average **4.15 seconds earlier**. The most optimistic upstream supply allows just **2.14 seconds**. Even ignoring capacity and crediting all traffic initially on the link immediately at Plaza gives a weaker ceiling of 797.71 vehicle-seconds.
- Changing only departures instead would require a mean deferral of at least 4.08 seconds. Changing only the opening stock would require at least 1.30 extra vehicles and would also change the closing stock. These are arithmetic equivalents. We kept both the original signals and the original opening queue.

## Why a direct substitution fails

There are two observation samples. The duration check uses 929 complete, unestimated paths grouped by the downstream crossing. A separate selector counted 1,073 upstream entries, including some without complete paths. Neither sample identifies the cars arriving from Palm Springs. The model admitted 1,416.92 vehicle equivalents over the hour.

To compare timing alone, multiply each observed five-second entry count by the same factor within its five-minute interval. The factor is the CTM entry total divided by the observed total. This preserves the CTM's five-minute volume. We never insert these internal counts as model demand.

The observed mean arrival fell **27.4 to 32.4 seconds earlier** than the CTM at 13:31:39, then **23.4 to 28.4 seconds later** in the next interval. The range permits any time within the measured five-second blocks. The CTM uses step timestamps 0 through 299. An observed block beginning at t covers [t, t + 5). Its five discrete CTM slots run from t through t + 4. The map gives the continuous bounds. The analysis separately checks the discrete slots. Neither accounts for an unknown clock offset or selective detection.

At 145 seconds into the first interval, the rescaled profile would require 21.76 more arrivals than all the traffic available from Palm Springs, even allowing instant travel. At 220 seconds the opposite problem occurs. The assumed arrivals and opening stock fall 2.38 vehicles short of the existing Plaza exits, even without a minimum trip time. A single mean time shift misses both effects.

### How much timing disagrees?

The table gives the **minimum amount of normalized flow that would need to move to different five-second blocks** in a deliberately permissive calculation. A fraction is a model vehicle equivalent. For example, moving one unit from one block to another counts once. This is unrelated to the number of incorrectly matched vehicles.

| November subset | CTM entries | Keep Plaza exits | Also constrain Palm supply | Share with both conditions |
| --- | ---: | ---: | ---: | ---: |
| First 30 minutes | 681.54 | 142.62 | 285.57 | 41.9% |
| Later 30 minutes | 735.38 | 104.10 | 321.39 | 43.7% |
| All 12 intervals | 1,416.92 | 246.71 | 606.96 | 42.8% |
| Eight eligible for delay | 948.58 | 153.83 | 415.83 | 43.8% |
| Three eligible with no timing flags | 296.21 | 27.51 | 143.10 | 48.3% |

The subsets overlap. None of the twelve recorded profiles is compatible with the timed exits when rescaled this way. The same issue occurs in the prior yellow, assumed-green and two discharge trials. Only the timed baseline archives the required upstream release breakdown. The map hides its upper bound when viewing another simulation. The separate empirical delay adjustment leaves the physical flows unchanged.

**The next physical check should compare** the timing of releases toward Plaza, including the Palm side streets, with Plaza service and a synchronized gate reference. A solver that merely moves flow between the existing cells or copies the measured internal profile can violate conservation. The analysis does not justify a universal signal offset, a forced phase extension or a change to the selected model.

### Does rescaling explain the conflict?

[Check the original counts](florida-plaza-coverage.md) with any simulated traffic allowed to go undetected. Even with five seconds of extra tolerance on each side, 279.28 of 1,073 observed entries still lack support under the flexible Palm and Plaza constraints. The two gate checks are separate. No vehicles were matched or removed.

## Calculation and checks

**Measured time.** For each completion group, restore total elapsed time from saved delay plus n × 60 / 17.8816. Subtract the [allowance for time before the window](florida-plaza-cells.md) once across the three sections and retain at least zero. Sum only disjoint groups. For each completion bin keep the strongest lower bound across complete partitions and the sum of the three separate cell bounds. Then sum across bins. At the recording origin no earlier time needs to be removed. A longer window can include portions omitted from a shorter one.

**Conservation.** Let X[k] and Y[k] be cumulative admissions and all service before update k. Let H be the simulated opening stock. One-second opening inventories sum to

    A = Σ (H + X[k] − Y[k])
      = 300 H + Σ (299 − t) × (entry[t] − service[t]).

Both sums run from 0 through 299. With total entry fixed, moving one unit one step earlier adds one vehicle-second. We verify the archived flows against the integral from cell density and the reconstructed stocks at both ends. Holding only tagged completions fixed would miss warm-up traffic.

**Allowed paths.** Admissions may grow by any amount between zero and 3.19444 per step. The segment holds up to 43.5 vehicle equivalents. Set X[0] = 0 and fix X[300] to the simulated five-minute total. Require H + X[k] ≥ Y[k + 3] for the three updates it takes new traffic to cross the cells, including the first three seconds of the following interval when available. Opening traffic can leave immediately. Require H + X[k] − Y[k] ≤ 43.5.

For the timed case, add supply from the seven cells covering approximately 134.46 m from Palm to the upstream gate. Allow the opening link inventory to reach the gate immediately. Other traffic must traverse at least seven updates. For each archived five-second release, place as much as capacity allows at its earliest possible times to bound cumulative supply. Conversely, put it as late as possible to bound how much traffic must have left the link to avoid exceeding its storage. Carry these limits across five-minute boundaries. The calculation relaxes individual cell and movement restrictions. A feasible path here need not be feasible in the full CTM.

**Time and flow bounds.** Intersect the cumulative limits at each second with those reachable from the preceding second, then pass backward from the fixed endpoint. Empty intervals rule out the proposed profile. Otherwise both extremal curves satisfy the relaxed inequalities and bound integrated time. To test the recorded shape, fix every fifth cumulative endpoint to the rescaled observations. To find the smallest change, start from zero and add each target increment, clipping its endpoint to the allowed interval. The feasible lower and upper curves ensure each clipped step can be joined. The total moved is half the sum of the absolute changes in block increments. Clipping minimizes this distance because moving farther from the desired endpoint costs at least as much now as it can save across the remaining increments by the triangle inequality.

The tests independently solve 72 linear programs across the twelve baseline intervals. They check minimum movement and both time extremes with and without upstream constraints. The upstream programs allocate Palm inflow explicitly within the saved five-second blocks. They agree with the reported bounds to within 0.00001. Other checks include exhaustive small examples, 400 random sets of observed portions, cross-boundary service, masks, all five scenarios and every CSV column count.

Use **Export timing limits** for 390 aggregate rows covering the 78 windows and five cases. A blank Palm field indicates unavailable upstream detail. The event-specific shortages and Palm release totals are only reported for individual five-minute intervals. Never sum overlapping windows or different scenarios. The calculation uses archived November aggregates only. It leaves the original scores, exclusions and all individual recordings untouched.

```sh
.venv-deepctm/bin/python -B scripts/sr436_plaza_arrival_limits.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_arrival_limits
node --test dashboard/tests/test_plaza_arrivals.js
```
