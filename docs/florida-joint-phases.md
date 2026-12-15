# Can one signal phase fill another phase’s gaps?

**No replacement qualified on November 24.** Across the seven SR-436 intersections, copying another phase would either contradict recorded indications or rely on too little evidence. The timed CTM retains every known color and leaves unresolved intervals unknown. It withholds service during those intervals, which can overstate delay.

[Plaza Entrance · compare P6 with P2](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&targetPhase=2&sourcePhase=6#jointSignals) · [Renaissance Dr · compare P4 with P2](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=2&bin=0&targetPhase=2&sourcePhase=4#jointSignals) · [Renaissance Dr · P3 and P8](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=2&bin=0&targetPhase=8&sourcePhase=3#jointSignals)

## What the records support

The archived November 24 phase replay was independently rerun from 5,261 saved polls including the source margins. It reproduced the existing original and recovered histories at all seven sites. That is 201,600 phase-seconds in each history. The check used the original session filtering and receipt-time conventions. It does not establish synchronization with the controller or a verified movement diagram.

| Site and assumed direction | Phase | Originally missing | Already recovered from that phase | Remaining unknown |
|---|---|---:|---:|---:|
| Plaza westbound | P2 | 71 s | 0 s | 71 s |
| Plaza eastbound | P6 | 108 s | 0 s | 108 s |
| Renaissance westbound | P2 | 642 s | 394 s | 248 s |
| Renaissance eastbound | P6 | 836 s | 360 s | 476 s |

These are the same seconds used in the [movement report](florida-movement-coverage.md). Only original coverage determines which five-minute observations can be scored. Recovery counts come from the existing [direct-report procedure](florida-phase-recovery.md). This audit added no colors or scored observations.

## Why seemingly good substitutes fail

Each row compares original reports at the same site and second. A false green means the source was green when the target was red or yellow. A missed green means the target was green when the source was red or yellow. Red versus yellow also counts as a discrepancy. Seconds with one or both channels unknown are excluded from these comparisons.

| Site | Proposed copy | Jointly known | Different | False green | Missed green |
|---|---|---:|---:|---:|---:|
| Plaza | P4 → P2 | 1,262 | 1,068 | 125 | 911 |
| Plaza | P6 → P2 | 3,471 | 321 | 276 | 45 |
| Renaissance | P4 → P2 | 355 | 277 | 0 | 272 |
| Renaissance | P6 → P2 | 2,764 | 350 | 350 | 0 |
| Renaissance | P3 → P8 | 2,639 | 0 | 0 | 0 |

At **Plaza**, P6 is available in only 21 of the 71 missing P2 seconds. It is green for 16 of those 21 seconds. We cannot observe P2 in those gaps. The 276 false-green seconds elsewhere explain the risk of treating P6 as a substitute. The other 50 seconds are missing on both channels.

At **Renaissance**, reports on P3 and P8 agree whenever both are available. Only one complete jointly known red → green → yellow → red sequence is visible in the first half and none in the second. Even after direct recovery the two channels are absent together for all 617 remaining missing seconds. Copying P3 would add zero coverage. The higher support after recovery also reveals **69 more disagreements** between P6 and P2, raising the total to 419.

## How the test works

1. For each site and each of eight target phase IDs, compare the seven other channels as possible sources. The direction matters because copying A into B and copying B into A have different consequences for missing and green time.
2. Use the **first 30 minutes** of original observations to require exact simultaneous agreement, all three colors, and at least two complete target sequences with both channels continuously known. A missing second interrupts a sequence. Count starts only across adjacent known seconds. No phase or clock from another site is used.
3. Keep that rule fixed. Check the last 30 minutes separately. For a substitute to remain plausible it must pass both halves and must not contradict any additional reports recovered by the timed replay. Check whether the source is even present when the target is absent.
4. Check the impact of time shifts on a fixed subset of the second half. Predict the target using only the other channel at −15, 0 and +15 seconds. Use only target times when the original target and all three source readings are known. Do not wrap at the split. These comparisons are descriptive and cannot admit a failed pair. No lag was fitted.

Of 392 directed comparisons, 330 disagreed in the first half, 52 had no simultaneous reports, eight matched on only one color and two had too few complete sequences. **None advanced** to a qualifying second-half test. The map displays both halves and the time-shift diagnostic for every pair so the evidence can be inspected.

For example, on 1,247 common second-half seconds at Renaissance, P3 and P8 disagreed zero times at the same second. Moving P3 15 seconds earlier gave 123 disagreements and moving it 15 seconds later gave 58. Agreement depends on alignment. It cannot fill a simultaneous outage. Consecutive seconds are correlated and cannot be counted as independent trials.

## Which traffic could be affected?

The panel beneath the phase check uses the sealed [timed physical model](florida-shared-turn-results.md). It sums each movement’s vehicle mass in the last cell before service once per second, separately for green, yellow, red and unknown indications. A vehicle remaining for ten seconds contributes ten vehicle-seconds. Actual modeled service is a flow in vehicles, reported separately.

| Assumed movement group | Green veh·s | Yellow veh·s | Red veh·s | Unknown veh·s | Served vehicles |
|---|---:|---:|---:|---:|---:|
| Plaza P2 | 1,870.32 | 0.02 | 3,020.58 | 277.81 | 1,436.23 |
| Plaza P6 | 2,153.94 | 93.60 | 4,423.64 | 310.55 | 1,390.45 |
| Renaissance P2 | 2,049.20 | 128.36 | 4,087.45 | 2,321.66 | 1,493.33 |
| Renaissance P6 | 2,883.78 | 307.40 | 2,097.07 | 2,689.43 | 1,498.48 |

Unknown exposure measures how much simulated traffic was present when the indication was unavailable. It cannot tell us how much delay would disappear if the true signal were known. Zero flow on a modeled movement cannot establish that a channel is inactive at the controller.

**Evidence still needed** includes a time-aligned controller event record or independent signal indications during missing intervals, a phase-to-movement diagram for each site, and confirmed treatment of protected and permissive turns. Offline coordination studies must preserve known joint phase relationships and keep hypothetical timing separate from this observation layer.

## Review and reproduce

On **Westbound CTM**, open November 24 and choose **Check missing phase IDs** under the map. Choose the target and source phases. The signal comparison always spans the hour. The movement table follows the map interval. Export all 392 comparisons from the signal panel.

With the original private inputs, the sealed November control, and the existing movement packet, run the following from the repository root. The publisher verifies any existing result and refuses to overwrite a different one.

```sh
node scripts/sr436_joint_phases.cjs --publish
node --test dashboard/tests/test_joint_phase*.js
python -m unittest dashboard.tests.test_joint_phases
```

The comparison, exposure and CSV tests recompute the results from archived clocks and the timed model. No timing plan, observation, trained parameter or controller setting changes.
