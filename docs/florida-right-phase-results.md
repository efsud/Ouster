# What happened when right turns slowed on SR-436?

**Keep the timed CTM.** Slower right turns brought westbound delay a little closer to the recording at Plaza and Renaissance. The improvement did not extend to the corridor. Over the last half hour, delay error and westbound count error both increased.

[Westbound comparison](http://127.0.0.1:8773/florida-westbound.html?mode=right&date=nov&dir=westbound&metric=delay&site=4&bin=0#overview) · [Eastbound count errors](http://127.0.0.1:8773/florida-westbound.html?mode=right&date=nov&dir=eastbound&metric=count&site=4&bin=0#overview) · [Renaissance signal gaps](http://127.0.0.1:8773/florida-westbound.html?mode=right&date=nov&dir=westbound&metric=delay&site=2&bin=0#dischargeFocus) · [Palm Springs side streets](http://127.0.0.1:8773/florida-westbound.html?mode=right&date=nov&dir=eastbound&metric=delay&site=5&bin=0#dischargeFocus)

## How to read the comparison

In **Westbound CTM**, choose **Right-turn speeds** under **What changed**. Select a site and interval in either direction. The arrow goes from the timed model to the rejected trial. Both simulate the same demand and signal reports. Use **Explain count and delay errors** to compare predictions with observations and see which intervals had enough evidence. The speed and phase section gives the samples for each arm and separates side traffic. Time is local to America/New_York.

| November 24, 2026 | Pooled delay error, s/vehicle | Eastbound count error, veh/5 min | Westbound count error, veh/5 min |
|---|---:|---:|---:|
| First 30 min | 11.06031 → 11.05991 | 24.72473 → 24.72284 | 26.88698 → 26.87363 |
| Last 30 min | 11.60649 → 11.60815 | 15.36573 → 15.36447 | 22.23013 → 22.23635 |
| Full hour | 11.34593 → 11.34660 | 20.04523 → 20.04366 | 24.37944 → 24.37663 |

The table gives mean absolute errors. The extra digits show why the fixed decision changed between halves. Differences this small are weak evidence for any real traffic effect. Delay covers the last 60 m of each approach. The 109 delay, 36 eastbound count and 52 westbound count observations were identical for both runs. Each eligible five-minute observation receives equal weight. Cranes Roost eastbound and Boston westbound supply demand. They receive no count score. The November hour already informed calibration. We did not run the rejected trial on a December recording.

### One five-minute example

[At Plaza westbound, 13:46:39–13:51:39](http://127.0.0.1:8773/florida-westbound.html?mode=right&date=nov&dir=westbound&metric=delay&site=4&bin=7#errorLedger), the recording contains 118 eligible entries and 1.597 seconds of average delay. The prediction changed from 184.14 to 183.65 entries and from 0.166 to 0.260 seconds of delay. Both errors fell in that interval. The model still overpredicted entries by about 66 vehicles.

## What the local tracks support

The [measurement protocol](florida-right-phase-protocol.md) used the inbound axis of the last cell and required a stable green on the assumed phase. A turn can pass this test without ever entering the central 25 m circle used in the [previous check](florida-movement-timing-results.md). This is why Plaza westbound now has a speed sample. Neither check verifies a stop line, a turn on red or a downstream vehicle identity.

Of 1,658 classified right turns, 117 in the early half and 134 in the later half passed the speed checks. Six of the 27 modeled approaches met the minimum early sample across multiple intervals. The first-half 85th percentile limited the right-turn sending speed. No other approach inherited a limit.

| Approach | Early / later tracks | Trial speed, m/s | Later P85 for comparison, m/s |
|---|---:|---:|---:|
| Essex eastbound | 25 / 25 | 9.19 | 8.23 |
| Plaza westbound | 45 / 41 | 7.49 | 7.47 |
| Plaza eastbound | 7 / 9 | 5.91 | 7.82 |
| Palm Springs eastbound | 10 / 13 | 7.34 | 6.78 |
| Palm Springs from the south | 14 / 12 | 7.01 | 6.00 |
| Boston eastbound | 6 / 12 | 8.26 | 7.38 |

## Missing signals and queues

Of [94 phase changes stamped after the poll label](florida-phase-receipts.md), 91 had initialized reports. Twenty-eight passed the bracket, order, repeat and freshness checks. Those 28 left no unknown tick after their change receipt. The other 63 failed those checks. **No new seconds were supported.** The phase-only case therefore reproduces the baseline, and the combined case reproduces the speed trial. The solver withholds service while the color is unknown. This can overstate delay.

- At Plaza, P2 and P6 remained unknown for 71 and 108 seconds. Westbound delay error went from 3.1223 to 3.1063 s/vehicle and count error from 31.55 to 31.16 vehicles per five minutes.
- At Renaissance, P2 and P6 remained unknown for 248 and 476 seconds. Westbound delay error went from 1.7553 to 1.7533, but count error rose from 17.43 to 17.72. No local speed limit qualified there. Changes propagated from other sites.

Across 13 modeled side approaches, simulated delay per completed traversal rose from 170.27 to 171.45 seconds. Mean congested through-path length barely changed, from 52.97 to 52.96 m. Unadmitted traffic rose from 876.04 to 888.61 vehicles. At Palm Springs from the south, the queue measure reached its 60 m limit in both runs. Looking at queue length alone would miss the extra demand waiting outside.

## Why another copy of the same signal report adds no seconds

A poll labeled *b* can contain a channel update received later at *u*. Suppose the next valid poll at *c* repeats that update, with *b < u < c*. The [original decoder](../scripts/build_florida_simulation.py) already assigns the reported color to every one-second sample from *u* up to but excluding *c*. The repeat rule can only add unknown seconds inside that same interval. There are none. A gap before *u* still requires evidence of the earlier color.

[Tests of the actual decoder](../dashboard/tests/test_right_receipt_identity.py) verified this identity in 864 synthetic combinations of phase ID, transition, receipt timing, polling interval and sampling alignment. Missing, stale or widely separated confirmations provided no additional colors. Zero added greens means there is no sample for estimating the accuracy of newly inferred greens.

| November 24 | Longest P2 gap (s) | Longest P6 gap (s) | Both unknown, total (s) |
|---|---:|---:|---:|
| Cranes Roost | 14 | 14 | 31 |
| Hattaway | 10 | 10 | 24 |
| Renaissance | 166 | 166 | 248 |
| Essex | 14 | 14 | 32 |
| Plaza Entrance | 31 | 17 | 50 |
| Palm Springs | 10 | 12 | 15 |
| Boston | 10 | 14 | 30 |

These are runs of unknown seconds on the retained clock. At Renaissance, P6 was unavailable throughout all 248 missing P2 seconds. At Plaza the channels were both unknown for 50 of 71 missing P2 seconds. Even where one channel survives, [their colors sometimes differ](florida-joint-phases.md). Synchronized controller events and confirmed movement assignments would help resolve these gaps.

## How much confidence do the samples support?

Only 251 of 1,658 classified right turns passed the speed screen. The first half contributed 24, 21, 24, 25, 17 and 6 observations across its six five-minute intervals. The second half contributed 24, 26, 19, 29, 22 and 14. Of 28 approaches, four had no classified right turn and another eleven supplied no eligible speed despite having classified turns.

The largest first exclusion was **707 tracks with a pause or reversal in projected progress** during the first run inside the terminal cell. That can happen when vehicles wait, follow a curved path or have noisy positions. Another 251 failed the clock interval ratio check and 102 lacked three consecutive points inside the cell. These checks precede the signal test. Their counts cannot tell us how many of those vehicles also encountered red. Hattaway from the north had 231 classified turns and no usable speed. The progress test alone excluded 159.

Across the 24 approach and half-hour combinations with a usable speed, original and processed receipt times gave identical 85th percentiles. The largest difference from the SDK estimate was 0.185 m/s. Agreement on elapsed time cannot establish absolute synchronization. At Plaza westbound, 45 and 41 tracks covered every five-minute interval. Eastbound samples covered only four early and three later intervals, with the speed percentile shifting from 5.91 to 7.82 m/s.

### How the small changes cancel

In **Turn speeds, phase gaps and side streets**, open **Which movements changed delay error?** to inspect the selected approach or download all 168 intervals. Across the 109 scored pairs, the through component added 0.005564 s/vehicle to absolute error. The left and right components reduced it by 0.001747 and 0.003141. The net increase was 0.000676. These contributions split the modeled change in completed traffic and delay seconds against one observed approach average. They do not identify movement-specific field errors.

Recomputing the full-hour averages after excluding one site at a time met all three accuracy requirements in only 2 of 7 checks. Excluding three consecutive five-minute bins at a time met them in 3 of 10. These overlapping checks illustrate sensitivity to coverage. The full sample and original rejection still govern.

A useful next experiment would measure complete right-turn paths through surveyed approach and departure gates. Record stops and turning speeds separately, with synchronized signal events and independent turning counts. Estimate speeds on one recording, freeze the gate and service rules, then evaluate both directions and side queues on another recording.

## Checks and next evidence

The original and trial runs preserved the signal history and all 217 cells. The maximum vehicle balance discrepancy was below 3.1 × 10⁻⁹ vehicles including external queues. Browser exports retain all 168 site, direction and interval rows. The separate evidence download includes all 336 approach intervals, with blanks for the omitted approach. The movement download covers 972 modeled movement intervals. These are checks on a historical simulation.

To distinguish actual right-turn discharge from approaching a queue, obtain surveyed stop lines and turn paths, movement permissions and synchronized controller event records at Plaza and Renaissance. Reserve a separate, unreviewed recording for evaluation. Keep experimental signal plans offline.
