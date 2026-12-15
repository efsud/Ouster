# Why some SR-436 channel times come after the poll timestamp

[Inspect Boston westbound](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=6&dir=westbound&phase=2&bin=1#gaps) · [Inspect Palm Springs westbound](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=5&dir=westbound&phase=2&bin=1#gaps) · [See all gap causes](florida-phase-gaps.md)

**Keep the clock labels and the unknown intervals as recorded.** All 94 phase updates with a receipt time later than the poll label came before the next distinct saved polling time anywhere on the corridor. That ordering is consistent with the recorder's design. It gives no basis for shifting an intersection's clock.

On November 24, these reports affected 166 phase-seconds across both through directions and all seven sites. This total is separate from the [166-second single outage at Renaissance](florida-phase-breaks.md), which began when the gap between two polls exceeded ten seconds.

## What the recorder timestamps

The [rolling recorder](../deepctm/florida_rolling.py) notes the time at the start of a loop. It then copies frame data and reads signal states. The [state updater](../dashboard/directional_signals.py) supplies individual event receipt times to [the channel cache](../dashboard/signals.py). An update can arrive between the loop timestamp and the state read. The 5,261 snapshots examined here span 3,337 distinct loop timestamps, including the margins used for decoding. The next saved loop label is only an upper check. The recording does not tell us the exact database read time or the physical onset of a light.

Of the 94 updates, 34 were on phases 2 and 6. The channel receipt led the next saved loop and followed its own loop label by 0.001–2.256 seconds, with a median difference of 0.216 s. The next same-site report repeated the same status and timestamp in 23 cases, showed the next color in nine, and refreshed the same color in two. Only 21 of those 23 repeats came within ten seconds. Fewer passed all the checks below.

## What a retrospective check could explain

Each of the 32 groups below covers one or more consecutive late timestamps on one through phase. We evaluated only seconds already classified as missing for this reason. A repeat means the next report repeated the middle indication and receipt time. A sequence uses separate, chronologically ordered changes, including a possible yellow that appeared in just one report.

| Through channel | Affected seconds | Fit a repeated update | Fit a sequence only | Excluded |
| --- | ---: | ---: | ---: | ---: |
| Phase 2, westbound | 82 | 32 | 20 | 30 |
| Phase 6, eastbound | 84 | 22 | 0 | 62 |
| Both directions | 166 | 54 | 20 | 92 |

| Intersection | Affected seconds | Fit a repeated update | Fit a sequence only |
| --- | ---: | ---: | ---: |
| Cranes Roost | 25 | 12 | 6 |
| Hattaway Dr | 34 | 4 | 0 |
| Renaissance Dr | 18 | 6 | 0 |
| Essex Ave | 11 | 11 | 0 |
| Plaza Entrance | 25 | 7 | 5 |
| Palm Springs Dr | 28 | 3 | 9 |
| Boston Ave | 25 | 11 | 0 |

Only **nine seconds of possible green** emerged. The 54 seconds with a repeated update comprise 21 red, 30 yellow and three possible green seconds. The further 20 seconds using ordered changes comprise 14 yellow and six possible green. The remaining 92 were excluded because the outer polls spanned over ten seconds (60), a state refreshed or skipped a step (14), a bounding report was invalid (10), or the snapshot was incomplete (8). These are mutually exclusive first failures.

- **Boston P2.** Near the start of the hour, a poll labeled at +40.918 s contained a yellow update stamped +42.270 s. The next poll at +46.203 s repeated that update. Carrying forward the preceding green until yellow would account for three unknown seconds. Neither side-street through channel supplied a complete check. Repetition confirmed the stored yellow timestamp only.
- **Cranes Roost P2.** Two possible green seconds came from a sequence with incomplete opposing evidence.
- **Palm Springs P2.** A green report was followed by a single yellow timestamp and then a red timestamp. Both opposing through channels showed red for the four possible green seconds. Missing turn and clearance evidence prevents full verification.

No proposed through second had all seven other channel indications available. Some channels may be unused. The movements at Renaissance and Plaza and the cross-street assignments remain assumed. No controller plan, all-red agreement or physical phase change is confirmed. This diagnostic does not revise any signal color, movement permission, score mask or demand input.

## Ordering and evidence rules

1. Reproduce each strict and partial phase clock, reconcile all 401 affected seconds across the eight IDs at the seven sites, and count each affected second once even when adjacent polls have the same problem.
2. Use consecutive groups bounded by valid, initialized reports in the same session. Limit the **total** time from the earlier to the later outside poll to ten seconds. Require each intermediate receipt to precede the next distinct recorded loop time. Reject non-increasing change times, same-color refreshes and skipped steps. Preserve the order green → yellow → red → green.
3. Evaluate the original one-second grid using the archived receipt times. Require consistency with every known indication, legal transitions on both sides and no other unresolved gap within the proposed interval. Check opposing through indications separately. Keep all suggested values in the diagnostic only.

## Independent software checks

On copies of later November reports we moved one polling label to half a second before the channel receipt, leaving the actual receipt untouched. We required a valid new transition in a three-poll window after offset 2,400 s. Nine cases would have crossed the preceding poll and were skipped. The remaining 205 perturbations hid 959 known seconds counted across tests. The order check admitted 507, of which 260 used a repeated update and 247 a sequence. All 507 matched the unmodified clock. The tests overlapped and covered 441 distinct phase-seconds. The remaining 452 were withheld.

This verifies the timestamp arithmetic when a known label is deliberately changed. It cannot measure field accuracy or establish the true color in a genuine gap. The dashboard shows only a whole-hour note for the selected phase when the selected interval includes this issue. No candidate colors enter the map's clock bars.

Run with the existing local November phase and gap reports.

```sh
.venv-deepctm/bin/python -B scripts/sr436_phase_receipts.py
.venv-deepctm/bin/python -B scripts/sr436_receipt_control.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_receipts
```
