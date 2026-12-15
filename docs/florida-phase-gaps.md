# Why does the signal clock still have gaps?

[Inspect the first five minutes at Renaissance](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=westbound&site=2&phase=2&bin=1#gaps) · [Compare phase 6 for the hour](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=eastbound&site=2&phase=6#gaps) · [View the effect on modeled queues at Essex](florida-boston-phase-interaction.md)

**The biggest remaining signal gap at Renaissance lasted 166 seconds. Object frames arrived in every one of those seconds.** Two phase polls were 10.4015 seconds apart, just over the decoder's 10-second limit. When polling resumed, 30 consecutive snapshots repeated the same two earlier green updates. They gave no fresh confirmation of the green interval.

This audit explains the [existing replay](florida-phase-recovery.md). The signal indications, timing assumptions, reference data and CTM scores stay fixed. All times below are November 24, 2026 in America/New_York.

## Two events at Renaissance

| Local interval | What the recorder saved | Implication |
| --- | --- | --- |
| 13:18:40.120 to 13:21:26.120 | 1,660 object frames. The largest gap between receipts including window edges was 0.805 s. The same session recorded 104 frames between the two phase polls. | Tracking data continued to arrive during the phase gap. Frame reception alone cannot determine the signal or prove complete vehicle coverage. |
| 13:26:40.761 to 13:26:58.080 | A 17.320 s pause in frame receipts. The two adjacent frames' sensor timestamps differed by 0.101075 s. In the surrounding 35 s there were 350 frames with increasing sensor times and steps of 0.089–0.113 s. | The timestamps are consistent with delayed delivery. The existing processed trajectory snapshot still flags an observation gap here. The evidence does not establish absolute synchronization with the phase clock. |

The first event shows why a small break in polling can have a much longer effect. During an incomplete snapshot the partial decoder requires an explicit channel update within a continuous run of polls. A break longer than 10 s starts a new run. After the break both green timestamps predated the new run. The poll at 13:21:25.188 contained yellow updates stamped 13:21:24.687 for both phase IDs. The next eligible grid point in the trial was 13:21:26.120. At least one of the two assumed cross-street through signals was unknown throughout the 166 seconds.

The second event is a distinct frame timing issue. Its receipt pause overlaps the end of the initial period of incomplete phase snapshots. No frames were inserted, shifted or removed by this analysis.

### The first 620 seconds

| Component of remaining uncertainty | Westbound P2 | Eastbound P6 |
| --- | ---: | ---: |
| No earlier poll at the hour boundary | 5 s | 5 s |
| State carried from before the first partial report | 51 s | 42 s |
| Poll interval over the 10 s limit | 10 s | 10 s |
| No fresh channel update after the break | 156 s | 150 s |
| Channel report over 180 s old | 0 s | 41 s |
| Channel receipt later than poll label | 0 s | 8 s |
| Transition to an initialized snapshot | 4 s | 4 s |
| **Remaining unknown** | **226 s** | **260 s** |
| **Recovered with explicit reports** | **394 s** | **360 s** |

The original 620 seconds on each channel comprise five unbracketed seconds, ten seconds in the long poll interval and 605 seconds with incomplete initialization. For P2 the long residual gap is 10 + 156 seconds. For P6 it is 10 + 150 + 6, with six of its 41 expired seconds in this gap. The 10.4015 s interval covers ten grid points because the grid and polls have different time origins.

## Corridor coverage

Each cell below counts seconds on one phase. Summing the directions counts simultaneous missing times twice. The SR-436 direction labels remain assumed at Renaissance and Plaza. Gap counts describe contiguous unknown runs after partial recovery.

| Intersection | WB P2 original → trial | EB P6 original → trial | Remaining runs |
| --- | ---: | ---: | ---: |
| Cranes Roost | 48 → 48 | 39 → 39 | 13 |
| Hattaway | 35 → 35 | 33 → 33 | 11 |
| Renaissance | 642 → 248 | 836 → 476 | 25 |
| Essex | 35 → 35 | 32 → 32 | 11 |
| Plaza Entrance | 71 → 71 | 108 → 108 | 17 |
| Palm Springs | 31 → 31 | 27 → 27 | 10 |
| Boston | 41 → 41 | 44 → 44 | 12 |

The two through phases account for 50,400 possible phase-seconds. Of 2,022 originally unknown, explicit reports restored 754 including 494 green, 27 yellow and 233 red. The remaining 1,268 comprise 329 expired, 306 awaiting a new update after the poll break, 270 in long poll intervals, 166 with a channel timestamp later than its poll, 96 at boundaries, 93 from before the partial record and eight at the initialization change.

Of 99 remaining through-phase gaps, 71 have measured colors on both sides. Only 13 have both opposing through phases known throughout. All 13 are associated with a channel timestamp later than the poll label. At least one opposing color was missing during 1,202 of 1,268 through phase-seconds. No visible opposing through green or yellow was found in the gaps. No gap has all seven other phase channels visible throughout. Some channels may be unused. Their absence alone does not establish controller failure or permission to serve traffic.

**No extra green is supported by this check.** A green and a yellow on opposite sides of a gap do not prove that green continued throughout. Likewise, knowing both side-street through phases were red cannot establish turn conflicts, yellow durations, all-red time or cycle order. Inspect the [single hidden phase experiment](florida-phase-edges.md) for a separate check of shared endings.

## How to read and reproduce the audit

The dashboard lists the primary reason for each unknown second before and after using partial updates. The totals follow the phase and map interval. Gap rows show the entire run touching that interval, including any portion outside the interval. Select a time to inspect that five-minute interval. Select a site and direction in the comparison table to return to the full hour.

- Reproduce the strict clock with the same adjacent-poll timestamps, session and initialization rules. Separately reconstruct which partial reports could be accepted. Reconcile every known color with the retained and trial clocks. An absent pair of polls at the edge takes priority, followed by session or spacing limits, snapshot readiness, then the first invalid endpoint or an unresolved change. The recovery check can replace the broad initialization reason with a more specific channel reason. Counts across columns need not decrease for every individual cause.
- The [rolling recorder](../deepctm/florida_rolling.py) timestamps the loop before reading the signal snapshots. The [signal reader](../dashboard/signals.py) stores receipt times on individual phase updates. This ordering can produce a channel time later than the loop label. The records alone cannot establish the cause of every occurrence. A negative apparent age is insufficient evidence to shift a sensor clock.
- Check 56 channels across 12 bins against the map, 672 comparisons. Compare consecutive SDK timestamps only within the same site and session. The frame check reads original receipt times. The trajectory snapshot already uses a bounded receipt correction. These checks use the saved recording and provide no field validation.

Run after the local phase study is available. The script opens the archived database read-only, writes a separate private report and publishes a local dashboard supplement containing summaries and gap times. No credentials are required.

```sh
.venv-deepctm/bin/python -B scripts/sr436_phase_gaps.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_gaps
```
