# Can the 60 m segment explain the difference between counts?

[Inspect Boston westbound at 13:46:39](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility&bin=7#gateStorage) · [Check Essex westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=3&metric=visibility#gateStorage) · [Review the original gate audit](florida-directional-gate-audit.md)

**Boston westbound is sensitive to which minutes and counts are available. Essex westbound has a much larger unresolved discrepancy.** Both warrant checking the gate measurements and side movements before using the counts to change demand. These are conditional bounds on combined side traffic and measurement discrepancies. They cannot identify an individual missed vehicle or assign the difference to a particular gate.

The check uses November 24 only. It reads saved five-minute aggregates, with no new frame scan, track matching, model runs or changes to the published CTM scores. Entry is 70 m upstream and exit is 10 m upstream. Both are proxy locations. A positive difference means more exits than entries. Some vehicles may already have been present at the start of an interval.

[See whether the gate discrepancy recurs in both November 13 peaks](florida-gate-peak-storage.md)

## One Boston example

In the five minutes beginning at 13:46:39 America/New_York, the sampled trajectories gave **158 entries and 221 exits**. The adjacent-frame calculation gave **175 and 222**. Let each gate take any count between its two readings. Even the most favorable difference is 221 − 175 = 46 vehicles. If the segment started full and ended empty, the modeled storage of 43.5 vehicle equivalents could account for at most 43.5. At least **2.5 vehicle equivalents** remain unexplained under those assumptions. With 46 available spaces, that lower bound becomes zero. The actual storage has not been surveyed.

Four of Boston's twelve intervals passed the strict screen. Their combined minimum discrepancy was 34.0 using sampled tracks, 3.5 using frame pairs and 2.5 with flexible totals. Across the entire hour the respective values were 499.5, 377.5 and 312.5. Excluding intervals both shortens the period and permits fresh starting stocks after gaps. The difference between these results cannot be attributed to the clocks.

## Where the discrepancy persists

The middle screen requires at least 240 covered seconds, an intact entry on at least half the downstream observations, and no reported session break, sensor time step outside (0, 0.35] s or delivery pause over 1.5 s. This leaves 69 of 168 approach intervals. The strict screen additionally excludes any recorded delivery time correction window. It leaves **48 intervals on ten approaches**. Seven of the ten still have a positive minimum under flexible totals. Four other approaches lack eligible intervals. A missing comparison is left blank on the map. No phase eligibility is necessary for this conservation check.

All values below use the strict screen and vehicle equivalents. The last column is the smallest segment capacity that allows zero discrepancy throughout every retained block for at least one choice of flexible gate totals. The three discrepancy columns sum absolute residuals across retained intervals. A zero means storage could explain the totals under the given conditions.

| Approach | Bins | Model capacity | Sampled | Frame pairs | Flexible | Required capacity |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Cranes Roost EB | 2 | 34.8 | 0 | 0 | 0 | 0 |
| Hattaway Dr EB | 3 | 34.8 | 91.2 | 35.2 | 35.2 | 70 |
| Renaissance Dr EB | 0 | 34.8 | — | — | — | — |
| Essex Ave EB | 0 | 52.2 | — | — | — | — |
| Plaza Entrance EB | 6 | 34.8 | 84.4 | 15.2 | 13.2 | 48 |
| Palm Springs Dr EB | 7 | 34.8 | 45.4 | 11.2 | 9.2 | 44 |
| Boston Ave EB | 0 | 43.5 | — | — | — | — |
| Cranes Roost WB | 2 | 52.2 | 0 | 0 | 0 | 15 |
| Hattaway Dr WB | 0 | 34.8 | — | — | — | — |
| Renaissance Dr WB | 7 | 34.8 | 88.8 | 34.4 | 31.4 | 51 |
| Essex Ave WB | 8 | 34.8 | 296.4 | 211.4 | 200.4 | 199 |
| Plaza Entrance WB | 3 | 43.5 | 54.5 | 38.5 | 35.5 | 79 |
| Palm Springs Dr WB | 6 | 43.5 | 0 | 0 | 0 | 23 |
| Boston Ave WB | 4 | 43.5 | 34.0 | 3.5 | 2.5 | 46 |

At Essex westbound, intervals 2–3 and 7–12 independently require at least 36.2 and 164.2 vehicle equivalents beyond storage. Their sum is 200.4. At Hattaway eastbound, three consecutive intervals pass all checks and still require 35.2 beyond storage. The current access inventory shows no mapped mouth within this Hattaway segment under the mapping allowance. That observation alone cannot rule out movements or measurement errors. The Boston exterior approach lies beyond the mapped corridor.

## How the calculation works

1. **Keep the gate definitions consistent.** The sampled series uses the original strip for both eastbound gates and the mapped strip for both westbound gates. The published count series differs at Cranes Roost and Essex westbound because only the downstream gate was flagged. For a conservation check both gates need the same strip. The independent extraction uses consecutive raw frames on the mapped carriageway, plausible displacement and the same local ID, with a positive sensor time step of at most 0.35 s. It uses the receipt bin of the second frame. Both methods draw on the same sensors and can share errors.
2. **Keep the two series separate.** Also test a deliberately permissive case. In each bin, either gate independently takes any value between its sampled and frame-pair counts. Consequently exit minus entry lies in [smallest exit − largest entry, largest exit − smallest entry]. These intervals supply a sensitivity check. The actual counts may lie outside them.
3. **Respect finite storage through time.** Let D be exit minus entry in a bin, N the number in the segment and R the combined residual from side movements and counting discrepancies. Conservation gives `R = N_end − N_start + D`. Minimize the sum of |R| while keeping each stock between zero and model capacity S. Consecutive intervals share the same boundary stock. Each retained block starts and ends with free stock. No flow, signal or trajectory is invented across an omitted interval.
4. **Prove the minimum.** Starting with [0,S], propagate the possible stock range forward by subtracting the allowed D range. If the result lies wholly outside [0,S], pay the distance to the nearest boundary and continue there. Otherwise keep the intersection. Independently, any consecutive window with allowable total D in [L,U] requires at least `max(0, L − S, −U − S)` of discrepancy. Dynamic programming chooses disjoint windows whose bounds can be added. These lower bounds exactly matched the feasible forward cost. This also handles reversals hidden in an hourly total. At Palm Springs eastbound the frame-pair hour alone implies 51.2 beyond storage. The first eleven bins already require 59.2.

## Verification and local reproduction

The [calculation](../scripts/sr436_gate_storage.py) validates bin start times, directions, sample counts, coverage and hourly pair totals. Its private output contains 126 comparisons across 14 approaches, three screens and three count definitions. The [tests](../dashboard/tests/test_gate_storage.py) enumerate 648 small cases and independently solve linear programs for all 71 contiguous blocks, including minimum feasible storage. These are arithmetic and software checks. Physical lane availability, actual access, clock alignment, occlusion, turning paths and identity changes remain uncertain.

With the local gate aggregates and dashboard export already present, run

```sh
.venv-deepctm/bin/python -B scripts/sr436_gate_storage.py
.venv-deepctm/bin/python -B scripts/sr436_gate_checks.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_gate_storage dashboard.tests.test_gate_checks
node --test dashboard/tests/test_gate_checks.js
```

Select November 24, either direction and an intersection in the gate audit. Expand **Can the road between the gates hold enough vehicles to explain the difference?** and choose a five-minute start. The map follows the selection. The comparison table keeps the full set of eligible intervals for each screen.
