# How many passages actually distinguish Phase 6 from Phase 2?

[Inspect the opening interval at Renaissance](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=eastbound&phase=6#phaseContrast) · [Compare Plaza westbound](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=4&dir=westbound&phase=2#phaseContrast) · [Read the passage rules](florida-phase-passage.md)

**Only five of the 107 eastbound crossings on stable Phase 6 green at Renaissance distinguish it from Phase 2.** Both channels were green for 100 of those crossings. For two others the Phase 2 indication was inconclusive. The five remaining crossings took place while Phase 2 was red, across just two stretches of traffic. The assignment of Phase 6 to eastbound remains plausible and unverified.

## What happened during the opening 620 seconds

The November 24 recording starts at 13:16:39.120 America/New_York. This comparison covers the initial gap in the retained Renaissance record and uses the additional [individual phase reports](florida-phase-recovery.md). A single-channel agreement and a comparison of competing channels answer different questions.

| Stable colors on Phase 6 and Phase 2 | Seconds | Eastbound passages | Passages per minute |
|---|---:|---:|---:|
| Green and green | 175 | 100 | 34.3 |
| Green and red | 57 | 5 | 5.3 |
| Green and inconclusive | 9 | 2 | 13.3 |
| Red and green | 0 | — | — |
| Red and red | 66 | 0 | 0.0 |

There were 313 other seconds without usable stable Phase 6 exposure. Of 269 early eastbound passages, 159 had unknown signal status and three fell near a boundary. Those 162 passages remain outside the stable-color comparison. Traffic provides no new signal seconds.

The 57 seconds of Phase 6 green with Phase 2 red came in three stretches. Times below are displayed to the whole second on the original grid and the end is exclusive.

| Local time | Seconds | Eastbound crossings |
|---|---:|---:|
| 13:18:21–13:18:37 | 16 | 4 |
| 13:21:55–13:22:18 | 23 | 0 |
| 13:25:46–13:26:04 | 18 | 1 |

Leaving out the busiest stretch leaves **one** distinguishing crossing. All five continued to the sensor center. None had a qualifying slow-to-moving transition in those intervals. With no stable seconds of the reverse color combination, a two-way comparison of passage rates is unavailable. The original westbound observation strip provided no through crossings in the opening period.

During the following 2,980 seconds, nine eastbound crossings occurred in 106 seconds with just Phase 6 green among the two channels. Five of six stretches had traffic and six crossings remain after removing the busiest stretch. Another 702 crossings occurred when both were green. Both recorded trajectory clocks gave the same counts at Renaissance.

## Results by direction

Each cell gives **crossings / seconds**. Assigned means the modeled through phase is green and the other is red. Reverse means the modeled phase is red and the other is green. The modeled phase is 6 eastbound and 2 westbound. A dash indicates no usable seconds for that contrast. The last column gives the remaining assigned crossings in the later period after removing its busiest stretch. Each row stands alone.

| Direction | Opening assigned | Opening reverse | Later assigned | Later reverse | Later, busiest removed |
|---|---:|---:|---:|---:|---:|
| Cranes Roost EB | 63 / 51 | 0 / 58 | 181 / 150 | 2 / 99 | 130 |
| Cranes Roost WB | 30 / 58 | 0 / 51 | 49 / 99 | 0 / 150 | 35 |
| Hattaway Dr EB | 22 / 38 | 0 / 19 | 157 / 226 | 0 / 165 | 130 |
| Hattaway Dr WB | 6 / 19 | 0 / 38 | 61 / 165 | 0 / 226 | 50 |
| Renaissance Dr EB | 5 / 57 | — | 9 / 106 | — | 6 |
| Renaissance Dr WB | — | No passages | — | 0 / 106 | — |
| Essex Ave EB | 33 / 28 | — | 138 / 171 | — | 114 |
| Essex Ave WB | — | 0 / 28 | — | 0 / 171 | — |
| Plaza Entrance EB | 18 / 38 | — | 73 / 93 | 0 / 22 | 41 |
| Plaza Entrance WB | — | 0 / 38 | 8 / 22 | 0 / 93 | 0 |
| Palm Springs Dr EB | 53 / 86 | 0 / 65 | 165 / 224 | 0 / 202 | 139 |
| Palm Springs Dr WB | 7 / 65 | 0 / 86 | 25 / 202 | 0 / 224 | 18 |
| Boston Ave EB | 43 / 80 | 0 / 52 | 71 / 161 | 0 / 143 | 49 |
| Boston Ave WB | 11 / 52 | 0 / 80 | 41 / 143 | 0 / 161 | 32 |

**Plaza Entrance westbound** had eight later crossings during its 22 distinguishing seconds. All eight came from one stretch. The original westbound filter at **Renaissance** provided only one later crossing during stable green, and both channels were green. At **Essex** there was no Phase 2 green with stable Phase 6 red on this support. None of these observations warrants linking the two green durations.

At **Cranes Roost eastbound**, the two passages on stable Phase 6 red both occurred while Phase 2 was green. They occurred in two different stretches. Check the measurement location, movement labels and controller mapping before interpreting individual disagreements. The rate contrast here is 72.4 versus 1.2 passages per minute of exposure. These counts cannot identify traffic violations.

## How to read and reproduce the check

- Select **November 24 · Development** on the phase map. Choose a direction and the assigned through phase. Open the passage comparison and then the Phase 2 versus Phase 6 section. Switch between the opening period, the later period and a five-minute selection. The bar always partitions observed green crossings. The table follows the event and time controls above it.
- Classify both channels on the exact same seconds using the [earlier timing and frame masks](florida-phase-passage.md). The target and the two seconds on either side must have the same supported color. The opening and later masks never borrow seconds from each other. Unknown, yellow or edge colors on the comparison phase cannot distinguish the assignments.
- Count observed movements without consulting signal color. Within each selected period, group consecutive identical color pairs into stretches. Gaps can split a cycle. Several vehicles can belong to a single platoon. Removing the busiest stretch measures concentration, with no claim that separate stretches are independent cycles.
- The table uses the adjusted trajectory clock. With original receipt times, later Essex eastbound changes from 138 to 140 distinguishing crossings. Two crossings enter the stable comparison from excluded seconds. No crossing went from one opposite-color combination to the other. Previously inferred movement assignments can use traffic from this recording. This check cannot replace the controller's movement diagram or an independent synchronized observation.
- Run `node scripts/sr436_phase_contrast.cjs --publish` after the local passage check. It verifies the frozen November input hashes, prior event counts, exposure totals and symmetry across opposing directions. The private report and optional map supplement contain aggregates only. A separate calculation verified 8,232 combinations of window, color group, event and clock. The original phase record, gate decisions and model scores remain unchanged.
