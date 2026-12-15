# Can the SR-436 signals be forecast during a complete outage?

[Open the November forecast comparison](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=eastbound&site=3#outages) · [Compare Palm Springs](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=westbound&site=5#outages) · [Read the separate phase recovery results](florida-phase-recovery.md)

**Keep silent intervals unknown.** Repeating a representative cycle during a 20-minute outage predicted green during 1,340 seconds of recorded red or yellow across the two arterial phases. That is 21.0% of the 6,387 forecast green seconds with a known reference. The same method missed 1,582 seconds of green. The earlier CTM improvement came from actual partial phase reports. This experiment asks what happens when all reports disappear. Its predictions stay in the diagnostic panel.

## Results by site

The November 24, 2026 development recording covers seven sites. The latest 20 minutes run from 13:56:39.120 to 14:16:39.120 in America/New_York. Agreement compares red, yellow and green exactly on seconds with both a forecast and a recorded color. One second on each of two phases contributes two phase-seconds. The direction columns use the existing phase assignments. Renaissance and Plaza assignments remain assumptions.

| Site | Eligible early cycles | Forecast / known phase-seconds | Westbound P2 agreement | Eastbound P6 agreement | Green starts within 5 s / recorded |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cranes Roost | 7 | 2,396 / 2,396 | 78.2% | 79.5% | 1 / 11 |
| Hattaway Dr | 8 | 2,396 / 2,396 | 98.2% | 97.8% | 8 / 11 |
| Renaissance Dr | 2 | 0 / 2,289 | — | — | 0 / 11 |
| Essex Ave | 7 | 2,396 / 2,396 | 70.4% | 72.5% | 1 / 12 |
| Plaza Entrance | 2 | 0 / 2,377 | — | — | 0 / 11 |
| Palm Springs Dr | 6 | 2,396 / 2,396 | 38.5% | 47.1% | 0 / 12 |
| Boston Ave | 6 | 2,390 / 2,390 | 77.7% | 80.5% | 1 / 13 |

Hattaway alone accounts for eight of the eleven timely starts. At Palm Springs, both directions have below 50% agreement. At Renaissance and Plaza, neither phase was forecast. Their 22 visible starts remain in the denominator. The representative forecast has 49 matched starts across 81 recorded starts within the wider 60-second matching window. Twenty-two starts lack any forecast and ten others lack a match. Of the 55 scorable forecast starts, six have no match. Duration error uses the 45 pairs with both complete green episodes inside the window.

## Competing forecasts

| Outage | Repeated cycle | Coverage | Color agreement | False share of forecast green | Start MAE in seconds (pairs) | Green duration MAE in seconds (pairs) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 20 min | Last complete pair | 72.0% | 62.5% | 32.1% | 20.18 (40) | 15.97 (36) |
| 20 min | Representative pair | 72.0% | 74.0% | 21.0% | 20.67 (49) | 15.53 (45) |
| 4 × 5 min | Last complete pair | 82.6% | 70.4% | 26.7% | 22.33 (49) | 23.70 (23) |
| 4 × 5 min | Representative pair | 82.6% | 76.1% | 20.9% | 14.83 (48) | 19.32 (25) |

The shorter tests reset from the available history before each window. They use the same final 20 minutes as four separate outages. Their coverage differs because later windows can use more past cycles. Agreement increases with the representative pair, but the set of matched starts changes. Start and duration errors alone cannot rank these methods. No parameter was selected on December 8 and no trial ran on December 10.

## Phase relationships

1. Compare each of the 28 pairs separately at each site. A cycle comparison requires the two channels to be known for a full phase 2 cycle. Keep inactive phases separate. Compare overlap, total green, exact color agreement and the order of observed starts within the cycle.
2. A green that starts before the reference cycle can lead the other phase. For timing lags, detect individual greens bounded by a red-to-green and a green-to-yellow edge. Require one overlapping partner in each direction and both channels continuously visible across the union of the two pulses and their edges. Store the second phase minus the first in seconds, including negative leads. This sample can include pulses outside complete reference cycles and excludes skipped or nonoverlapping greens.
3. Compare the 39 minutes and 50 seconds before the guard interval with the final 20 minutes. Treat a relationship as provisional even when it recurs. The archive does not establish timing-plan membership or controller interlocks.

At **Essex**, phases 2 and 6 ended together on all eight earlier and five later complete overlapping pairs. Phase 6 began a median 17.5 seconds earlier during development and 19 seconds earlier during the later check. None of the 13 pairs had equal green duration. A simulated hypothesis could preserve the common end when both run while letting starts differ. The result does not identify when that end occurs.

At **Plaza**, the same end appeared in three earlier and two later complete overlaps. At **Renaissance** two earlier pairs agreed but no later pair was available to check them. At **Palm Springs**, phase 6 ended later than phase 2 in every earlier complete overlap. The later sample contains an exception. At **Boston** a later overlap reverses the earlier ordering of the green starts. These examples explain why a single corridor-wide phase rule would be misleading.

For phases 2 and 4 the split leaves 13 earlier and one later complete jointly active cycle, all with zero green overlap. A cycle crossing the split or guard can disappear from both sets. The unsplit analysis has 15. No site has sufficient evidence here to lock phases 2 and 4 together.

## Reproducible protocol

- Use only the strict November 24 one-second phase clock. The clock decoder can use the next same-session receipt up to ten seconds later. End the forecast inputs ten seconds before each outage. Synthetic tests replace the guard and all future values and require unchanged predictions. The original full hour was reviewed previously, so this is an internal stress test.
- Require at least three earlier phase 2 cycles of 40–360 seconds with exactly one legal circular green-yellow-red sequence on each arterial phase. A missing color or a second green disqualifies the cycle. Require the latest observed phase 2 green start to be no more than 360 seconds before the outage. If a condition fails, abstain on both phases.
- Use the last eligible pair as one benchmark. For the other, compute the median cycle length, both median green budgets, and median signed phase 6 start and end lags relative to phase 2. Lags wrap to the nearest half-cycle. Select the observed pair minimizing the sum of absolute deviations in seconds, preferring the more recent pair on ties. Repeat the two channels together at the original cycle length and anchor the repetition to the latest observed phase 2 start.
- The repetition preserves the selected two-channel sequence and yellow durations. A green straddling the replay boundary can combine parts of two pulses. All-red and cross-street compatibility cannot be certified from those two channels. It is only a diagnostic forecast. No green duration is recommended for deployment.
- Score colors and green mistakes only on known, forecast seconds. Report abstentions separately. Match red-to-green edges one to one in chronological order within 60 seconds. Maximize the number of matches, then minimize total absolute timing error. Exclude proposed edges without reference colors on both sides. Both complete pulses are required for duration MAE. Starts within five seconds are counted among the assigned matches, divided by all recorded starts including sites without forecasts.

Run after the [local phase study](florida-phase-recovery.md) is available. The export checks its reference clock against the existing map and reproduces every forecast score before showing it.

```sh
.venv-deepctm/bin/python -B scripts/sr436_phase_outages.py
.venv-deepctm/bin/python -B scripts/publish_sr436_outages.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_outages
```
