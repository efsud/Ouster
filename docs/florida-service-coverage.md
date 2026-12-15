# Does each turn get a green in the November CTM?

**Four movements at Boston lose all reported green in the repeating scenario.** The original November 24 clock contains green on both affected channels. This difference matters when interpreting the small improvement in simulated arterial delay in the [coordination experiment](florida-sandbox-results.md). The experiment cannot establish that a new plan would serve all approaches.

On the computer running the dashboard, open [Boston from the north](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=N&site=6&metric=delay&period=full#service), [Plaza from the north](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=N&site=4&metric=delay&period=full#service) or [Renaissance from the south](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=S&site=2&metric=delay&period=full#service). Selecting a site or approach also changes the map. The expanded section always covers **13:16:39–14:16:39 America/New_York on November 24, 2026** with the same recorded Boston arrival timing. It stays fixed when switching scenarios or selecting five-minute bins. Use the download in this section for the movement table.

## What entered the model?

The network has 28 possible inbound approaches at the seven sites. The November sample supports 27. The approach from the south at Renaissance had no classified movements. Its three slots are blank in the model. Six other slots have zero share on active approaches. Neither case establishes a prohibited movement or an absence of real traffic.

| Movement | Classified tracks | Slots with a positive share |
|---|---:|---:|
| Through | 23,749 | 25 |
| Left | 2,751 | 26 |
| Right | 1,658 | 24 |
| Total | 28,158 | 75 |

For example, the model splits traffic from the north at Boston in proportions 9/226 through, 121/226 left and 96/226 right. The through and right movements both depend on P8. The left movement uses P3. These are fixed full-hour shares. The sample includes several motor vehicle classes. One trip can appear at more than one site.

The calibrated geometry takes its turn counts from the classified movement summary. The editor's original arterial counts differ on all 14 main approaches and have a different purpose. The check uses the same sample as the calibrated CTM on all 27 modeled approaches. It also verifies that all assigned phases agree between the editor and the calibrated geometry. Agreement documents what the software assumes. Independent confirmation of lane permissions, protected turns and actual right-turn behavior would require additional evidence.

## Why the two baselines differ

The table shows green seconds and unknown seconds separately for three clocks.

- **Original** uses the recorded indications before the earlier recovery of reports.
- **Retained** uses the variable phase history in the current CTM. Every known color in the original is preserved. Of 23,622 unknown seconds summed once per active site and phase, 1,722 were recovered, all at Renaissance. The remaining 21,900 stay unknown.
- **Repeated** uses the unedited repeating reference from the [offline experiment](florida-sandbox-clocks.md). It tiles one selected window at each site. Its 5,152 unknown phase-seconds reflect that selection and repetition. Repetition adds no observations.

There are 46 distinct active site and phase pairs. Of the 75 positive movements, 51 share their assigned phase with another positive movement. Summing green times down the movement table double counts those signals. A missing indication cannot authorize CTM service. It remains distinct from a reported red.

### Why a missing delay can coexist with a full queue

Each arrow compares the retained variable replay with the repeating reference. Both simulations have the same demand and separate warm-ups. Differences combine the change in phase history with the starting traffic state. No action by the learned policy is involved.

| Approach | Completed delay, s per vehicle | Mean queue, m | Vehicles outside at hour end |
|---|---:|---:|---:|
| Boston from north | 231.25 → unavailable | 60.00 → 60.00 | 122.79 → 252.46 |
| Boston from south | 306.98 → unavailable | 57.29 → 60.00 | 35.91 → 138.54 |
| Plaza from north | 210.83 → 266.29 | 60.00 → 60.00 | 99.09 → 123.29 |
| Plaza from south | 770.08 → 103.00 | 47.16 → 11.77 | 4.00 → 0.00 |
| Renaissance from north | 130.78 → 96.22 | 36.26 → 27.28 | 0.00 → 0.00 |
| Renaissance from south | No approach split | — | — |

At Boston, P8 and P4 have 399 and 356 seconds of green in the original hour. Over the repeated hour, each has zero reported green and 342 unknown seconds. This blocks modeled through and right service on both approaches. P3 and P7 still have 475 green seconds each. The model gives each approach one shared lane. Average stored traffic exceeds 99.99% of modeled storage on each arm. North and south left-turn service falls from 65.35 and 27.68 to less than 0.01 vehicle-equivalent each.

The stop-line total includes mass already in the approach after warm-up. Delay uses only mass tagged on entry to the final 60 m during the hour and subsequently discharged. It divides that mass's total excess travel seconds above free flow by its completed mass. Both repeating Boston side approaches fall below the 0.000001 vehicle threshold for that division. Blank delay cannot be read as zero. The queue proxy covers at most 60 m of a congested through path. It can reach that cap while vehicles continue to accumulate outside. The model approximates storage and lane sharing. These values do not establish a field blockage.

## Did other windows have more complete reports?

Start with consecutive green onsets 40–360 seconds apart on P2 or P6 in the original clock. Combine identical windows from the two channels. Keep the original [repeat checks](florida-phase-cycles.md) for valid known transitions, through conflicts, the next onset and the two complete through channels. Then require at least one reported green on every active channel. The final check also requires every active channel to report a known color throughout the half-open window.

Each pair is **all windows passing / maximum number passing without overlap at that site**. The two values answer different questions because onset intervals on different channels can overlap. Compute the maximum again after each screen.

| Site | Examined | Repeat checks | All active phases have green | All active phases fully reported with green |
|---|---:|---:|---:|---:|
| Cranes Roost | 28 / 15 | 23 / 13 | 23 / 13 | 0 / 0 |
| Hattaway | 29 / 15 | 26 / 14 | 25 / 13 | 0 / 0 |
| Renaissance | 22 / 12 | 4 / 2 | 4 / 2 | 0 / 0 |
| Essex | 28 / 15 | 25 / 13 | 19 / 11 | 0 / 0 |
| Plaza Entrance | 26 / 16 | 8 / 5 | 1 / 1 | 0 / 0 |
| Palm Springs | 28 / 15 | 21 / 12 | 21 / 12 | 2 / 1 |
| Boston | 29 / 15 | 22 / 12 | 14 / 7 | 0 / 0 |

Of 190 site windows, 129 pass the original screen and 107 also have green on all active phases. Only two overlapping Palm Springs windows pass the final screen. Both also have known colors on active channels at the next onset. This test leaves out unused phases. Even complete active reporting cannot verify controller settings, conflicts outside the model or sufficient green for a queue.

For the selected 203-second Plaza cycle, some active indication is unknown during 29 seconds, involving P1, P4, P5 and P8. At Renaissance, P3 or P8 is unknown during 7 of 206 seconds. Additional inactive channels have missing indications. Treat these separately when assessing signal coverage. The checks keep the existing phase relationships, selected windows and scores intact. No alternative cycle was simulated here.

## Reproduce the audit

Use the existing local archives and the [offline study instructions](florida-sandbox-run.md). The generator reads sealed results, verifies the original, retained and repeating clocks, checks the same demand and reconciles both runs. It does not call a training job. Run from the repository root.

```sh
node scripts/sr436_service_coverage.cjs
node scripts/sr436_service_coverage.cjs --publish
node --test dashboard/tests/test_service_coverage.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_service_coverage
```

Publication creates a separate ignored local file and refuses to replace different data. The Python check independently rebuilds the windows and their maximum disjoint counts, then checks the clocks and movement totals against the sealed ledgers.

The 84-row CSV preserves three slots for each approach. A missing approach has blank model data. A zero share has a numerical zero. Exterior arrivals, ending backlog and accumulated waiting apply to external sources only. The offered amount equals the served amount plus the amount held by downstream supply. An offer can be repeated on later seconds. Accumulated waiting and excess travel are in vehicle-seconds. Opening exterior mass plus arrivals minus admitted mass reconciles ending backlog at approach level. The [original timing protocol](florida-sandbox-protocol.md) describes the rest of the accounting.
