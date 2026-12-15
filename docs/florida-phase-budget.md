# What a five-second signal edit actually changes

[Inspect the Boston example](http://127.0.0.1:8773/florida-simulation.html?preview=6#greenBudget) · [Inspect Renaissance](http://127.0.0.1:8773/florida-simulation.html?preview=2#greenBudget) · [Return to recorded signals](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=eastbound&phase=6)

**At six intersections the existing transfer changes how many seconds lack a reported indication on at least one phase.** The displayed change in SR-436 green can be correct even when an unobserved interval also grows or shrinks. The editor now shows both effects for all eight phase IDs. Keep these comparisons as hypothetical schedules. There is no recommended controller change.

[Check other transfer intervals in the same cycles](florida-phase-slots.md). Two pairs at Hattaway can preserve the missing indications and explicit opposing red when transferring time to the side street. None passed both checks for an increase to SR-436.

## Boston Avenue, one cycle

The dashboard's opening example delays the Boston cycle by ten seconds and transfers five seconds to SR-436. The offset rotates the pattern without changing any duration. The transfer repeats five more seconds of a state with both arterial greens, and five fewer seconds of a state with both side-street greens.

| Phase | Baseline green | Edited green | Why it matters |
|---|---:|---:|---|
| 2 | 119 s | 124 s | Westbound through |
| 6 | 129 s | 134 s | Eastbound through |
| 4 | 37 s | 32 s | Through traffic arriving from the south |
| 8 | 26 s | 21 s | Through traffic arriving from the north |
| 5 | 19 s | 19 s | Its unknown duration falls from 29 to 24 seconds |

The cycle still lasts 228 seconds. The two arterial greens gain five seconds **at the same time**. The model supplies no green service during an unknown indication. Phase 5 is explicitly red during the arterial interval and unknown during the shortened side-street interval. The extra red time in the repeating scenario gives no new information about the recorded light. Duration totals alone cannot establish its actual clearance or sequence through the gap.

## The same +5 s transfer across the corridor

Each row is a separate example using the existing November 24 template. Change the green transfer to **+5** in the editor to reproduce it. Only Boston starts with that transfer selected. The offset can be zero when inspecting durations. Times below are local to America/New_York.

| Intersection | Source start | Cycle | Phases gaining 5 s | Phases losing 5 s | Unknown seconds before → after |
|---|---|---:|---|---|---|
| Cranes Roost | 13:34:58 | 223 s | 2, 6 | 4 | No change |
| Hattaway Dr | 13:49:57 | 230 s | 2, 6 | 4, 8 | P7 31 → 26 |
| Renaissance Dr | 13:52:36 | 233 s | 2, 6 | 3, 8 | P1 38 → 33 |
| Essex Ave | 13:41:38 | 231 s | 2, 6 | 8 | P4 29 → 24 |
| Plaza Entrance | 14:08:16 | 274 s | 2, 6 | 4, 8 | P1 63 → 58 and P4 197 → 202 |
| Palm Springs Dr | 13:57:38 | 231 s | 2, 6 | 8 | P5 37 → 32 |
| Boston Ave | 13:31:10 | 228 s | 2, 6 | 4, 8 | P5 29 → 24 |

- **Renaissance** takes time from the north approach's left and through phases together. Phase 4 is unknown throughout this selected cycle. The current model omits the approach from the south because it has no supported profile. The source cycle occurs after the opening 620-second gap. Recovering early reports did not change the selected cycle.
- **Plaza Entrance** illustrates why a single total can hide a problem. Five fewer unknown seconds on Phase 1 offset five more on Phase 4. The per-phase table keeps those two changes separate. Both Plaza and Renaissance use assumed assignments.
- **Essex** preserves the two arterial phases' different green totals. One starts with 123 seconds and the other with 144. Their [observed shared endings](florida-phase-edges.md) do not imply equal green lengths.
- **Cranes Roost** keeps each phase's unknown duration fixed. Phases 3 and 7 remain unreported for the full 223 seconds. Confirming whether the controller uses those IDs would materially improve the interpretation.

## What was verified

Each template exactly matches one contiguous slice of the retained November 24 clock between two recorded green onsets of the same reference phase. Rebuilding it with the original selection code gives identical choices. The uncalibrated and calibrated November editors use the same seven templates. The partial-channel recovery did not add a single indication inside any selected slice. A repeating cycle remains a scenario, including at its boundary. At Essex the repeated start differs from the following recorded instant in the availability of phases 3 and 7. At Plaza that happens on phases 4 and 5. No directly conflicting known colors appeared at those boundaries.

| Intersection | Transfer range in seconds | Nonzero edits checked | Edits changing unknown durations | Seconds with a missing phase in source cycle | Seconds with all eight explicitly red |
|---|---:|---:|---:|---:|---:|
| Cranes Roost | −72 to +12 | 84 | 0 | 223 | 0 |
| Hattaway Dr | −47 to +15 | 62 | 62 | 82 | 9 |
| Renaissance Dr | −136 to +5 | 141 | 141 | 233 | 0 |
| Essex Ave | −81 to +7 | 88 | 88 | 204 | 0 |
| Plaza Entrance | −125 to +25 | 150 | 150 | 237 | 4 |
| Palm Springs Dr | −66 to +14 | 80 | 80 | 231 | 0 |
| Boston Ave | −66 to +6 | 72 | 72 | 102 | 0 |

Every one of the 677 individual nonzero transfers preserves the cycle length, the ordered sequence of eight-channel states, the duration of each reported yellow and fully explicit all-red interval, and the set of phases with reported green. No simultaneous reported arterial and side-street through greens appeared. The screen checks these through groups only. Gaps can hide other combinations. Zero explicitly all-red seconds means the complete eight-channel evidence did not establish one.

Of those transfers, 593 change at least one phase's total unknown seconds. The other 84 are at Cranes Roost. All 3,300 allowed nonzero offset inputs rotate the existing cycles. Offsets a whole cycle apart can produce identical schedules. These are clock checks, with no traffic forecasts or claims about field operation.

For each phase, multiply the requested transfer by the difference between its green indicators in the two selected states. Repeat with the unknown indicators to obtain the missing-duration change. This is why concurrent phases can gain time together and why an unknown interval can change even when that phase gets no new green. No unreported status is relabeled in the recording.

The 15-second minimum applies to the shortened state in the scenario editor. Actual phase use, ring and barrier plans, pedestrian timings, controller minimums and clearance requirements remain unverified. Keep field implementation separate from this offline sensitivity analysis.

## Reproduce locally

Run `node scripts/sr436_phase_budget.cjs` on the archived November inputs. The command checks the timing engine and saved phase hashes before comparing the editor clocks. It writes a private aggregate file and rejects a different existing result. Run `node --test dashboard/tests/test_phase_budget.js` and `python -m unittest dashboard.tests.test_phase_budget` for the clock and independently rebuilt template checks. The existing engine, recorded phases, CTM comparisons and scores remain unchanged.
