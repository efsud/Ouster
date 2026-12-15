# Did the assumed green at Plaza move waiting to Essex?

[Plaza at 13:41:39](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&site=4&metric=delay&bin=6) · [Essex in the same five minutes](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&site=3&metric=delay&bin=6) · [Signal evidence](florida-plaza-phase-support.md) · [Accuracy checks](florida-plaza-clock-results.md)

**Most of the apparent westbound saving at Plaza was offset downstream in the simulation.** Assuming continued green during missing reports on November 24 reduced modeled time in the final 60 m at Plaza by 620 vehicle-seconds. Essex added 534 and Cranes Roost added 69. Only **20 vehicle-seconds** of net savings remained over all westbound road cells in the hour. A vehicle-second is the time one vehicle spends in a cell for one second. The CTM can move fractions of a vehicle.

These are changes in simulated traffic. There is no independent confirmation of the missing greens or of which vehicles reached Essex. The timed physical CTM remains the baseline. The assumed clock failed the later checks for both westbound entries and Plaza westbound delay.

## Inspect the changes on the map

[Westbound hour](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&metric=delay&site=4&bin=0#roadTime) · [Essex at 13:41:39](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&metric=delay&site=3&bin=6#roadTime) · [Eastbound hour](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=eastbound&metric=delay&site=4&bin=0#roadTime) · [Discharge ramp](http://127.0.0.1:8773/florida-westbound.html?mode=discharge&date=nov&dir=westbound&metric=delay&site=4&bin=0&ramp=2#roadTime)

On the **Westbound CTM** page, select **Plaza signal gaps · Nov 24** or **Green start · Nov 24 trials**. Follow **See where simulated time changed** below the selectors. Each bar compares one approach including its upstream link. The rows run in travel order. Pick a bar to return to its map marker and the paired delay error. Direction and interval controls apply to both the map and chart. The bar scale adjusts to the largest absolute change in the selection. Compare the printed values between views.

The expandable table separates the last 60 m from the link and partitions completed delay into changes in scored and excluded intervals. For example, the Essex bar at 13:41:39 shows +502.31 vehicle-seconds of occupancy time. Completed delay rose by 480.77 vehicle-seconds. The first quantity includes time spent by traffic that had yet to finish its crossing when the interval ended.

**Export road time** saves 324 rows for the selected trial, covering 27 modeled approaches and 12 five-minute intervals. It includes both directions and 13 side approaches even if the chart shows only one direction and interval. The arm letter identifies the side from which traffic approaches. An E arm carries westbound traffic. The time columns use vehicle-seconds, the mean through queues use metres and the absolute error change uses seconds per vehicle. A blank link change means no upstream link exists. A blank error change means the interval did not qualify. The main comparison downloads remain separate.

## Where the time went

The table follows westbound traffic from east to west. Each number is the conditional simulation minus the timed baseline in vehicle-seconds. A negative number means less time. Each road cell appears once, including turn pockets. The connecting segment is assigned to the approach it feeds.

| Westbound approach | Time in final 60 m | Time on connecting segment | Completed delay in scored intervals | Completed delay in excluded intervals | Eligible delay intervals |
| --- | ---: | ---: | ---: | ---: | ---: |
| Boston Ave | 0.00 | No link | 0.00 | 0.00 | 10 |
| Palm Springs Dr | 0.00 | 0.00 | 0.00 | 0.00 | 11 |
| Plaza Entrance | −619.97 | 0.00 | −619.97 | 0.00 | 8 |
| Essex Ave | +533.72 | <0.01 | +52.96 | +480.77 | 10 |
| Renaissance Dr | 0.00 | 0.00 | 0.00 | 0.00 | 10 |
| Hattaway Dr | −2.12 | −0.01 | 0.00 | −2.12 | 0 |
| Cranes Roost | +68.54 | +0.03 | +68.54 | 0.00 | 12 |
| **Whole direction** | **−19.82** | **+0.03** | **−498.47** | **+478.65** | **61** |

The columns measure two different things. Add the first two numeric columns for total time spent in the road cells. Add the next two for modeled delay on completed 60 m crossings. These totals can differ because some traffic was present when recording began and some remained when it ended. The errors on the map compare means in seconds per vehicle on matched five-minute intervals. They weight each eligible interval equally. None of the model-only calculations changes a score.

### The interval the observation check excludes

At **13:41:39–13:46:39** Eastern, the mean simulated through queue at Plaza fell from 8.73 to 3.93 m. At Essex it rose from 11.27 to 14.87 m. Both simulated maxima stayed at 40 m at both sites. These queue lengths use consecutive congested cells upstream of the stop gate, capped at the 60 m segment. They cannot establish spillback in the street.

Essex had 86 linked delay tracks among 184 downstream detections, or 46.7%. This falls below the fixed 50% rule. The simulated mean rose from 19.10 to 23.09 s/vehicle, adding 480.77 vehicle-seconds of completed delay. That interval alone accounts for 90.1% of the net Essex increase. It has **no eligible observed error**. Retaining the exclusion prevents a short or selectively observed sample from becoming a reference. Hattaway also has no eligible 60 m westbound delay interval. Its [shorter segments](florida-plaza-hattaway.md) remain separate.

[What would the missing Essex observations have to show?](florida-plaza-missing-delay.md) Under the assumption that all 98 incomplete detections made full crossings, their mean delay would have to exceed 38.73 s/vehicle for the assumed green to be closer. The two upstream counts and modeled storage both cast doubt on that assumption.

## Why a departure can miss the next green

The two simulations have identical Plaza westbound entries every second. The difference begins at service. The sensitivity allows a missing phase 2 green to continue from 13:43:49 until 13:44:15. The timed model allows no phase 2 service in those unknown seconds. The observed indication remains unknown.

| Time in America/New_York | Consequence in the physical CTM |
| --- | --- |
| 13:43:49 | The additional Plaza discharge starts. Phase 2 serves both through and right-turn movements. |
| 13:43:51 | A departure now needs at least 11 steps to cross the 11 cells leading to the Essex stop gate. Its earliest exit is 13:44:02. |
| 13:44:02 | The Essex through movement changes to yellow, followed by red at 13:44:07. |
| 13:46:09 | Three seconds of Essex phase 2 status are missing. |
| 13:46:12 | Recorded Essex green resumes. The CTM permits phase 2 service again. |

The Plaza trial discharged 6.408 vehicle equivalents under the green assumption. At most 0.851 left early enough to have a chance of reaching Essex before yellow. Of the other 5.557, some may turn away from SR-436. The frozen turn proportions and receiving rules give a **lower bound of 5.120 vehicle equivalents** assigned to the next Essex phase 2 movement with no remaining green opportunity in the same cycle.

These 5.120 equivalents account for at least 678.73 vehicle-seconds of residence on the entire 206.05 m Essex approach up to the first unknown second. Under the replay rule that permits service only on green, the bound reaches 694.09 through the return of green. Those bounds include moving time. They describe one subset of simulated traffic in the conditional case. The 533.72 vehicle-seconds above compare both simulations over the final 60 m and the full hour. Subtracting one figure from the other has no physical interpretation.

### How the bound handles turns

Every incoming route feeds the same first Plaza cell and receives the same downstream movement proportions. Through and right turns share the entire path and the phase 2 service multiplier. Right turns exit freely in this network. A receiving limit can hold back through traffic. Starting with empty cells before the common warm-up, the right-turn fraction of phase 2 offers therefore cannot exceed the inflow fraction, 105 / (1513 + 105). This argument depends on the model graph. The calculation rejects a different shared path, split or phase assignment.

For every late step, take the actual phase 2 service minus that maximum right-turn share times the offered phase 2 flow, with a lower limit of zero. At least 5.196 vehicle equivalents continue toward Essex. At its first cell, the share assigned to through and right is (1767 + 48) / (1767 + 27 + 48). The CTM uses a common receiving multiplier on that split. Multiplying gives the 5.120 bound. Multiply each step's lower bound by its remaining time to the chosen cutoff and sum for the residence bounds. No trajectory identities or inferred field turning counts enter this calculation.

## Check the time balance

For each five-minute interval, the saved density is the mean of 300 one-second cell states measured before transfers. Multiply it by cell length in km, the number of lanes and 300 seconds. Sum across cells to get total time. There are 115 cells in the final approaches and 102 on connecting road segments. The warm-up is outside the hour.

At Plaza, a separate check accumulates the difference in entries minus **all** departures from one second to the next. Both simulations start with the same vehicle stock. Sum the difference in stock before each transfer to obtain the change in time spent in the final approach. It agrees with the density calculation to within 0.000001 vehicle-seconds in all 12 intervals for every scenario. The same result follows by weighting each step's net flow difference by the number of remaining inventory samples.

For completed delay, each unit tagged at the entry gate contributes its traversal time minus 60 m divided by its reference speed. Subtract completed delay and the free-flow time of completed mass from the final-approach time integral. The remainder includes untagged traffic present at the start and the change in the accumulated ages of unfinished traffic. It can be large across a five-minute boundary. At Essex in the interval above the integral rose 502.31 vehicle-seconds and completed delay rose 480.77. Across the full hour, the difference in this remainder between scenarios was below 0.003 vehicle-seconds in each direction.

### Other approaches and controls

| November sensitivity | WB final 60 m | WB links | WB total | EB total | Cross-street total |
| --- | ---: | ---: | ---: | ---: | ---: |
| Yellow only | 0.00 | 0.00 | 0.00 | 0.00 | 0.00 |
| Assumed green continuity | −19.82 | +0.03 | −19.80 | −4269.90 | 0.00 |
| 3.42 s discharge ramp | +106.10 | −2.76 | +103.34 | 0.00 | 0.00 |
| 6.84 s discharge ramp | +204.75 | −3.31 | +201.44 | 0.00 | 0.00 |

The assumed clock changed both Plaza directions. It added 26 hypothetical green seconds to phase 2 and 58 to phase 6. The much larger eastbound change includes −3109.77 vehicle-seconds on the final approaches and −1160.13 on links. Neither direction can offset a failed accuracy check in the other. The [discharge ramps](florida-plaza-discharge-results.md) raised total simulated westbound time even though they lowered Plaza delay error. The separate empirical adjustment has no physical flow or density effect.

All 13 modeled side approaches had unchanged five-minute mean queue lengths and completed delay totals within numerical tolerance. Renaissance has no supported south arm in this mesh. No cross-street time was explicitly taken away in this signal-gap sensitivity. This result cannot be generalized to reallocating green between movements.

Each replay had the same 6,100 vehicle equivalents of demand and conserved mass within one millionth of a vehicle. End-of-hour network stock differed by less than 0.000006 vehicles and the net difference in stock on connecting links was below 0.000001. The external queues held 889.67 vehicle equivalents at the end. Their sizes agreed at each five-minute boundary. The archive lacks a one-second history of those queues, so all time totals above exclude the reservoirs. They cannot determine total network cost including waiting outside the mesh.

## Reproduction

Use the saved November cases and the matching frozen input files. The script checks both studies, writes only an ignored aggregate and refuses a different previous result. It never advances a simulation.

```sh
node scripts/sr436_plaza_vehicle_time.cjs
node --test dashboard/tests/test_plaza_vehicle_time.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_vehicle_time
```

Build the optional local chart after the original clock and discharge map packets are available. The builder checks the saved accounting and emits aggregate quantities only. The browser checks the lane counts and cell lengths and integrates the two density layers before displaying the figures. An inconsistent layer is omitted without changing the underlying replay.

```sh
node scripts/sr436_road_time_map.cjs
node --test dashboard/tests/test_road_time_map.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_road_time_map
```

The independent Python check rebuilds the cells from frozen geometry, integrates the densities and verifies every five-minute approach total, eligibility rule and timing bound. These are consistency checks within a model. Independent signal event logs, movement assignments and representative passage observations at Essex are needed to assess how much waiting actually occurred.
