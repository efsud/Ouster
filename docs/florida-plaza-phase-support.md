# What the Plaza signal records show during the long gap

[Review the gap on the local map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay&bin=6#plazaRecovery) · [Travel time after reports resumed](florida-plaza-recovery.md) · [Earlier receipt-order audit](florida-phase-receipts.md)

**Keep the 31 seconds unknown.** The two through channels have matching receipts for yellow and then red, but the preceding green updates were stale. No independent record establishes continued green. At Plaza Entrance the assignments of phase 2 to westbound and phase 6 to eastbound remain assumptions.

## November 24, 2026 · America/New_York

| Local time | Evidence from the archived Plaza samples |
| --- | --- |
| 13:40:53.862 | Phase 2 green receipt. |
| 13:41:08.462 | Phase 6 green receipt, 14.600 seconds later. |
| 13:43:48.834 | Last saved poll with a phase 2 green update less than 180 s old. |
| 13:43:49.120 | First unresolved phase 2 second. The next poll at 13:43:54.422 already contains an expired green, so the bracket fails. |
| 13:44:05.120 | The other through channel and phase 5 also become unresolved. All eight channels are now unknown. |
| 13:44:10.077 | The last snapshot before yellow still carries the same saved green updates. They are 196.2 and 181.6 seconds old. |
| 13:44:14.940 | Recorder loop timestamp. The phase 2 and 6 yellow receipt is 0.0115 seconds later at 13:44:14.952. |
| 13:44:19.317 | Shared red receipt, 4.365 seconds after yellow. The poll label is 13:44:19.427. |
| 13:44:20.120 | First subsequent known red in the one-second replay. |

There were 41 saved reports from the first phase 2 green snapshot in this sequence through the red snapshot. The largest spacing was 5.734 seconds. The session stayed the same and the initialized flag was set. **A stable cache can coexist with an expired update.** The recorder saves the latest state when it changes or after about five seconds. A repeated timestamp shows which update the cache retained. It gives no new confirmation of the field indication.

The [signal updater](../dashboard/signals.py) assigns the same receipt to changes in one message. The [recorder](../deepctm/florida_rolling.py) labels a loop before reading the latest state and retains phase IDs, colors and receipt times. Two equal receipts need not represent independent observations. The archived phase samples do not establish a synchronized signal-controller clock.

### Where the seconds went

Phase 2 lost 26 seconds to expired updates and five to an update later than its poll label. Phase 6 supplied 16 original green seconds inside the phase 2 gap, then lost ten to expiration and five to the late update. These durations describe overlapping channels. Adding 31 and 15 would double-count time.

| Phase ID | Decoded during these 31 seconds | Last cached status before yellow | Age at that poll |
| --- | --- | --- | ---: |
| 1, 4 and 7 | Unknown throughout | Red | 324.5 s |
| 2 | Unknown throughout | Green | 196.2 s |
| 3 and 8 | Unknown throughout | Red | 199.9 s |
| 5 | 16 s red, 15 s unknown | Red | 184.7 s |
| 6 | 16 s green, 15 s unknown | Green | 181.6 s |

A missing phase 2 indication in the simulation prevents through discharge. The two upstream measurement gates still recorded movement. Neither those crossings nor phase 6 alone establish what phase 2 displayed.

## Do the two through phases change together?

For each channel, collapse repeated colors, including same-color refreshes. Find each transition from green through yellow to red. A shared ending requires **exactly equal yellow and red receipts** on both channels. Preserve separate green starts. Count events by yellow receipt relative to the half-hour split. These are descriptive checks within one previously examined development recording.

| Evidence | First half | Second half | Total |
| --- | ---: | ---: | ---: |
| Phase 2 endings | 9 | 8 | 17 |
| Phase 6 endings | 8 | 8 | 16 |
| Shared endings | 8 | 7 | 15 |
| Shared endings with both green starts in the archive | 7 | 7 | 14 |
| Equal starts among those 14 | 0 | 0 | 0 |
| Shared endings with the preceding 31 seconds complete on both through phases | 5 | 5 | 10 |
| Also complete red on every other channel for those 31 seconds | 1 | 1 | 2 |

The two channels ended together often, but copying one across the other would introduce errors. Near 13:45:41, phase 2 reported yellow while phase 6 remained green. Later phase 6 reported yellow near 14:02:54 and phase 2 near 14:03:25. Neither the shared endings nor the absence of any shared starts in this sample can justify a universal rule.

For each paired ending, inspect the 31 seconds immediately before the red grid second. The length comes from the observed gap. In ten windows both through channels were known throughout. In those windows the recorded grid agrees with green up to the yellow receipt and yellow until the red receipt on both channels. This checks a reconstruction against the **same source**, so it cannot verify the missing indications. Five windows lack some through-channel data. None of those five has complete fresh red reports for all six other phases.

## Decision and reproduction

The timing evidence supports a [conditional sensitivity test](florida-plaza-clock-protocol.md). There is no basis here to change the recorded layer, remove exclusions, assume equal starts or claim field validation. To establish the actual end of green, obtain an independent controller event log with offsets to the recording clock and a confirmed movement map.

The phase-only audit reads the November Plaza phase table in a read-only transaction, repeats the existing one-second decoding and verifies the saved counts and receipt ordering. All intermediate data stay local.

```sh
.venv-deepctm/bin/python -B scripts/sr436_plaza_phase_support.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_plaza_phase_support
```
