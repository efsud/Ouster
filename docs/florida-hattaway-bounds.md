# What incomplete tracks tell us about Hattaway westbound delay

[December example on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&gate=30&bin=3#hattawayBounds) · [November hour](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=1&bin=0#hattawayBounds) · [Frozen method](florida-hattaway-bounds-protocol.md)

**In two December intervals, measured parts of tracks by themselves took more time than the CTM allowed for the entire approach, even using the largest sample and pooling all movements.** A third interval depends on how we group tracks. This flags where to check the model and the population of vehicles it represents. The recordings leave the actual 60 m delay uncertain in every interval.

## One example

At 14:49:20 on December 10, the downstream gate saw 170 westbound detections over five minutes. Only 71 had a continuous 60 m crossing. Another 37 had the last 40 m, another 37 had the last 20 m and 25 lacked even that much. These groups do not overlap.

Suppose each detection represents a different vehicle that covered the full 60 m, and the CTM describes the mean for these vehicles. The timed CTM predicts 4.551 seconds of delay per vehicle. Add 3.355 seconds of reference travel time and multiply by 170. Using unrounded inputs gives a total of **1,344.02 vehicle-seconds**. The recorded parts of the paths already require **at least 1,658.96 vehicle-seconds**. Even allowing zero time for every unobserved part leaves a shortfall of at least 314.93 vehicle-seconds.

For just the 108 tracks visible over 40 m or more, matching the model would require the 37 incomplete tracks to take an average of **−19.80 seconds** on the missing first 20 m. By comparison, the 71 complete tracks took 2.98 seconds on that stretch. Missing time alone cannot explain this comparison under the assumptions above.

A vehicle entering partway along the approach may never have crossed the first gate. Different identities can be assigned to parts of a path. A partial track may be harder to classify. The simulation also represents a different mix of turns and through traffic. Any of these can make the assumed comparison inappropriate. This test cannot distinguish those explanations from a CTM delay error.

## How sensitive is the conclusion to the sample?

The 70, 50 and 30 m starting gates all end at the same 10 m gate. Use its crossing time in America/New_York to define the five-minute interval. Include all longer observations in each successively larger sample. A conflict means the modeled delay falls below a conservative lower bound on the mean for that sample. Other intervals remain inconclusive.

| Date and sample | Detections | Conflicts in first six | Last six | Full hour | With reference-speed assumption |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nov 24 · at least 40 m | 1,055 | 3 | 1 | 4 | 5 |
| Nov 24 · at least 20 m | 1,776 | 2 | 0 | 2 | 4 |
| Nov 24 · all downstream | 2,029 | 0 | 0 | 0 | 3 |
| Dec 10 · at least 40 m | 1,301 | 4 | 2 | 6 | 7 |
| Dec 10 · at least 20 m | 2,001 | 2 | 1 | 3 | 4 |
| Dec 10 · all downstream | 2,260 | 2 | 1 | 3 | 4 |

The main test allows zero time for a missing stretch. For the final column only, require the missing stretches to take at least their travel time at 17.8816 m/s (40 mph). This is a modeling assumption. The test leaves all recorded speeds alone. Time spent on the last 20 m is also part of the last 40 m, so adding the two totals would exaggerate the delay. The [method](florida-hattaway-bounds-protocol.md) explains how to get a lower bound from these overlapping summaries, first pooling them and then using the existing movement labels and the ten-second delay split.

### Where the December result is strongest

All downstream detections are included. The CTM and both bounds use seconds per vehicle on the same hypothetical 60 m journey.

| Interval start · New York | Full / downstream | Timed CTM | Pooled bound | Bound using group information | Minimum shortfall in vehicle-seconds using groups |
| --- | ---: | ---: | ---: | ---: | ---: |
| [14:49:20](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&bin=3#hattawayBounds) | 71 / 170 | 4.551 | 6.235 | 6.403 | 314.93 |
| [14:59:20](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&bin=5#hattawayBounds) | 74 / 200 | 3.269 | 3.601 | 3.704 | 87.00 |
| [15:19:20](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&bin=9#hattawayBounds) | 90 / 208 | 3.426 | 3.289 | 3.444 | 3.64 |

Treat the third interval cautiously. The margin is only 0.0175 seconds per vehicle. Pooling all movements leaves agreement possible. In November, the strongest conflict for the 20 m sample started at 13:36:39. Including even detections without 20 m of measurement removes that conflict.

## How to inspect and reproduce the check

Open the Westbound CTM map, choose **Plaza delay + Hattaway gates** and select Hattaway westbound. Choose **Check missing travel time at Hattaway**. Each time button sets the map to the same five minutes. The upper map can show shorter segments. The lower bound always refers to the full 60 m. **Export time checks** downloads all 72 combinations of date, interval and sample, including original exclusions. A negative remaining time budget means the model falls short even before adding any unobserved time. A positive budget is only an upper limit on the time available for the missing parts.

The [earlier coverage analysis](florida-plaza-hattaway.md) found full crossings for 597 of 2,029 and 739 of 2,260 detections. No interval met the original 50% visibility condition. All 24 full-length delay intervals remain excluded. No entries, timings, trajectories, cell states, corridor scores or gate definitions changed. The November procedure was frozen in `8325140` before the December calculation. December was previously reviewed and remains a diagnostic check.

With the original local evidence, movement, cohort and replay archives available, the following commands verify the two analyses and the separate map file. They leave existing results in place. Private inputs and exports stay local.

```sh
python -B scripts/sr436_hattaway_bounds.py nov
python -B scripts/sr436_hattaway_bounds.py dec
python -B scripts/sr436_hattaway_bounds_map.py
python -B -m unittest dashboard.tests.test_hattaway_bounds dashboard.tests.test_hattaway_bounds_map
node --test dashboard/tests/test_hattaway_bounds_map.js
```

Fixed examples and randomized nested samples test the time bounds. The export test compares every row to the saved calculation. Browser checks include both dates, all gate choices, the original seven map pins, local-time labels and failure of a stale optional comparison. These checks verify the software and arithmetic. Independent evidence of complete travel paths would still be needed to score Hattaway's full approach.
