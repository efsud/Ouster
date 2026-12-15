# Offline signal study for SR-436

This small simulation asks how joint signal timing changes affect **simulated** delay in both directions without pushing queues onto side streets. It uses the retained 217-cell CTM. The [shared-lane change](florida-shared-turn-results.md) and [graph pilot](florida-graph-ctm-results.md) both failed count checks. Neither enters this study. There is no controller connection and there are no detector extensions.

## Which signal actions have enough information for an experiment?

The November 24 clocks have incomplete reports at all seven sites. The sandbox repeats a different observed slice at each intersection. Its fixed reference repeats those same slices without edits. These repeating schedules differ from the measured variable-cycle replay and the [earlier timing editor](florida-signal-simulation.md). Comparing a hypothetical schedule with the actual recording would mix schedule effects with model error.

The clock library checks the original [source windows](florida-phase-cycles.md) against the original eight-channel clock. It evaluates 190 windows, some overlapping. For a candidate repeat, each through phase needs complete indications with one green onset. Reject known illegal color transitions, known through conflicts, a known color mismatch at the next reference onset or a missing through state. The other phases can still have gaps. The library keeps the whole recorded combination of phase IDs. It never uses one phase to fill another.

| Intersection | Usable windows / examined | Cycle, s | Seconds in cycle missing any indication | Permitted change besides holding |
|---|---:|---:|---:|---|
| Cranes Roost | 23 / 28 | 223 | 223 | Start 5 s earlier or later |
| Hattaway Dr | 26 / 29 | 230 | 82 | Transfer 5 s to side traffic |
| Renaissance Dr | 4 / 22 | 206 | 206 | Start 5 s earlier or later |
| Essex Ave | 25 / 28 | 221 | 47 | Transfer 5 s either way |
| Plaza Entrance | 8 / 26 | 203 | 29 | Start 5 s earlier or later |
| Palm Springs Dr | 21 / 28 | 211 | 211 | Start 5 s earlier or later |
| Boston Ave | 22 / 29 | 192 | 64 | Start 5 s earlier or later |

Each site can also hold its clock fixed. Together the seven choices give 1,458 combinations. The site clocks retain their individual periods. The offsets need not keep signal greens aligned from cycle to cycle. Candidates with a supported transfer take priority, followed by the most supported offset signs, the smallest fraction of unknown phase-seconds and the earliest source start. Pair choice uses the first admissible pair in recorded run order. Selection uses signal evidence only.

### Why keep Plaza and Renaissance on offset changes only?

At Plaza a proposed transfer in an alternative window would have repeated phase 6 in green when the next observed indication was red. That window fails the repeat check. A complete-cycle observation of equal green budgets for phases 3 and 8 gives a weak constraint on changes. Their recorded indications can differ. At Renaissance phases 3 and 8 coincide where both reported, but some channels are unknown throughout the selected cycle. The clock moves all phases together, preserving their reported relationship. Neither site supports equating P2 and P4. See the [phase comparisons](florida-joint-phases.md).

An **offset** shifts the joint pattern including its missing indications. The library requires matching green states in the five-second strips at the start and end of the hour. Otherwise cropping a cycle could add green time. The actual hour must preserve every channel's total green, yellow, red and unknown duration. Unknown positions can move in time. The no-op warm-up lasts 600 s in every case. At the join the first green may change by five seconds. A shortened green must retain at least 15 s or its original duration if already shorter. No yellow or all-red interval may be cut.

A **green transfer** shortens a complete green interval by 5 s and lengthens another by 5 s. Every state from donor through recipient must be reported on all eight channels and both endpoints must show explicit opposing red. The donor keeps at least 15 s. No partial exchange can cross an hour edge. Unknown indications stay in their original positions. For Hattaway, through phases 2 and 6 each give 5 s to simultaneous phases 4 and 7. For Essex, phases 2 and 6 exchange 5 s with phase 8. Each selected pair appears 16 times in this hour. Simultaneous phases gain or lose time together and the cycle length stays unchanged.

The original joint state order, observed yellow and all-red durations, and changes in green time for linked phases are checked over each cycle and the complete simulation. The 15-second threshold is a planning assumption. Missing reports leave some intervals unverifiable. Permitted turns, pedestrian service and actual controller constraints require independent evidence. These are offline options only.

Run `node scripts/sr436_sandbox_clock.cjs` to list admissible choices from the private November archive. The number in parentheses after an option counts seconds whose pattern of missing channels moves. `node --test dashboard/tests/test_sandbox_clock.js` exercises the timing guards on artificial signals and, when available, the archived clocks.
