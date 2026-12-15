# SR-436 CTM review · What changed at Plaza and Hattaway?

[Compare the November models](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#modelChoice) · [Check the last 30 minutes](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&metric=delay&site=4&bin=0&window=later#modelChoice) · [Open the December map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=0#overview)

**We kept the 217-cell physical CTM.** None of the new physical alternatives reduced Plaza westbound delay error while preserving count accuracy in each direction and corridor delay accuracy in the later half of November 24. The map keeps the experiments available for comparison. The older Plaza adjustment remains a separate estimate.

## What the decision turned on

Mean absolute errors use the same eligible five-minute observations. Entry errors are vehicles per five minutes. Delay errors are seconds per vehicle. Corridor delay pools eligible approach intervals from both directions equally. It measures local delay across the network. It does not measure an end-to-end journey.

| Recording and comparison | WB entries | EB entries | Corridor delay | Plaza WB delay |
| --- | ---: | ---: | ---: | ---: |
| Nov 24 · timed CTM | 24.3794 | 20.0452 | 11.346 | 3.122 |
| Nov 24 · assumed green through selected gaps | 24.3792 | 19.9344 | 11.101 | 2.427 |
| Nov 24 · separate delay adjustment | 24.3794 | 20.0452 | 11.233 | 1.585 |
| Dec 10 · timed CTM | 22.9409 | 28.4327 | 12.878 | 3.606 |
| Dec 10 · separate delay adjustment | 22.9409 | 28.4327 | 12.844 | 3.193 |

- **The full hour hides the problem.** [Assuming green continued](florida-plaza-clock-results.md) during selected missing reports helped in the first half. In the last half, westbound count error rose from 22.230 to 22.249 and Plaza delay error rose from 2.844 to 2.850. The assumption uses later signal reports. It cannot establish what the signal actually displayed.
- **A slower start on green shifted the error.** Both [3.42 and 6.84 second release ramps](florida-plaza-discharge-results.md) improved Plaza delay over the full hour. Both raised westbound count error. The yellow-only control left simulated traffic unchanged. None of these experiments lost eligible intervals or failed the vehicle balance check.
- **The earlier adjustment has its own limitation.** It adds 2.426 seconds to selected Plaza westbound delay estimates using the whole November calibration hour. It changes no flows or queues. In December its average error fell, but the first half got worse (4.48 → 4.78) and the second improved (2.73 → 1.61).

No new physical alternative qualified for December. December 10 was already reviewed. The archive contained no further independent full hour with all necessary gate, signal and demand evidence. These results describe recorded replays. Independent field accuracy remains unknown.

## Where to look on the map

**Plaza Entrance.** Correcting the upstream Boston count changed when and how many vehicles arrived. The [five-minute charts](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4#detail) show when the model overpredicted and underpredicted delay. In the five minutes starting at 13:31:39 the model spread a similar total delay over more vehicles and predicted 2.22 seconds per vehicle against 6.19 observed. In a later signal gap the model held traffic that the recording showed moving.

The [middle 20 m cell](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&cellId=133#overview) contained the largest time discrepancy. Fully observed paths alone spent about 2,712 vehicle-seconds there, against 1,870 in the entire timed simulation. Check [arrival timing](florida-plaza-coverage.md) and the [Palm Springs right turn](florida-palm-turn.md) before assuming it is simply a capacity problem. The mapped turn misses the classifier’s radius by about 2.8 m. Its true volume and signal permission are unknown.

**Hattaway Dr.** Only 597 of 2,029 downstream detections in November and 739 of 2,260 in December could be followed over the entire 60 m. In December, 1,407 of the 1,521 incomplete tracks had no earlier position beyond the upstream gate under the same local identifier. A wider lateral filter cannot restore those positions.

[Inspect the December tracks by length](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&gate=30&bin=3#hattawayBounds). Over the **same pavement**, the extra December tracks took 0.51 seconds longer over the final 20 m and 1.27 seconds longer over the final 40 m, after balancing the five-minute groups. This suggests the complete tracks underrepresent slower traffic. The [partial-time check](florida-hattaway-bounds.md) cannot recover the missing portion. All 60 m Hattaway westbound scores remain excluded.

## Why the same five minutes can have a count score and no delay score

[Essex westbound, November 24 at 13:36:39](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=3&bin=5#overview) illustrates the two checks. The entry strip linked 51 of 99 downstream detections to an upstream crossing, just above the 50% requirement. The CTM predicted 107.545 entries against 71 recorded, a signed error of +36.545 vehicles. The delay strip linked 51 of 104, just below 50%. Both delay values are visible, but neither contributes to the score for that interval.

[Plaza westbound, December 10 at 14:49:20](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=3#detail) had all 300 seconds of phase coverage. The separate adjustment therefore appears. Only 56 of 116 tracks linked both gates, so the adjusted delay is excluded too. In the [next five minutes](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=4#overview), 97 of 184 linked both gates. Here the signed delay error changed from −0.341 to +2.085 seconds per vehicle. This overshoot explains why the first half got worse despite a smaller error over the hour.

## Read the seven-site comparison

1. Open **Westbound CTM** and expand **Why we kept the timed CTM**. The three time buttons change the comparison table only. Select a model link to see its map. The dashboard’s older **Boston gate + arrival timing** mode compares an earlier baseline with the current timed CTM.
2. Choose direction, metric and interval. Select any intersection and **Five-minute charts and exclusions**. Use **Back to the map** to keep that selection. The recorded hours use America/New_York. Signal assignments at Renaissance and Plaza remain provisional. Geometry is approximate.
3. In the expanded model comparison, export **168 rows** for that date. Each intersection has two directions and twelve intervals. The CSV includes observations, model predictions, coverage and signed errors (model minus recorded). Positive means overprediction. Blank errors mean the pair was excluded. Keep those cells blank. The top export button continues to download the active study’s original file.

The [export code](../dashboard/static/florida-ctm-choice.js) uses the full 60 m data, even when viewing a shorter segment. Count and delay coverage have separate columns because the [gate audit](florida-directional-gate-audit.md) changed only the delay strip at Cranes Roost and Essex westbound. The counts supplied at Boston westbound and Cranes Roost eastbound earn no prediction credit. For the original coverage checks and score formula see [the timed replay](florida-westbound-replay.md). The [comparison tests](../dashboard/tests/test_ctm_choice.js) check the masks, timestamps, balance, signed errors, split windows and model labels.
