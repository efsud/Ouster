# What the missing phase reports change on SR-436

[Open the comparison map](http://127.0.0.1:8773/florida-phase-study.html) · [Inspect the first five minutes at Renaissance](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=westbound&phase=2&bin=1) · [Inspect the westbound tradeoff at Essex](http://127.0.0.1:8773/florida-phase-study.html?site=3&dir=westbound&date=dec8)

**The signal feed sometimes reported an individual phase before the full intersection snapshot was ready.** The retained physical CTM cannot release traffic on an unknown indication. This can create a queue even when the phase channel actually reported green. A second replay recovers only supported reports, keeping all existing indications. It leaves the original dashboard, calibration and test scores in place.

[Can earlier cycles predict a complete outage?](florida-phase-outages.md) covers a separate check on the November clock. Its forecasts do not enter the CTM results below.

[Revised Boston demand and the Renaissance signal gap](florida-boston-phase-interaction.md) compares all four input combinations using a separate, fixed set of gate observations. The results below retain the earlier reference.

## Paired results

Each cell reports mean absolute error before → after. Parentheses give the number of comparable five-minute approach intervals. An interval is one intersection, one direction and one time bin. Delay is in seconds per vehicle. Entry count errors are vehicles per five minutes. Queue errors are in metres.

| Measure | Nov 24 · development | Dec 8 · previously reviewed |
| --- | ---: | ---: |
| Corridor delay | 16.64 → 11.73 (98) | 20.25 → 8.48 (94) |
| Eastbound delay | 22.62 → 13.61 (48) | 30.22 → 10.60 (57) |
| Westbound delay | 10.90 → 9.91 (50) | 4.90 → 5.21 (37) |
| Eastbound entries | 37.76 → 20.13 (36) | 32.94 → 16.58 (52) |
| Westbound entries | 63.01 → 62.53 (44) | 50.53 → 47.32 (35) |
| Queue p95 in the final 60 m | 37.41 → 37.74 (59) | 28.28 → 24.56 (62) |

The trial meets the chosen numerical screen on these two recordings. Corridor delay error falls, neither direction's entry error increases, and no scored interval is lost. On December 8 seven additional delay intervals have simulated completions. They do not contribute to the paired improvement. The original baseline remains available. The trial measures sensitivity to phase recovery. A better fit does not mean that changing signal timing would produce these delay reductions.

**Where to be cautious.** On December 8 Essex eastbound delay error falls from 76.65 to 17.93 across eight pairs. Essex westbound rises from 7.04 to 8.13 across ten. Hattaway westbound rises from 4.03 to 17.61 on just one pair. The December 8 westbound count bias is still −47.32 vehicles per interval. The model substantially undercounts on that support. Geometry, how many tracks cross both gates, missing demand and signal alignment all remain relevant.

Leave out each site and then each five-minute interval across the corridor, one at a time. The December 8 corridor delay improvement ranges from 8.53 to 15.56 s/vehicle when leaving out a site and 4.33 to 13.02 when leaving out a time interval. Both directional count changes stay favourable. On November 24 the westbound count change ranges from −2.44 to +1.95 when dropping an interval. The smaller November count benefit is fragile. These are sensitivity ranges, not confidence intervals.

## How the comparison works

1. Use archived trajectory sessions and surrounding signal polls in a read-only transaction. Reconstruct the original one-second colors and require exact agreement with all 14 archived site-hours. Keep the original November 24 13:16:39.120 and December 8 20:01:00 starts in America/New_York. Each hour has 12 half-open bins of 300 seconds.
2. In an incomplete snapshot, a phase needs a fresh timestamp in the same epoch and same session. Polls can be at most ten seconds apart, and the reported state at most 180 seconds old. Accept a stable color with identical update time or an explicit red → green, green → yellow or yellow → red change between the two polls. Missing channels reset their history. The method uses a later poll to confirm the preceding interval, so this is retrospective.
3. Apply the rule only at unknown positions. Reject conflicting candidate transitions and new simultaneous main and side through greens. Preserve every previously known color, including earlier accepted Boston and Plaza reports. These checks cannot establish all controller conflicts. Assumed phase mappings remain at Renaissance, Plaza and on cross streets.
4. Replay the same geometry, routing, demand, 217 cells, 600-second warm-up and calibrated settings. Keep the [separate gate experiment](florida-directional-gate-audit.md) and its revised Boston demand out of both runs. A recovered phase changes a movement's ability to discharge. Congestion then propagates through finite link storage. A site with no new reports can therefore change its delay. In every replay initial vehicles plus entries minus exits and final vehicles balances within 0.000001 vehicle.
5. Use the [retained accuracy study](florida-accuracy-study.md) reference and visibility exclusions. Reproduce its predictions and density arrays. Honor the remapped Palm Springs reference in November and the excluded westbound strip in December. The earlier, unrepaired archive is used only for reproduction. Its November 16.77 → 11.23 on 87 pairs and December 31.60 → 9.02 on 84 pairs use different baselines and support. Do not mix them with the table above.
6. For each metric, keep the original eligibility and require finite observations and simulations in both arms. The reference checks include 240 seconds of frame and through-signal support, at least half the downstream crossings seen at both gates, plus at least 15 observed traversals for delay. Exclude boundary demand from count scoring. Preserve all recorded exclusion reasons. The signed error equals model minus reference. MAE averages its absolute value across paired rows with equal weight per row.
7. Queue comparison uses eligible delay references with all 300 seconds covered. Exclude the incomparable Palm westbound strip. Compare the 95th percentile of the recorded connected slow queue with that of contiguous congested model cells over the same visible 60 m. The recorded slow threshold is 2.5 m/s and the connection gap is 12 m. These definitions differ. Link storage beyond the visible region is simulated only.

## Evidence for phase timing

At Renaissance the first 620 seconds were missing in the strict November clock. Phase 2 received 394 supported seconds including 225 green. Phase 6 received 360 including 269 green. That leaves 226 and 260 seconds unknown in this gap. For the whole hour, the two through phases together recover 754 phase-seconds across the corridor. The December comparison recovers another 4,053 through phase-seconds across sites. Simultaneous phase reports count separately.

The initialization check hides the snapshot-ready flag in each of four later five-minute blocks, clearing earlier decoder history while retaining individual reports. Of 49,112 November phase-seconds with a reference, 36,953 have an output, all with the same color as the reference. The decoder abstains on 2,705 known green seconds. This checks consistency between decoders that share the same reports. It does not measure the ability to predict a silent controller.

Use full phase 2 red-to-green starts, one green, yellow and red sequence, and 40–360 seconds between starts. For each pair require both colors throughout the window and track inactive phases separately. On November 24 there are 86 complete phase 2 cycles. None has all eight channels continuously observed. Phases 2 and 4 are jointly observable and both active on 15 cycles, with no shared green and no equal green budgets. There are no qualifying pairs at Renaissance or Plaza. A universal rule tying those IDs together is unsupported. The map shows each site's evidence, including missing cases. Any future simulated schedule must preserve local phase relationships, cycle length, yellow and all-red. No schedule was recommended from these gaps.

[Check the recovered indications against observed through traffic](florida-phase-passage.md). Eastbound crossings at Renaissance agree with the stable colors where both sources have support. The original westbound strip has no eligible crossing during the opening gap.

## Reproduce locally

The four source archives and earlier [accuracy study](florida-accuracy-study.md) artifacts must already be present locally. The scripts below keep intermediate outputs under the ignored data directory. The local JSON includes the map and CSV without polls, individual tracks or credentials. Use a clean study directory for a new independent experiment. The replay command refuses to overwrite existing runs.

```sh
.venv-deepctm/bin/python -B scripts/sr436_phase_evidence.py nov
node scripts/sr436_phase_replay.cjs nov
.venv-deepctm/bin/python -B scripts/lock_sr436_phases.py
.venv-deepctm/bin/python -B scripts/sr436_phase_evidence.py dec8
node scripts/sr436_phase_replay.cjs dec8
node scripts/sr436_phase_compare.cjs
node scripts/publish_sr436_phase_study.cjs
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_evidence
node --test dashboard/tests/test_phase_replay.js dashboard/tests/test_phase_publication.js
```

For existing results verify the lock, run the publisher and run the tests. The optional engine output exposes the per-second queue series without changing its calculation. The December 10 test remains untouched. A later unseen recording and controller timing records are needed for independent assessment.
