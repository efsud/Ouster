# How sensitive is the Plaza signal result to excluded observations?

[Open the Essex example](http://127.0.0.1:8773/florida-westbound.html?mode=clock&assumption=continuous&date=nov&dir=westbound&metric=delay&site=3&bin=6#missingDelay) · [Whole hour at Plaza](http://127.0.0.1:8773/florida-westbound.html?mode=clock&assumption=continuous&date=nov&dir=westbound&metric=delay&site=4&bin=0#missingDelay) · [Signal assumptions](florida-plaza-clock-results.md) · [Where the time went](florida-plaza-vehicle-time.md)

**Keep the timed physical CTM.** Allowing a reported Plaza green to continue until yellow across selected missing reports lowered November's corridor delay error. Even the most unfavorable values for the excluded comparisons cannot reverse that sign if we hold the two simulations and scored observations fixed. The same argument shows **higher westbound delay error in the second half hour**. The two directional count results are sensitive to the missing observations.

## What would change the conclusion?

These comparisons use the November 24, 2026 recording beginning at 13:16:39 in America/New_York. The first six intervals informed the study. The last six check whether the result continued. All changes below are the assumed-green scenario minus the timed CTM. A negative change favors the assumption. Delay units are seconds per vehicle. Count units are vehicles per five minutes.

| Measure | Scored / possible | Scored change in hour MAE | Possible change over all intervals | First half range | Last half range |
| --- | ---: | ---: | ---: | ---: | ---: |
| Corridor delay | 109 / 168 | −0.2445 | −0.1934 to −0.1239 | −0.2295 to −0.1039 | −0.1574 to −0.1439 |
| WB delay | 61 / 84 | −0.0762 | −0.1035 to −0.0072 | −0.2199 to −0.0285 | +0.0130 to +0.0141 |
| EB delay | 48 / 84 | −0.4585 | −0.2834 to −0.2406 | −0.2391 to −0.1794 | −0.3277 to −0.3019 |
| WB entries | 52 / 72 | −0.0003 | −0.0137 to +0.0133 | −0.0190 to −0.0112 | −0.0083 to +0.0377 |
| EB entries | 36 / 72 | −0.1108 | −0.2471 to +0.1363 | −0.2283 to +0.2283 | −0.2658 to +0.0442 |
| Plaza WB delay | 8 / 12 | −0.6950 | −0.4634 to −0.4634 | −0.9304 to −0.9304 | +0.0037 to +0.0037 |
| Essex WB delay | 10 / 12 | +0.0445 | −0.2953 to +0.3695 | −0.6647 to +0.6647 | +0.0742 to +0.0742 |

The official comparisons still use exactly the same scored intervals. Westbound entry MAE rose from 22.230 to 22.249 in the later check. Plaza westbound delay MAE rose from 2.844 to 2.850 there. Either violates the selection rule. Full-hour Plaza MAE fell from 3.122 to 2.427, compared with 1.585 using the separate experimental adjustment fitted to all eight scored intervals. That adjustment was unavailable prospectively. The assumed green never advanced to December.

## Why these ranges hold

Let a and b denote the fixed timed and assumed-green predictions for one interval. For **any** reference y shared by the two predictions, the triangle inequality gives

    −|b − a| ≤ |b − y| − |a − y| ≤ |b − a|.

The difference in errors can be small even when both predictions are very wrong. Keep the sum S of the changes in absolute error on scored intervals. For excluded intervals, add the distances between the predictions to get U. If every interval had one reference and we gave all N intervals equal weight, the change in MAE would lie between (S − U) / N and (S + U) / N. Boundary counts supplied as model inputs are never predictions and are outside N.

For corridor delay, 109 observed comparisons contributed S = −26.6550. The remaining 59 could move the sum by at most 5.8403 in either direction. Dividing the two limits by 168 gives the full-hour interval above. The scored change instead divides S by 109. The different denominators explain why the scored change can lie outside the range.

These are sensitivity limits. They do not give a confidence level or a new score. They assume the scored measurements stay fixed and that one comparable reference exists per excluded interval. They cannot correct selective visibility within a scored interval, a bad gate, a shifted clock, or a change to the simulated population. Independent choices of y need not be physically compatible between intervals. Any additional constraints can narrow the limits.

## What would the missing vehicles at Essex need to show?

In the five minutes starting at 13:41:39, Essex westbound had 86 complete crossings out of 184 detections. Mean delay on those 86 was 0.995 s/vehicle, compared with 19.097 for the timed CTM and 23.085 with assumed green. The sample did not meet the 50% visibility requirement. Those are the revised road-gate observations for delay. The separate count eligibility check had 81 of 165 on the earlier strip.

Suppose the 86 measured crossings had mean d and K additional full crossings had unknown mean u. A tie between the two models occurs when the combined mean equals their midpoint m = (a + b) / 2. Therefore

    u = m + 86 × (m − d) / K.

A greater unknown mean favors the assumed green at Essex because that prediction is higher. The inequality reverses when the trial predicts less delay. The same formula with either prediction replacing m gives the unknown mean needed to match that prediction exactly.

| Assumption about the incomplete detections | Additional K | Outside sample | Match timed CTM | Equal error | Match assumed green |
| --- | ---: | ---: | ---: | ---: | ---: |
| All made full crossings | 98 | 0 | 34.98 | 38.73 | 42.47 |
| At most 100 sampled entries plus full starting storage | 48.8 | 49.2 | 51.00 | 56.51 | 62.02 |
| At most 109 adjacent-frame entries plus full starting storage | 57.8 | 40.2 | 46.03 | 50.99 | 55.95 |

The last three columns are seconds per vehicle for the additional group. The second and third rows use the largest K each count would allow. Each assumes the upstream count is complete. The segment can hold 34.8 vehicle equivalents under the CTM lane and density assumptions. Use the smaller of the downstream total and the entry count plus that storage, then subtract the completed sample size. A smaller K raises the mean needed for a tie here. Neither count supports all 184 crossings without some further explanation. Fractional limits come from continuous model storage. No fraction of an actual track has been added.

The [gate comparison](florida-gate-storage.md) uses a consistent strip at both gates for the sampled entries. The second count uses the mapped carriageway on adjacent frames. Its timing convention can also change the interval total. These are two scenarios from the same sensors. We vary only the upstream count and keep the 184 downstream detections fixed. A side entry, missed detection or ID change could invalidate the comparison. A delivery pause and a delivery correction window overlapped these five minutes. Before the receipt-time adjustment the count was 68 of 162 and mean delay was 1.019, with 294 covered seconds. The analysis keeps the existing adjusted bins. The absolute sensor clock has not been verified.

## Inspect the diagnostics

On **Westbound CTM**, choose **Plaza signal gaps · Nov 24**, then **Check the impact of missing data**. The shortcuts cover 16 of the 57 low-visibility intervals where modeled delays differed by more than 10⁻⁸ s/vehicle. These include five at Hattaway westbound, one at Essex westbound and ten at Boston eastbound. Thirteen carried clock or delivery flags. Five modeled differences were under 0.005 s/vehicle. The yellow-only control has no such changes. The [Hattaway partial-path check](florida-hattaway-bounds.md) uses additional observed distances and remains separate.

- **Export interval checks** includes 336 rows covering all seven sites, two directions, 12 intervals and both assumptions. For each metric a blank paired change preserves an exclusion. Each excluded comparison has an error radius in its own units. Boundary count radii are blank. Scenario columns give the additional group size, outside count, required unknown mean for each model, the tie and which side favors the assumption.
- **Export ranges** includes 186 rows covering both assumptions, three time windows and 31 scopes. Each carries the scored and possible support, known sum, excluded radius and both endpoints. The ranges never feed the CTM or replace observations.

With the existing local aggregates available, the following commands check the inputs, produce the private map file once and verify the two exports.

```sh
python -B scripts/sr436_plaza_missing_delay.py
python -B -m unittest dashboard.tests.test_missing_delay
node --test dashboard/tests/test_missing_delay.js
```

The tests independently reach each range endpoint by using the same reference for both models in every excluded interval. Other checks cover 2,000 synthetic mean comparisons, stale files, time alignment, gate counts, cell storage and every exported row. These tests establish arithmetic and software behavior only.
