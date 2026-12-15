# Can changing the transfer intervals preserve the missing signal data?

[Open the seven-site comparison](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=1&dir=eastbound&phase=6#transferCheck) · [See the original timing editor](http://127.0.0.1:8773/florida-simulation.html?preview=1#greenBudget) · [Review the original cycle choices](florida-phase-budget.md)

**No tested transfer to SR-436 passed both evidence checks in the seven selected November 24 cycles.** Two interval pairs at Hattaway Dr passed in the reverse direction, from SR-436 to the side street. That distinction concerns the quality of the available signal record. It gives no reason to change traffic timing.

We tested two conditions. First, keep every unknown indication on the original second and phase ID. Second, require explicit red on the opposing channels during both intervals that exchange time. For example, if a side-street status is missing while SR-436 has green, the record cannot confirm that the side street was red.

[Checking the rest of the November hour](florida-phase-cycles.md) found one separate Essex event that permits transfers in both directions under the same tests. Its two reference phases cover the same recorded event. No disjoint window at Essex reproduced it.

## Why the choice of interval matters

**Boston Ave.** An alternative pair has complete phase reports in both intervals. Taking one second out of the arterial interval and putting it into the later side-street interval leaves every phase's total unknown time unchanged. It also shifts the intervening states by a second. Across the eight channels, ten phase-and-second positions change between known and unknown. Comparing only total missing time would overlook that shift.

**Cranes Roost.** Two pairs preserve the exact missing positions, including the pair currently selected in the editor. Phases 3 and 7 remain missing throughout. Neither pair establishes that those opposing channels were red. A controller phase inventory could establish if they were unused.

**Hattaway Dr.** A 62-second interval has simultaneous green for phases 2 and 6. Two later intervals, 13 seconds with phases 4 and 7 green and three seconds with phase 4 green, meet both evidence checks. These durations describe particular combinations of all eight phase colors. They are only portions of the full phase greens. Neither interval can donate time under the editor's 15-second donor floor. Both can receive time. No clearance, minimum green or pedestrian plan has been field verified.

## Results in the fixed source cycles

Each row counts pairs of distinct intervals with a possible nonzero transfer. The last two columns require both exact preservation of unknown states and explicit opposing red. A pair can be eligible to transfer time in either direction, depending on which interval has time to give.

| Intersection | Pairs tested | Same missing duration per phase | Same missing seconds | Both checks, to SR-436 | Both checks, to side street |
|---|---:|---:|---:|---:|---:|
| Cranes Roost | 3 | 2 | 2 | 0 | 0 |
| Hattaway Dr | 6 | 2 | 2 | 0 | 2 |
| Renaissance Dr | 2 | 0 | 0 | 0 | 0 |
| Essex Ave | 9 | 1 | 0 | 0 | 0 |
| Plaza Entrance | 7 | 0 | 0 | 0 | 0 |
| Palm Springs Dr | 5 | 2 | 0 | 0 | 0 |
| Boston Ave | 5 | 1 | 0 | 0 | 0 |
| **Total** | **37** | **8** | **4** | **0** | **2** |

The 37 pairs include the seven original choices. Allowing every permitted whole-second amount produces 2,033 site, pair and amount combinations, including the [677 original choices](florida-phase-budget.md). Of 190 combinations that increase green for both SR-436 directions, 14 keep all unknown indications in place. All 14 are at Cranes Roost and none pass the opposing-red check. The remaining 1,843 combinations give time to a side street. Of those, 94 pass both checks. They represent two receiving intervals at Hattaway with 47 possible amounts each. These totals do not measure the probability of improving delay.

## What the test holds fixed

1. Start with the selected contiguous source slice for each intersection. Keep the same cycle length and anchor at zero offset. Use maximal consecutive intervals with identical eight-channel states. Only two interval lengths may change, by equal and opposite whole seconds. Existing signals and controller assignments stay untouched.
2. Require both arterial through phases 2 and 6 green together in the arterial interval and at least one of phases 4 or 8 green in the side interval. Reject yellow in either interval. Exclude any reported green among phases 3, 4, 7 and 8 during the arterial interval, or among 1, 2, 5 and 6 during the side interval. The additional red check requires every one of those opposing channels to report red in its corresponding interval.
3. Preserve the order of reported phase combinations, durations of reported yellows and complete all-red intervals, simultaneous edges, absent greens and the donor floor. A shared green ending does not make the starts or lengths equal. At Plaza Entrance only one jointly active complete reference cycle had equal Phase 3 and Phase 8 green. Screening for an equal change on that pair as a sensitivity check leaves the result unchanged. It does not establish a controller rule.
4. Compare the missing time for each phase and then compare each second. Equal total missing time requires identical sets of missing IDs in the two exchanged intervals. Keeping missing positions fixed also requires the missing set to stay unchanged throughout the intervening intervals. We checked both conditions against every generated clock.
5. Limit the interpretation to these seven selected cycles and this two-interval design. Other recorded cycles, supported combinations of additional phase intervals, or a verified controller inventory could change the result. The comparison makes no change to any simulation input, active editor default, KPI or field signal.

## Reproduce locally

Run `node scripts/sr436_phase_slots.cjs --publish` after the original timing checks. The read-only comparison in the November phase tab is linked to the archived clocks. Local reports stay outside Git. The tests in `dashboard/tests/test_phase_slots.js` include synthetic timing cases, source consistency and competing intervals. An independent reconstruction from the original phase sequences checked all 2,033 combinations. No traffic simulation or December evaluation was needed.
