# Can one phase tell us when another green ends?

[Inspect Essex on the local map](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=westbound&site=3#edges) · [Inspect Plaza Entrance](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=westbound&site=4#edges) · [See the separate full-outage test](florida-phase-outages.md)

**Essex provides a useful clue for the end of green.** When the test hid phase 2, phase 6 identified all five later endings at Essex to the recorded second. Hiding phase 6 instead gave the same five times. These are five distinct events. They do not provide ten independent checks. Neither phase revealed when the other started.

At **Plaza Entrance** the same shortcut would cut a real green short. At 14:02:55 on November 24, phase 6 went yellow while phase 2 remained green for at least 30 more recorded seconds. Phase 2 then had a five-second gap, so its exact end remains unknown. A test restricted to complete overlapping greens would miss this counterexample.

## What the five Essex endings show

Each duration is the length of an observed, uninterrupted green with both changes visible inside the test window. The duration columns were revealed after the test. Time is America/New_York, rounded down to display whole seconds on the recording grid.

| Shared end | P2 green | P6 green | How much earlier P6 started |
| --- | ---: | ---: | ---: |
| 13:59:22 | 118 s | 137 s | 19 s |
| 14:03:12 | 124 s | 169 s | 45 s |
| 14:07:02 | 141 s | 154 s | 13 s |
| 14:10:52 | 148 s | 157 s | 9 s |
| 14:14:42 | 129 s | 178 s | 49 s |

For example, assigning both phases 169 seconds at 14:03:12 would invent 45 seconds of phase 2 green. The two through channels can share a termination and still need different green budgets. At all five endings at least one side-street through indication was missing at the preceding second. This limits any check of conflicting movements and clearance.

## Evidence by intersection

A joint cycle has complete phase 2 and 6 colors and one legal green, yellow and red sequence on each when viewed as a repeating cycle. It is more restrictive than a complete pair of overlapping green periods. Each column below fixes the target in advance. Earlier conflicts count every observable partner end without a simultaneous target end, including changes outside joint cycles. Later fractions compare correct markers with all observable target ends. A dash means there were no observed target ends to score.

| Site | Joint early cycles | P2 hidden, earlier conflicts | P6 hidden, earlier conflicts | Later P2 identified | Later P6 identified |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cranes Roost | 7 | 9 | 9 | 0/5 | 0/5 |
| Hattaway Dr | 8 | 9 | 9 | 0/5 | 0/5 |
| Renaissance Dr | 2 | 0 | 0 | 0/4 | — |
| Essex Ave | 7 | 0 | 0 | 5/5 | 5/5 |
| Plaza Entrance | 2 | 0 | 1 | 0/4 | 0/4 |
| Palm Springs Dr | 6 | 10 | 11 | 0/6 | 0/4 |
| Boston Ave | 6 | 9 | 9 | 0/6 | 0/5 |

Renaissance and Plaza each had two joint cycles, below the minimum of three. At Renaissance, five earlier phase 2 endings also lacked a scorable phase 6 change. The four later phase 2 endings all lacked a scorable phase 6 comparison. The test offers no basis for filling the original 620-second Renaissance outage. The [partial report comparison](florida-phase-recovery.md) uses a different source of evidence.

## What was hidden and what counted

1. Use the strict November 24 development clock at one-second resolution. This is an internal diagnostic on a previously reviewed recording. The first 2,390 seconds are available to learn each site's relationships, followed by a 10-second guard for receipt-based decoding. The last 1,200 seconds begin at 13:56:39.120 local time. Exclude transitions crossing the window boundary.
2. Hide all later colors for one phase and retain the other's recorded clock. Test red to green and green to yellow separately in each direction. A change requires two consecutive known colors. For each pair, require coincidences in at least three distinct earlier complete joint cycles and zero observable earlier conflicts. Never count an unknown as agreement. These thresholds were fixed before scoring this test.
3. Use only the other phase's observed change to mark a possible time on the hidden channel. If either modeled cross-street through phase, 4 or 8, shows green or yellow on the implied green second, withhold the marker. Count unknown side-street indications separately. This is a limited conflict check. All-red, turn permissions and controller coordination remain unresolved.
4. Reveal the hidden colors for scoring only. A marker must coincide exactly with the recorded transition. If either reference color is missing the marker is unscorable. Count every observable target transition missed, even where the rule abstained. For comparison, also tally the result of copying every partner change unconditionally.
5. Keep every estimated marker out of the recorded layer and CTM. Click a timestamp to view the corresponding five-minute map interval. The map still compares the original phase study scenarios. Its scores do not change with this test.

| Event | Recorded target changes | Selected markers | Correct | Missed or abstained | Unconditional copy, correct / incorrect / unknown |
| --- | ---: | ---: | ---: | ---: | ---: |
| Green start | 81 | 0 | 0 | 81 | 0 / 81 / 0 |
| Green end | 63 | 10 | 10 | 53 | 16 / 42 / 5 |

The test identified 15.9% of recorded endings across both directions and no starts. No wrong markers were observed among the ten selected comparisons, all from Essex. A usable schedule would also require supported starts, offsets, order, phase compatibility, yellow and all-red timing. The test cannot recover a fully silent signal and cannot tell us what will happen before the partner changes.

The 5,261 archived phase reports in the seven site windows including decoder margins contained initialization and phase data. Individual phases supplied status and receipt time. There was no timing-plan ID in these messages. A common controller plan cannot be confirmed. The SR-436 phase assignments at Renaissance and Plaza and cross-street mappings remain assumptions. Repeating this check with controller logs from a separate period would help determine whether the Essex relationship holds under other plans.

## Reproduction

With the [local phase study](florida-phase-recovery.md) available, run the commands below from the repository root. The analysis checks the November source hash, reads the database in read-only mode and writes a separate private report and local map supplement. Tests mutate the hidden target and guard, enumerate observed changes directly from the replay and check the frozen input digests.

```sh
.venv-deepctm/bin/python -B scripts/sr436_phase_edges.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_edges
```
