# Westbound match review from Renaissance Drive to Hattaway Drive

Select **Westbound review** above the Florida map, then choose the [morning](http://127.0.0.1:8773/?region=Florida&westboundPeak=am) or [afternoon](http://127.0.0.1:8773/?region=Florida&westboundPeak=pm) recording from November 13. Filter by evidence or select **Additional only**. Selecting an individual link highlights its two recorded flanks on the geographic map and zooms the time–distance plot. **Full two hours** restores the complete time axis. The geographic dashed line marks an association between projected endpoints. Its shape is schematic. The acquisition and the live map use provisional sensor rotations.

## What caused the earlier unmatched count?

Both source populations contain eligible westbound vehicle fragments after same-site reservations and the existing direction, endpoint and coverage filters. Each row below gives one reason per previously unmatched upstream departure. If every candidate failed several checks, the count uses the furthest stage reached by any candidate. The one previously co-observed afternoon pair is accounted for separately.

| Why the previous method left the departure unmatched | 07:00–09:00 EST | 16:00–18:00 EST |
| --- | ---: | ---: |
| A cubic satisfied the speed bounds but every such candidate exceeded 6 m/s² | 974 | 497 |
| All candidate cubics reversed direction or exceeded 35 m/s | 333 | 172 |
| A feasible candidate was assigned to another departure | 190 | 319 |
| Forward-distance or mean-speed gate rejected all candidates | 1 | 1 |
| No eligible arrival in the 180-second forward time window | 0 | 3 |
| **Total** | **1,498** | **992** |

These are matching diagnostics. They cannot establish that a driver actually accelerated sharply, left the block or was missed by a sensor. The sources also record interruptions. For example, the longest sampled receipt gaps at Renaissance and Hattaway were about 18 and 19 seconds in the morning and 27 and 21 seconds in the afternoon. Geometry clipping, object absence and receipt-clock jitter each split tracks at both sites. There is no independent identity label that attributes a particular unmatched departure to any one of those causes. [Side-access evidence](florida-access-matching.md)

## Matching method and evidence tiers

The additional pass considers free endpoints only after the existing cubic and co-observation assignments. It is restricted to westbound Renaissance → Hattaway. A candidate must pass the established forward station and time gates, have the same SDK vehicle class, have a gap of at most 12 seconds, and have an endpoint cost of at most 2.5. Where measured sizes are available, length and width must agree within 1.5 m and 0.6 m.

For each pair, the two measured endpoint speeds bound the attainable speed throughout the gap. The lower envelope combines a zero-speed floor with the fastest permitted braking from the first endpoint and acceleration into the second. The upper envelope uses the speed limit of the model and the two opposite acceleration bounds. Integrating those piecewise-linear envelopes gives the minimum and maximum forward displacement. The method rejects distances outside that interval. For admitted pairs it finds the smallest feasible maximum acceleration by bisection and mixes the two profiles to reach the observed position exactly. This allows acceleration to vary while preserving both endpoint velocities, a speed range of 0–35 m/s and acceleration magnitude at most 6 m/s². The displayed gap remains an estimate.

The one-to-one assignment maximizes the number of feasible residual pairs and minimizes their combined cost. Evidence ratings compare a candidate to competitors at **both** endpoints, including competitors already used by earlier assignments. Existing cubic links qualify for teal when the class agrees, cost is at most 1.5 and both alternative margins are at least 0.5. Additional links qualify for teal when the cost is at most 1, both margins are at least 1, the gap is at most 6 seconds, endpoint speeds differ by at most 4 m/s and any measured lengths and widths agree within 1 m and 0.4 m. Purple indicates ambiguous evidence. A different plausible vehicle can still earn a teal label. All cross-sensor hypotheses are excluded from measured KPIs and verified CTM movement counts.

| Recorded result | Morning | Afternoon |
| --- | ---: | ---: |
| Eligible departures / arrivals | 2,229 / 2,043 | 2,524 / 2,323 |
| Previous gap pairs retained | 731 | 1,531 |
| Additional higher-evidence / ambiguous | 40 / 114 | 11 / 73 |
| All higher-evidence / ambiguous gap pairs | 339 / 546 | 308 / 1,307 |
| Co-observed pairs | 0 | 1 |
| Remaining departures with no admitted gap candidate | 1,094 | 504 |
| Remaining departures with competing or reserved candidates | 250 | 404 |
| **Remaining unmatched departures** | **1,344** | **908** |

## Validation

The development check used relative minutes 40–60 of the November 24 recording. The peak checks used minutes 100–120 of each complete November 13 capture, **08:40–09:00** and **17:40–18:00** EST. At the two relevant sensors, four spatial masks (5, 15, 40 and 80 m) cut known continuous westbound tracks into partial views. Distinct anonymous upstream and downstream fragment labels hid local identity. Size, complete-track movement labels and hidden positions were withheld. The original sensor track was consulted only to score the result. Widths can reuse tracks, so these are repeated test cases. This tests a same-sensor gap proxy. Real cross-sensor identity accuracy and clock offsets remain unknown.

| Masked test outcome, correct / wrong | Morning | Afternoon |
| --- | ---: | ---: |
| Original method | 712 / 164 | 1,094 / 314 |
| Revised method | 851 / 172 | 1,216 / 326 |
| Additional cases only | 139 / 8 | 122 / 12 |
| Additional higher-evidence cases only | 108 / 3 | 98 / 1 |
| All higher-evidence cases | 597 / 11 | 739 / 10 |
| All ambiguous cases | 254 / 161 | 477 / 316 |

The peak replay checks the original archive checksums, preserves all previous pairs, checks exclusive use of endpoints across the corridor and verifies exact times, positions, speed limits, acceleration limits and displacement integrals for the added paths. Source recordings and local match ledgers are excluded from Git. [Per-peak diagnostics and proxy results](validation/florida-westbound-recovery.json)

```sh
node scripts/audit_westbound_peaks.cjs data/frozen/florida /tmp/westbound-summary.json
node scripts/validate_uncertain_connections.cjs --snapshot data/frozen/florida/20261113T230000Z/snapshot.json --baseline v5 --curb-proxy yes --from 6000 --out /tmp/pm-westbound-proxy.json
node --test dashboard/tests/test_westbound_motion.js dashboard/tests/test_florida_access.js dashboard/tests/test_uncertain_connections.js
```
