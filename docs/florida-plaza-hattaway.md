# Westbound delay at Plaza and track coverage at Hattaway

[Why the timed physical CTM was retained](florida-ctm-decision.md) · [Compare all November experiments on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#modelChoice)

[Open the December comparison](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&site=4&metric=delay) · [Hattaway gate lengths](http://127.0.0.1:8773/florida-westbound.html?mode=local&site=1&gate=30&metric=delay#explainLocal) · [November example](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&site=4&metric=delay&bin=4#explainLocal)

**Plaza's delay estimate improved with a local correction. Physical CTM predictions remain unchanged.** Hattaway has a much larger observed sample on a shorter segment. Its full 60 m measurement still has insufficient coverage.

[Could unobserved travel time explain Hattaway’s delay?](florida-hattaway-bounds.md) The measured portions alone exceed the CTM time in two December intervals even with all downstream detections and pooled movement labels. A third depends on how movements are grouped. This conditional check leaves every full-length exclusion in place.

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

## Did an adjustment fitted earlier still help?

[Open the November chronological check](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay#plazaBias). This checks only the separate adjustment. The physical CTM, Boston input, through-phase assignment and full-report rule were already developed using these recordings. Holding future delays out of this one calculation cannot make the full model an independent forecast.

Use the original eligibility rules and assign delay by completion time. Subtract the timed CTM mean delay from the measured mean in each eligible **training** interval. Take the median over those intervals. In each **test** interval, add that median to the timed CTM only when 300 seconds of through-phase reports are present. Keep delay nonnegative. An incomplete phase record can contribute to the median if it passes the original 240-second minimum and other checks. The same record gets no adjustment when scored. A failed visibility check receives no error score.

**First half to second half.** Four eligible intervals supplied a median of +1.862 s/vehicle. Four of the six later intervals qualified. Plaza MAE fell from 2.844 to 1.448 s/vehicle. Three improved, none worsened, and one stayed unchanged with only 286 signal seconds. At [13:51:39](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay&bin=8#plazaBias) the observed mean was 7.798 s/vehicle, the timed CTM gave 4.399, and adding the earlier estimate gave 6.261. Absolute error fell from 3.398 to 1.536. The main map still uses the original +2.426 full-hour adjustment where applicable.

The decrease in the sum of absolute errors was 3 × 1.862 = 5.586. Dividing by 4 gives the 1.397 s/vehicle decrease at Plaza. Dividing by 57 gives the 0.098 s/vehicle decrease across the same eligible corridor pairs, from 11.606 to 11.508. Both count MAEs remained unchanged at 22.230 westbound (28 pairs) and 15.366 eastbound (18 pairs) in vehicles per five minutes. The correction has no path into the simulation. There is no predicted change in capacity, volume or queues.

**Repeat using all earlier pairs every 15 minutes.** Each test interval contributes at most once to the pooled result. Times use America/New_York.

| Test start | Earlier pairs | Added s/vehicle | Plaza test pairs | Plaza delay MAE | Corridor test pairs | Corridor delay MAE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13:31:39 | 1 | 1.412 | 3 | 4.063 → 3.122 | 27 | 11.612 → 11.507 |
| 13:46:39 | 4 | 1.862 | 3 | 2.946 → 1.705 | 30 | 11.252 → 11.128 |
| 14:01:39 | 7 | 2.313 | 1 | 2.539 → 0.227 | 27 | 12.000 → 11.914 |
| Pooled | | | 7 | 3.367 → 2.101 | 84 | 11.608 → 11.503 |

Only one pair set the first adjustment. Five of seven scored intervals improved and two with incomplete reports stayed unchanged. The half-hour and quarter-hour checks reuse observations. The smaller last-interval error does not justify increasing the saved correction.

**Sensitivity to the training sample.** Leaving out every possible block of three consecutive five-minute intervals produced ten fits. The medians ranged from +1.872 to +3.398 s/vehicle. These blocks overlap and can learn from either side of the omitted period. This range shows how much the estimate depends on which observations were available. It has no statistical confidence level.

The panel's **Export checks** download has 57 rows. The published reference covers 12 intervals, the half-hour check covers 6, the three forward checks cover 9 and the ten omissions cover 30. Each row supplies training interval numbers, shift, signal coverage, application flag, error and exclusions. Filter by study and test window before aggregating. The separate [physical discharge experiment](florida-plaza-discharge-results.md) retained the timed physical model.

```sh
node --test dashboard/tests/test_plaza_bias.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_bias
```

The browser computes these comparisons from the local November aggregates. The Python tests rebuild the interval sets, adjustments and scores independently from the archived timed CTM and compare each exported row. No simulation rerun is needed.

## Which Plaza arrivals account for the delay?

[See the three 20 m cells on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&cellId=133#overview). In the middle cell, 50 to 30 m upstream, the visible paths alone accounted for 842.58 more vehicle-seconds than the entire timed CTM. The [cell comparison](florida-plaza-cells.md) checks both half hours and periods with no clock flags.

[Inspect November on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4#plazaWaits). Select a five-minute interval or export all 12 as 36 rows, one per entry state. Each traversal uses one measured fragment from 70 to 10 m upstream. The completion time selects the interval. The entry time selects the reported phase 2 state, whose assignment to this movement is provisional. The table pools completions across the original eight scored intervals. CTM volumes are fractional because the model moves flows.

| State at 70 m | Measured completions | CTM volume | Measured delay (s/vehicle) | CTM delay (s/vehicle) |
| --- | ---: | ---: | ---: | ---: |
| Green | 565 | 851.41 | 0.71 | 0.28 |
| Red or yellow | 68 | 85.12 | 33.76 | 18.84 |
| Unknown | 14 | 7.27 | 0.52 | 67.15 |

The red or yellow group made up **10.5% of measured trips and 84.9% of measured delay**. On average they lost 7.04, 14.63 and 12.09 seconds in successive 20 m sections. Of those 68 trips, 66 exceeded 10 seconds of delay and 67 slowed to 2.5 m/s or less. Looking up the signal one second earlier or later yielded 68 and 70 red or yellow arrivals. This sensitivity check does not establish clock synchronization.

- [13:31:39 Eastern](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4#plazaWaits) had complete local phase reports. Red or yellow shares were close (9 of 104 measured, 10.17 of 96 modeled), yet these arrivals averaged 66.07 s measured versus 20.92 s modeled. The model missed long waits.
- [13:41:39 Eastern](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=6#plazaWaits) had 31 seconds without reports. The 13 measured arrivals with unknown phase averaged approximately free-flow travel time. The corresponding 4.94 modeled vehicles averaged 94.28 seconds of delay. This interval pulls the error the other way. The [recovery check](florida-plaza-recovery.md) found 71.36 seconds of modeled travel after phase reports resumed. The 13 continuous observed traversals crossed both upstream gates within the gap.

For each five-minute interval, let *p* and *q* be the measured and modeled shares of a state and *a* and *b* its two mean delays. That state's contribution to modeled minus measured delay is **(q − p)b + p(b − a)**. The first term measures the effect of different shares and the second measures different waits within that state. A state present on only one side contributes its signed delay per total completion on that side, reported separately. Sum over states before taking an absolute value. Give each eligible interval equal weight.

Across eight intervals the signed difference was −1.645 s/vehicle, including −1.775 from shares, +0.129 from waits and +0.001 from one-sided states. Errors in opposite directions cancel. Replacing only the modeled shares with measured shares **worsened MAE from 3.122 to 4.019**. On just the six intervals with 300 local reports it reduced MAE from 2.940 to 2.437. This diagnostic uses recorded outcomes, so it stays outside the CTM. All eight intervals remain in the score.

[Could a different order of simulated completions explain the error?](florida-plaza-tag-bounds.md) With one-second entries and completions held fixed, even the best possible redistribution of travel time across the hour leaves at least 2.947 s/vehicle of the 3.122 Plaza WB delay error. No recorded vehicle was matched in this check.

## Does the timing of arrivals explain some of the missed wait?

[Compare the Plaza arrival times](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay#plazaTiming). Choose a green start to see the recorded phase strip, measured traffic and physical CTM flows in five-second buckets. The download covers all 720 buckets. It separates all upstream entries from complete traversals reaching the 10 m gate. The former count the first crossing per local key, while the latter favor the most complete continuous fragment. They need not refer to the same arrivals.

For each continuous red or yellow period bounded by reported greens, keep only whole five-second buckets inside that period. Measure how many seconds each 70 m entry precedes the next green. Use the bucket midpoint for recorded counts and the original one-second flow times for the CTM. The midpoint leaves a ±2.5 s range for each measured mean before clock uncertainty. Do not treat time until green as actual delay. The through-phase assignment is provisional and the queue can persist after green.

- Of seven periods wholly within a scored five-minute interval with all local reports, six had at least one recorded and one modeled entry. Across 49 measured and 53.63 modeled entries, **the average window had arrivals 34.86 s before green in the recording and 23.32 s before green in the CTM**. The 11.54 s difference ranges from 5.26 to 15.30 s when omitting one window at a time. Moving both eligibility boundaries inward by another second left this comparison unchanged.
- The effect varies between cycles. In three windows the measured arrivals were earlier by more than 2.5 s. In two they were later by more than 2.5 s. One difference fell inside that range. Including every supported period across the hour, even those crossing interval boundaries or in excluded bins, reduced the mean difference to 6.84 s across 13 windows. Neither analysis changes scoring.
- At the [13:34:26 green](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&bin=4&metric=delay#plazaTiming) the recorded arrivals averaged 55.61 s before green versus 35.50 s modeled. At the [13:53:46 green](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&bin=8&metric=delay#plazaTiming) the difference was 42.93 s. These comparisons show a timing discrepancy. They cannot identify its source or justify shifting every arrival by one offset.

### Could the starting queue explain the error?

The pre-recording runs use the existing repeating signal templates and first-interval demand. Every case then receives the same recorded-hour demand and phases. These are sensitivity checks on November 24 only. The opening stock includes queues waiting outside the modeled links. The three error columns for the corridor use the same 52 westbound count, 36 eastbound count and 109 delay observations. Plaza uses the same eight delay observations in all four cases.

| Warm-up (s) | Opening stock (vehicles) | WB count MAE | EB count MAE | Corridor delay MAE | Plaza WB delay MAE |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 0.0 | 25.176 | 23.272 | 12.004 | 3.122 |
| 300 | 296.9 | 25.082 | 20.064 | 11.389 | 3.122 |
| **600 · current** | 427.9 | 24.379 | 20.045 | 11.346 | 3.122 |
| 1,200 | 561.4 | 24.382 | 20.048 | 11.343 | 3.122 |

The first two Plaza intervals have inadequate visibility. By the first eligible interval, the largest change in any scored Plaza delay across these runs was below 0.00002 s/vehicle relative to the current replay. The starting queue matters elsewhere in the network. None of the alternative initializations protected both count errors. The baseline remains at 600 s.

The independent replay reproduced 168 five-minute approach records and 2,604 cell-density values. It checked nonnegative stocks, finite storage, mass conservation including the external queues and separate balances on the Palm Springs–Plaza link and final 60 m. The maximum absolute balance residual was less than 4 × 10⁻⁹ vehicles. These checks verify numerical consistency only.

### Do the completed trajectories leave too soon after green?

[Open the Plaza completion ranges](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay#plazaRelease). The local download lists all 19 green periods, including five with an unobserved start or fewer than 30 consecutive green seconds. All comparisons here use the physical replay and the 60 m traversals.

Among trips completed at the 10 m gate in the first 30 seconds of green, compare the fraction completed in the first 10 seconds. In the **seven** windows wholly within fully reported, scored intervals, the model put more of its volume into the first 10 seconds in **six** cases. Average each window equally. The modeled share exceeded the measured share by 35.3 to 65.3 percentage points. Mean completion time fell 3.9 to 14.4 seconds earlier in the model. The seventh window had nearly identical shares of 33.3%. The previous arrival check used only six windows because that seventh window had very little modeled traffic arriving during red or yellow.

| November green start | Measured early share | Modeled early share | Modeled queue at green |
| --- | ---: | ---: | ---: |
| [13:34:26](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&bin=4&metric=delay#plazaRelease) | 18.2–38.9% | 80.1–98.3% | 20 m |
| [13:53:46](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&bin=8&metric=delay#plazaRelease) | 15.0–33.3% | 87.2–99.5% | 40 m |

**How the ranges work.** A bucket can straddle green start, second 10 or second 30. To minimize the early share, place every ambiguous completion as late as possible within the 30 s window or before green. Reverse these choices to maximize it. At the 10 s boundary assign the bucket to only one group at a time. If early and later counts have bounds [E₁, E₂] and [L₁, L₂], the share lies between E₁/(E₁ + L₂) and E₂/(E₂ + L₁). Require at least one guaranteed completion on each side. For the modeled group, the exact first five seconds of discharge constrain the opening bucket after allowing for all vehicles that entered before the recording. Bound mean time by placing completions at the earliest or latest permitted instant and including only the edge volumes that widen the range. These are timing bounds, not confidence intervals.

- All five windows with a modeled queue showed earlier modeled discharge. One of the other two did too. Two windows had later measured arrivals before green but earlier modeled completions after green. A mismatch in arrival time alone does not establish why service differed.
- The six differences in early share survived moving the observed gate lookup one second each way and, separately, removing as many later completions as the whole interval's non-through or unclassified total permits. The assumed through phase and actual sensor alignment remain uncertain.
- Assigning every incomplete downstream detection in the affected five-minute interval to the first ten seconds, one window at a time, left **three of seven** differences distinguishable. At 13:34:26, as few as 38 added early crossings could close the gap, with 66 incomplete detections available. At 13:53:46 even all 59 would be insufficient. These are stress tests. No missing track was reclassified or inserted into the model.
- Of the 14 periods with a known onset and 30 green seconds across the hour, ten showed higher early shares in the CTM. The mean time difference ranged from −0.2 to +12.6 s across those windows, so the wider comparison does not establish a uniform shift.

Some measured trips may never have stopped. Stop-line location, vehicle movements, upstream arrival shape and incomplete tracking can all affect these results. They motivate testing slower initial discharge from a simulated queue. They do not measure a field saturation flow or justify delaying every green.

See the [protocol for the physical discharge test](florida-plaza-discharge.md) and the [replay checks](florida-plaza-discharge-results.md).

## Hattaway's visibility limit

The read-only check reproduced all original road-aligned rows. For downstream detections missing an upstream crossing, it scanned raw positions of the same session and local ID up to the downstream sample, including observations outside the lateral selection strip. On November 24, 1,366 of 1,432 incomplete tracks had no earlier point beyond 70 m. On December 10, that was 1,407 of 1,521. The median farthest upstream position for all incomplete keys was 47.0 m and 48.9 m, respectively. More lateral coverage alone cannot recover most missing crossings. Late detection, occlusion, ID turnover and driveway entries remain possible.

| Segment | November complete / downstream | Usable bins | December complete / downstream | Usable bins |
| --- | ---: | ---: | ---: | ---: |
| 70 to 10 m | 597 / 2,029 (29.4%) | 0 | 739 / 2,260 (32.7%) | 0 |
| 50 to 10 m | 1,055 / 2,029 (52.0%) | 8 | 1,301 / 2,260 (57.6%) | 9 |
| 30 to 10 m | 1,776 / 2,029 (87.5%) | 12 | 2,001 / 2,260 (88.5%) | 12 |

Each downstream crossing keeps the same original fragment, time and local key across all distances. Reselecting a fragment at the shorter gates would have switched one December case. The code prevents that switch. It never joins across a missing track. Entry counts use upstream crossing time. Traversal delay uses downstream crossing time. Each shorter segment has its own CTM observer at an existing cell boundary, with free time equal to that segment's length divided by 17.8816 m/s. The three observers do not change flow or the original score mask.

The final 20 m yielded count MAE of 43.96 and 29.12 vehicles per five minutes and delay MAE of 3.43 and 2.58 seconds per vehicle, respectively. These measure performance over the final cell only. They cannot establish the delay, volume accuracy or extent of a queue upstream. Retain the original 60 m exclusion until better independent coverage exists.

## Do the longer tracks represent other vehicles at Hattaway?

[Inspect the November groups](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=1&gate=30&metric=delay#explainLocal) · [Compare December](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&site=1&gate=30&metric=delay#explainLocal)

Restricting observations to complete 60 m tracks selects a group with **lower mean delay on the same final stretch** in both recordings. The difference survives omitting any one five-minute interval. This is a comparison of observed samples. It cannot recover an individual vehicle's missing wait or establish the bias over all 60 m.

Hold the downstream detection, fragment and measured length fixed. Split the observed traversals of the shorter segment into those also observed crossing 70 m upstream and the additional tracks lacking that crossing. Each group contributes its own mean elapsed time minus the same free travel time at 40 mph. Keep negative values when a crossing was faster than that reference. Assign a traversal to the five-minute interval containing its 10 m downstream crossing.

| Recording | Final stretch | Also seen at 70 m, n · mean | Additional, n · mean | Difference at equal time mix | Omit any one interval |
|---|---:|---:|---:|---:|---:|
| Nov 24 | 20 m | 597 · 2.38 | 1,179 · 2.68 | +0.49 | +0.30 to +0.75 |
| Dec 10 | 20 m | 739 · 2.28 | 1,262 · 2.67 | +0.51 | +0.28 to +0.96 |
| Nov 24 | 40 m | 597 · 5.48 | 458 · 6.98 | +1.75 | +1.12 to +2.11 |
| Dec 10 | 40 m | 739 · 6.28 | 562 · 7.43 | +1.27 | +0.65 to +1.67 |

All times are seconds per vehicle. The group means weight each trip equally. To compare the groups at the same times of day, take the additional group mean minus the longer group mean in each interval. Average those differences using the smaller group size in each interval as its weight. Require 15 trips per group for that descriptive comparison. All 12 intervals qualified in each case. The omission ranges are sensitivity checks. The stricter corridor scoring criteria still apply separately. The 20 m sample includes the 40 m sample, so avoid adding the counts.

The two groups also differ in movement labels. On December 10, 96.3% of the longer tracks and 74.8% of the additional 20 m tracks were classified as through. The latter group had a lower median delay of 0.32 s compared with 0.48 s for the longer group, despite a higher mean. A shorter track may be harder to classify. The labels do not establish where a vehicle came from.

On the map choose **30 → 10 m** or **50 → 10 m**, then **Export groups · CSV**. The separate file has 96 rows covering both dates, distances, groups and all 12 intervals. It contains no individual vehicle identifiers. None of these numbers feed back into CTM inputs or corridor scores.

### How much comes from long waits?

Open **How much of the difference comes from long waits?** under either shorter gate. The comparison keeps the same trips and weights as the preceding table. For each delay D, the first part is min(D, 10) and the second is max(D − 10, 0). These add back to D, even when the measured trip was faster than the free-flow reference. A trip with 45 seconds of delay contributes 10 seconds to the first part and 35 to the second.

| Final stretch | Date | Up to 10 s | Beyond 10 s | Total gap | Through only | Grouped by entry time |
|---|---|---:|---:|---:|---:|---:|
| 20 m | Nov 24 | +0.080 | +0.414 | +0.494 | +1.052 | +0.452 |
| 20 m | Dec 10 | −0.016 | +0.528 | +0.513 | +1.603 | +0.705 |
| 40 m | Nov 24 | +0.605 | +1.143 | +1.748 | +1.721 | +1.650 |
| 40 m | Dec 10 | +0.296 | +0.971 | +1.267 | +1.338 | +1.474 |

Values are seconds per vehicle, additional tracks minus longer tracks. The first two numerical columns add to the total apart from rounding. The last two columns are separate sensitivity checks.

- **Long waits account for most of the difference.** On December 10, 76 of 2,001 observed trips over the final 20 m had more than 10 seconds of delay. All 76 included an observed speed at or below 2.5 m/s. The additional group's excess above 10 seconds contributed more than the overall difference because its first portion was slightly lower. In November, all 69 of 1,776 trips above 10 seconds included a similarly low speed. Low speed alone cannot identify the cause of a wait.
- **Through traffic also shows a difference.** Keep the original time weights and compare only tracks provisionally classified as east to west. For the last 20 m this leaves 584 longer and 826 additional tracks in November, 712 and 944 in December. Both groups retained at least 15 classified through trips per interval in all four comparisons. In December, using the through mean as a reference in each group and interval, including turns contributed −0.520 and unclassified movements −0.571 s/vehicle to the 20 m difference. For each group, multiply the movement's share by the difference between its mean delay and the through mean. Subtract the longer group's contribution from the additional group's contribution, then average with the same interval weights. These quantities combine movement frequency and waiting. Neither turns nor unclassified observations had sufficient support for a separate paired comparison. Classification depends on how much of a track is visible.
- **Timing changes the size of the gap.** Reassigning these same traversals to their shorter segment's entry interval and recalculating the time weights kept the sign positive. Every sampled point interval overlapping the measured stretches lasted at most one second. This does not verify absolute clock alignment or recover missed vehicles. The direction of the difference also varies within each hour. For example, the additional group averaged more delay in seven of the twelve 20 m intervals on each date.

The November method was frozen before applying it to December. Both recordings had previously been reviewed. No signal, model or observation was changed.

## Reproduction

The local gate and Westbound CTM archives must be present. Only aggregate outputs are saved under ignored paths. From the repository root run

```sh
.venv-deepctm/bin/python -B scripts/sr436_local_evidence.py nov
.venv-deepctm/bin/python -B scripts/sr436_local_evidence.py dec
node scripts/sr436_local_study.cjs train
node scripts/sr436_local_study.cjs publish
.venv-deepctm/bin/python -B scripts/sr436_hattaway_cohorts.py nov
.venv-deepctm/bin/python -B scripts/sr436_hattaway_cohorts.py dec
.venv-deepctm/bin/python -B scripts/sr436_hattaway_cohorts.py publish
.venv-deepctm/bin/python -B scripts/sr436_hattaway_mix.py nov
.venv-deepctm/bin/python -B scripts/sr436_hattaway_mix.py dec
.venv-deepctm/bin/python -B scripts/sr436_hattaway_report.py
.venv-deepctm/bin/python -B scripts/sr436_plaza_traversals.py
.venv-deepctm/bin/python -B scripts/sr436_plaza_breakdown.py
node scripts/sr436_plaza_cycles.cjs
.venv-deepctm/bin/python -B scripts/sr436_plaza_timing.py
.venv-deepctm/bin/python -B scripts/sr436_plaza_release.py
.venv-deepctm/bin/python -B scripts/sr436_plaza_release_report.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_release dashboard.tests.test_plaza_waits dashboard.tests.test_hattaway_cohorts dashboard.tests.test_hattaway_mix
node --test dashboard/tests/test_plaza_release.js dashboard/tests/test_plaza_cycles.js dashboard/tests/test_plaza_timing.js dashboard/tests/test_plaza_waits.js dashboard/tests/test_local_approaches.js dashboard/tests/test_westbound.js dashboard/tests/test_hattaway_cohorts.js dashboard/tests/test_hattaway_mix.js
```

Use **Westbound CTM → What changed → Plaza delay + Hattaway gates**. Select a marker or use the two buttons below the map. The local export contains 768 rows, with distinct lengths, observation and eligibility fields. Regression checks reproduced all three prior simulations. A second calculation with the dashboard engine, the same timed demand and its inner gate setting checked both shorter locations, all 217 cell densities and the remaining original results. Numerical agreement and browser tests verify implementation only.
