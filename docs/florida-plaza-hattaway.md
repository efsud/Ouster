# Westbound delay at Plaza and track coverage at Hattaway

[Open the December comparison](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&site=4&metric=delay) · [Hattaway gate lengths](http://127.0.0.1:8773/florida-westbound.html?mode=local&site=1&gate=30&metric=delay#explainLocal) · [November example](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&site=4&metric=delay&bin=4#explainLocal)

**Plaza's delay estimate improved with a local correction. Physical CTM predictions remain unchanged.** Hattaway has a much larger observed sample on a shorter segment. Its full 60 m measurement still has insufficient coverage.

## Same scoring intervals before and after

The baseline is the [Boston gate and arrival timing replay](florida-westbound-replay.md). The after column applies a separate calibration to Plaza westbound delay only. Count errors are in vehicles per five minutes. Delay errors are in seconds per vehicle. Each mean absolute error weights eligible approach intervals equally. Every original scoring interval was retained.

| Hour in America/New_York | WB entry MAE | EB entry MAE | Corridor delay MAE | Plaza WB delay MAE |
| --- | ---: | ---: | ---: | ---: |
| Nov 24, 2026 · 13:16:39 | 24.38 unchanged (52) | 20.05 unchanged (36) | 11.346 → 11.233 (109) | 3.122 → 1.585 (8) |
| Dec 10, 2026 · 14:39:20 | 22.94 unchanged (57) | 28.43 unchanged (43) | 12.878 → 12.844 (124) | 3.606 → 3.193 (10) |

The earlier model with clipped Boston demand had a December Plaza delay error of 2.37. The new estimate recovers some of the loss at Plaza. Returning to that earlier input would raise December westbound entry error from 22.94 to 91.21.

## Why the error increased

Three simulations used identical recorded signal states, routing, turning proportions and geometry. The warm-up used the first demand rate, so changing demand also affected initial queues. The November Plaza error went from 1.73 to 2.91 after correcting the Boston input, then to 3.12 after retaining some arrival timing. December went from 2.37 to 3.77 to 3.61.

The comparison tracks mass in the last 60 m by the assumed through phase at segment entry. Each group contributes its total vehicle-seconds of delay divided by **all** modeled completions during the interval. Contributions sum to the raw mean delay. The group that entered on green grew from 81.8% to 90.2% of modeled completions in November and from 83.7% to 90.7% in December, using only the scored bins. The model then underestimated delay in seven of eight November and eight of ten December intervals.

- At 13:31:39 in November the modeled completed mass rose from 33.95 to 96.00 vehicles while total delay stayed close to 213 vehicle-seconds. The model spread that delay over more completions. Average delay fell from 6.25 to 2.22 compared with 6.19 measured.
- In the [opening December interval](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&site=4&metric=delay&bin=1#explainLocal) the CTM estimated 19.66 compared with 5.31 measured. The archived through phase was unknown for 35 seconds. Vehicles that entered the segment during unknown indications accounted for 16.46 seconds of the 19.66 mean. Unknown states receive no service in the model. Excluding this interval for diagnosis only lowers current raw December MAE to 2.41 versus 2.18 under the earlier demand. The published comparison includes the interval.

The decomposition describes the simulation. The real signal could have behaved differently. Phase 2 at Plaza is an assumed through assignment. An entry during an unknown indication cannot prove the controller was red. Short observed fragments, lane use, arrival dispersion and clock alignment still limit interpretation.

## What passed the checks

We tested 44 alternatives on November. The five-lane representation, a four-lane sensitivity based on the cached FDOT inventory and a piecewise three-to-five-lane interpretation of the cached OpenStreetMap road were combined with capacities of 1,700, 2,000 or 2,300 vehicles per hour per lane. Speed alternatives used the existing 40 mph reference or the November first quartile and median of 773 classified through traversals with uninterrupted green and no observed slow sample. The lower speeds applied either inside the last 60 m or over the approach. The unchanged baseline was excluded. The gate delay reference stayed at 40 mph.

Every physical alternative increased at least one directional count MAE by more than 10⁻⁸ vehicles per interval. Some increases were very small. None passed the requested rule. The original 217-cell dynamics remain in place.

For the **separate estimate**, use the median of observed minus modeled delay on eight scored November Plaza intervals, +2.426 s/vehicle. Add this only to westbound Plaza predictions where all 300 through-phase seconds were reported. Else keep the original prediction, including missing outputs. Calibration uses no December coefficients. All counts, queues, stocks, cell densities and phase indications are unchanged. This is an experimental correction to the displayed delay and should stay outside signal optimization until it is independently tested.

- Withhold one 15-minute November block at a time and learn the median from the other blocks. Pooled MAE falls from 3.12 to 1.64 with the full-report rule, versus 1.89 applying it everywhere. This is a sensitivity check within one hour.
- On December 10, four eligible intervals improved, one worsened and five retained the original value. The 14:54:20 interval got 1.74 s/vehicle worse. The first interval stayed unadjusted. The decision to examine incomplete phase reports followed inspection of these recordings. Neither date is a blind test.

## Hattaway's visibility limit

The read-only check reproduced all original road-aligned rows. For downstream detections missing an upstream crossing, it scanned raw positions of the same session and local ID up to the downstream sample, including observations outside the lateral selection strip. On November 24, 1,366 of 1,432 incomplete tracks had no earlier point beyond 70 m. On December 10, that was 1,407 of 1,521. The median farthest upstream position for all incomplete keys was 47.0 m and 48.9 m, respectively. More lateral coverage alone cannot recover most missing crossings. Late detection, occlusion, ID turnover and driveway entries remain possible.

| Segment | November complete / downstream | Usable bins | December complete / downstream | Usable bins |
| --- | ---: | ---: | ---: | ---: |
| 70 to 10 m | 597 / 2,029 (29.4%) | 0 | 739 / 2,260 (32.7%) | 0 |
| 50 to 10 m | 1,055 / 2,029 (52.0%) | 8 | 1,301 / 2,260 (57.6%) | 9 |
| 30 to 10 m | 1,776 / 2,029 (87.5%) | 12 | 2,001 / 2,260 (88.5%) | 12 |

Each downstream crossing keeps the same original fragment, time and local key across all distances. Reselecting a fragment at the shorter gates would have switched one December case. The code prevents that switch. It never joins across a missing track. Entry counts use upstream crossing time. Traversal delay uses downstream crossing time. Each shorter segment has its own CTM observer at an existing cell boundary, with free time equal to that segment's length divided by 17.8816 m/s. The three observers do not change flow or the original score mask.

The final 20 m yielded count MAE of 43.96 and 29.12 vehicles per five minutes and delay MAE of 3.43 and 2.58 seconds per vehicle, respectively. These measure performance over the final cell only. They cannot establish the delay, volume accuracy or extent of a queue upstream. Retain the original 60 m exclusion until better independent coverage exists.

## Reproduction

The local gate and Westbound CTM archives must be present. Only aggregate outputs are saved under ignored paths. From the repository root run

```sh
.venv-deepctm/bin/python -B scripts/sr436_local_evidence.py nov
.venv-deepctm/bin/python -B scripts/sr436_local_evidence.py dec
node scripts/sr436_local_study.cjs train
node scripts/sr436_local_study.cjs publish
node --test dashboard/tests/test_local_approaches.js dashboard/tests/test_westbound.js
```

Use **Westbound CTM → What changed → Plaza delay + Hattaway gates**. Select a marker or use the two buttons below the map. The local export contains 768 rows, with distinct lengths, observation and eligibility fields. Regression checks reproduced all three prior simulations. A second calculation with the dashboard engine, the same timed demand and its inner gate setting checked both shorter locations, all 217 cell densities and the remaining original results. Numerical agreement and browser tests verify implementation only.
