# Plaza clock sensitivity results

[Why some signal seconds remain unknown](florida-plaza-phase-support.md) · [Fixed test protocol](florida-plaza-clock-protocol.md) · [The long gap on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay&bin=6#plazaRecovery)

**Retain the timed CTM.** Assuming Plaza’s two through greens continued until their respective yellow receipts lowered the whole-hour delay error on November 24. In the second half, westbound count error and Plaza westbound delay error both rose. The indication history also remains uncertain. These comparisons illustrate the sensitivity of a simulation to missing inputs. They do not authorize a change to the signal record.

## Results on the same five-minute observations

Counts are vehicles per five minutes. Delays are seconds per vehicle. All entries below are mean absolute errors. In each row compare the timed physical model with the conditional replay. The earlier empirical estimate remains separate.

| Period | WB count | EB count | Corridor delay | Plaza WB delay |
| --- | ---: | ---: | ---: | ---: |
| First 30 minutes | 26.88698 → 26.86431 | 24.72473 → 24.72473 | 11.06031 → 10.79102 | 3.40032 → 2.00477 |
| Last 30 minutes | 22.23013 → 22.24903 | 15.36573 → 15.14414 | 11.60649 → 11.38453 | 2.84437 → 2.84986 |
| Whole hour | 24.37944 → 24.37916 | 20.04523 → 19.93444 | 11.34593 → 11.10139 | 3.12235 → 2.42732 |
| Separate estimate, whole hour | 24.37944 | 20.04523 | 11.23308 | 1.58476 |
| Whole-hour pairs | 52 | 36 | 109 | 8 |

Replacing only ten missing phase-seconds with yellow produced identical physical results to the timed baseline. Both clocks prohibit service on those indications. The continuity case added 26 conditional green seconds on phase 2 and 58 on phase 6. No other signal changed. The five selected windows used future receipts, making the test retrospective.

### One interval explains the apparent Plaza gain

At 13:41:39 Eastern the observed Plaza westbound mean was 3.862. The timed simulation gave 9.770 and the conditional simulation gave 4.188. This one interval reduced the sum of absolute errors by 5.582. At 13:51:39 the mean was 7.798, with model predictions of 4.399 and 4.377. That error rose by 0.022. The net change divided by eight accounts for the 0.695 reduction in MAE. Only four Plaza pairs qualified in each half.

### The tiny whole-hour count change conceals a tradeoff

At Cranes Roost westbound, the change in absolute entry error over intervals 6, 7 and 8 was −0.54394, +0.84234 and −0.29840 vehicles. The three effects cancel over the hour. The first improvement fell in the first half while both subsequent changes fell in the second half. Renaissance had two small decreases of 0.00732 each. The combined westbound change over the last 28 scored pairs was an increase of 0.01890 vehicles per five minutes. Reducing eastbound error cannot compensate for it under the separate directional safeguard.

## All seven sites

Each cell gives timed → conditional MAE. A dash means no eligible paired error. The outer count inputs supply demand. Low visibility keeps Hattaway’s full westbound 60 m segment out of the scores. A short segment remains a separate measurement.

| Intersection | WB count | WB delay | EB count | EB delay |
| --- | ---: | ---: | ---: | ---: |
| Cranes Roost | 38.277 → 38.277 | 10.360 → 10.399 | Input | 26.890 → 26.890 |
| Hattaway Dr | — | — | 24.443 → 24.443 | 7.310 → 7.310 |
| Renaissance Dr | 17.433 → 17.431 | 1.755 → 1.755 | — | — |
| Essex Ave | 19.569 → 19.569 | 5.906 → 5.950 | — | — |
| Plaza Entrance | 31.545 → 31.545 | 3.122 → 2.427 | 16.771 → 16.771 | 5.850 → 4.811 |
| Palm Springs Dr | 15.132 → 15.132 | 17.404 → 17.404 | 18.922 → 18.590 | 14.422 → 13.628 |
| Boston Ave | Input | 16.568 → 16.568 | — | — |

## Implementation checks

The run fixed 30 input and source fingerprints before advancing. Both first-half outputs, support masks and scores were saved before the simulation continued. The original 217 cells, entry gates, profiles, measurement clocks and all eligible pairs were preserved. The network admitted 6,100 vehicle equivalents to its accounting including external queues. Maximum mass discrepancy in the conditional replay was below 3.1 × 10⁻⁹ vehicles. The final external backlog was 889.67. No simulation for December was run.

The first two commands below are for a fresh local copy of the frozen inputs. With results present use `verify` and the tests. Verification reconstructs both clock variants from the signal summary and compares the existing results without advancing the solver.

```sh
node scripts/sr436_plaza_clock_study.cjs freeze
node scripts/sr436_plaza_clock_study.cjs run
node scripts/sr436_plaza_clock_study.cjs verify
node --test dashboard/tests/test_plaza_clock_cases.js dashboard/tests/test_plaza_clock_study.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_clock_study
```
