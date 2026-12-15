# SR-436 CTM review · What changed at Plaza and Hattaway?

[Compare the November models](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0#modelChoice) · [Check the last 30 minutes](http://127.0.0.1:8773/florida-westbound.html?mode=clock&date=nov&dir=westbound&metric=delay&site=4&bin=0&window=later#modelChoice) · [Open the December map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=0#overview)

**We kept the 217-cell physical CTM.** None of the new physical alternatives reduced Plaza westbound delay error while preserving count accuracy in each direction and corridor delay accuracy in the later half of November 24. The map keeps the experiments available for comparison. The older Plaza adjustment remains a separate estimate.

## What the decision turned on

Each comparison reports mean absolute error (MAE) on the same eligible five-minute observations within its recording. Entry errors are vehicles per five minutes. Delay errors are seconds per vehicle. For corridor delay, each eligible approach interval receives equal weight across both directions. This describes local delay across the network. A complete corridor journey can have a different delay.

| Recording and comparison | WB entries | EB entries | Corridor delay | Plaza WB delay |
| --- | ---: | ---: | ---: | ---: |
| Nov 24 · timed CTM | 24.3794 | 20.0452 | 11.346 | 3.122 |
| Nov 24 · assumed green through selected gaps | 24.3792 | 19.9344 | 11.101 | 2.427 |
| Nov 24 · separate delay adjustment | 24.3794 | 20.0452 | 11.233 | 1.585 |
| Dec 10 · timed CTM | 22.9409 | 28.4327 | 12.878 | 3.606 |
| Dec 10 · separate delay adjustment | 22.9409 | 28.4327 | 12.844 | 3.193 |

The four columns use **52, 36, 109 and 8** eligible intervals in November and **57, 43, 124 and 10** in December. The two boundary inputs supply demand and receive no count score.

- **The full hour hides the problem.** [Assuming green continued](florida-plaza-clock-results.md) during selected missing reports helped in the first half. In the last half, westbound count error rose from 22.230 to 22.249 and Plaza delay error rose from 2.844 to 2.850. The assumption uses later signal reports. It cannot establish what the signal actually displayed.
- **A slower start on green shifted the error.** Both [3.42 and 6.84 second release ramps](florida-plaza-discharge-results.md) improved Plaza delay over the full hour. Both raised westbound count error. The yellow-only control left simulated traffic unchanged. None of these experiments lost eligible intervals or failed the vehicle balance check.
- **The earlier adjustment has its own limitation.** It adds 2.426 seconds to selected Plaza westbound delay estimates using the whole November calibration hour. It changes no flows or queues. In December its average error fell, but the first half got worse (4.48 → 4.78) and the second improved (2.73 → 1.61).

No new physical alternative qualified for December. December 10 was already reviewed. The archive contained no further independent full hour with all necessary gate, signal and demand evidence. These results describe recorded replays. Independent field accuracy remains unknown. Before testing signal coordination, verify the provisional through-phase assignments at Plaza and Renaissance, obtain a complete independent hour of signal and gate data, and check the unchanged CTM on that hour. Keep the delay adjustment out of the simulation and reward calculation.

## Where to look on the map

**Plaza Entrance.** Correcting the upstream Boston count changed when and how many vehicles arrived. December’s Plaza westbound delay error rose from 2.368 to 3.606 s/vehicle between the earlier demand and the timed CTM. The [opening five minutes](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&site=4&metric=delay&bin=1#explainLocal) accounted for **83% of the net increase**.

The recording showed 5.31 s/vehicle. The earlier replay predicted 9.33 and the timed CTM predicted 19.66. Absolute error therefore rose from 4.02 to 14.35. Dividing that increase by ten eligible intervals gives **+1.033 of the +1.238 s/vehicle** change in the hourly mean. For 35 seconds the through-phase reports were missing. The CTM held westbound through traffic during those gaps. The actual signal state remains unknown. This example explains the size of the increase without proving its cause.

The [five-minute charts](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4#detail) show when the model overpredicted and underpredicted delay. In the five minutes starting at 13:31:39 the model spread a similar total delay over more vehicles and predicted 2.22 seconds per vehicle against 6.19 observed. In a later signal gap the model held traffic that the recording showed moving.

The [middle 20 m cell](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&cellId=133#overview) contained the largest time discrepancy. Fully observed paths alone spent about 2,712 vehicle-seconds there, against 1,870 in the entire timed simulation. Check [arrival timing](florida-plaza-coverage.md) and the [Palm Springs right turn](florida-palm-turn.md) before assuming it is simply a capacity problem. The mapped turn misses the classifier’s radius by about 2.8 m. Its true volume and signal permission are unknown.

**Hattaway Dr.** Only 597 of 2,029 downstream detections in November and 739 of 2,260 in December could be followed over the entire 60 m. In December, 1,407 of the 1,521 incomplete tracks had no earlier position beyond the upstream gate under the same local identifier. A wider lateral filter cannot restore those positions.

[Compare the three segment lengths](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&site=1&gate=30&metric=delay#explainLocal). Of those 2,260 December detections, 2,001 covered the last 20 m and 1,301 covered the last 40 m. These lengths supported delay scores in 12 and 9 of the 12 intervals respectively. Neither extends the measured path to 60 m.

[Inspect the December tracks by length](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=1&gate=30&bin=3#hattawayBounds). Over the **same pavement**, the extra December tracks took 0.51 seconds longer over the final 20 m and 1.27 seconds longer over the final 40 m, after balancing the five-minute groups. This suggests the complete tracks underrepresent slower traffic. The [partial-time check](florida-hattaway-bounds.md) cannot recover the missing portion. All 60 m Hattaway westbound scores remain excluded.

## Why the same five minutes can have a count score and no delay score

[Essex westbound, November 24 at 13:36:39](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=3&bin=5#overview) illustrates the two checks. The entry strip linked 51 of 99 downstream detections to an upstream crossing, just above the 50% requirement. The CTM predicted 107.545 entries against 71 recorded, a signed error of +36.545 vehicles. The delay strip linked 51 of 104, just below 50%. Both delay values are visible, but neither contributes to the score for that interval.

[Plaza westbound, December 10 at 14:49:20](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=3#detail) had all 300 seconds of phase coverage. The separate adjustment therefore appears. Only 56 of 116 tracks linked both gates, so the adjusted delay is excluded too. In the [next five minutes](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=westbound&metric=delay&site=4&bin=4#overview), 97 of 184 linked both gates. Here the signed delay error changed from −0.341 to +2.085 seconds per vehicle. This overshoot explains why the first half got worse despite a smaller error over the hour.

## Did the same approaches contribute to both dates?

[Inspect coverage and open the five-minute charts](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=eastbound&metric=count&site=3&bin=0&mix=east#siteMix) · [Inspect corridor delay](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=dec&dir=eastbound&metric=delay&site=1&bin=0&mix=delay#siteMix)

**The eastbound count comparison changes substantially with coverage.** In December, Renaissance Dr supplied five eligible intervals and Essex Ave supplied three. Neither had an eligible eastbound count in November. The eight intervals averaged 65.702 vehicles of absolute error. The other 35 December intervals averaged 19.914. Together they give the published December figure of 28.433.

The table compares November 24 with December 10 using the same timed physical CTM. It excludes the separate adjustment, shorter segments and hypothetical signals. The last column shows December minus November with one shared approach removed at a time. The range describes sensitivity to site selection.

| Mean absolute error | All eligible · Nov → Dec | Same weights · Nov → Dec | Shared approaches | Omit one approach |
| --- | ---: | ---: | ---: | ---: |
| EB entries · veh/5 min | 20.045 → 28.433 | 20.139 → 19.914 | 3 | −1.392 to +1.158 |
| WB entries · veh/5 min | 24.379 → 22.941 | 24.107 → 22.821 | 5 | −2.514 to +1.368 |
| Corridor delay · s/veh | 11.346 → 12.878 | 11.407 → 13.768 | 10 | +1.405 to +2.926 |
| EB delay · s/veh | 13.618 → 17.576 | 13.783 → 19.483 | 4 | +4.250 to +7.568 |
| WB delay · s/veh | 9.558 → 9.132 | 9.545 → 9.290 | 6 | −0.929 to +0.265 |

For each metric an approach is one intersection in one direction. Calculate its mean absolute error separately on each date, retaining all eligible intervals. Give that approach the smaller of its two interval counts as its weight on **both** dates. Divide the sum of weighted means by the sum of weights. A missing side receives zero weight and no error estimate. The time slots and vehicles are never paired across dates.

**The delay finding is more consistent than the count finding.** Removing one approach can reverse either directional count difference. Corridor delay error stays higher in December for every omission. Hattaway **eastbound** and Palm Springs **eastbound** contribute +1.113 and +0.877 seconds per vehicle respectively to the +2.361 difference with common weights. Hattaway westbound remains unscored. Traffic, signal coverage and the hours of day differ, so this comparison cannot establish a change in model accuracy under identical conditions.

**Export coverage** downloads 28 aggregate rows, one per intersection, direction and metric. The [calculation](../dashboard/static/florida-ctm-coverage.js) includes the eligible interval numbers for each hour. Each contribution equals the change in approach error multiplied by its share of the common weight. The omission columns recompute the change using the remaining weights. A blank indicates an unavailable comparison. The [tests](../dashboard/tests/test_ctm_coverage.js) check the masks, weights, date reversal and omissions independently of the adjustment and trial outputs.

## Read the seven-site comparison

The map links use the local dashboard and private recording summaries on this computer. If the server is stopped, run `python3 -m dashboard.server --combined-live --port 8773` from the Ouster project directory, then reopen the links. The map replays the selected recording.

1. Open **Westbound CTM** and expand **Why we kept the timed CTM**. The three time buttons change the comparison table only. Select a model link to see its map. The dashboard’s older **Boston gate + arrival timing** mode compares an earlier baseline with the current timed CTM.
2. Choose direction, metric and interval. Select any intersection and **Five-minute charts and exclusions**. Use **Back to the map** to keep that selection. The recorded hours use America/New_York. Signal assignments at Renaissance and Plaza remain provisional. Geometry is approximate.
3. In the expanded model comparison, export **168 rows** for that date. Each intersection has two directions and twelve intervals. The CSV includes observations, model predictions, coverage and signed errors (model minus recorded). Positive means overprediction. Blank errors mean the pair was excluded. Keep those cells blank. Use **Export both hours** for a two-date file. In the Plaza and Hattaway view, the shorter lengths have their own rows labeled `short segment only`.

The [export code](../dashboard/static/florida-ctm-choice.js) uses the full 60 m data, even when viewing a shorter segment. Count and delay coverage have separate columns because the [gate audit](florida-directional-gate-audit.md) changed only the delay strip at Cranes Roost and Essex westbound. The counts supplied at Boston westbound and Cranes Roost eastbound earn no prediction credit. Their input markers show demand supplied to the network. The simulation can admit fewer vehicles during a queue. For the original coverage checks and score formula see [the timed replay](florida-westbound-replay.md). The [comparison tests](../dashboard/tests/test_ctm_choice.js) check the masks, timestamps, balance, signed errors, split windows and model labels.

### Which gate does a CSV row use?

The two-hour files ending in `-by-gate.csv` report the sample used for that row’s measure. At Cranes Roost westbound, for example, the first November interval had **105 of 126** linked at the count gate and **180 of 212** linked on the delay strip. The 186 recorded entries count upstream crossings. The two fractions describe how many downstream crossings can be followed back to their respective upstream gates.

The original two-hour files put the delay fraction on both rows. This affected coverage columns for **48** count intervals at Cranes Roost and Essex Ave westbound across both dates. Each appears under four comparisons in the Boston replay. The [download adapter](../dashboard/static/florida-ctm-gate-csv.js) corrects only these sample sizes. Observations, model values, eligibility, errors and published scores stay identical. Use **Download original archive** at the bottom only to reproduce an earlier export. The 168-row comparison and November trial exports already separate count and delay coverage.
