# Adjacent SR-436 vehicle matches in the November 13 peaks

Open the [morning map](http://127.0.0.1:8773/?region=Florida&peak=am) or [afternoon map](http://127.0.0.1:8773/?region=Florida&peak=pm). The recording selector beneath the speed figure switches peaks. Each opens at the full two-hour interval in America/New_York. Use the usual intersection checkboxes, direction and object selectors, and trajectory estimate checkboxes. The map shows per-block counts in teal for higher evidence, gray for ambiguous and blue-gray for co-observed. Click a block count or expand **Inspect adjacent matches** to choose a block, evidence tier, **Added in corridor revision**, or a recorded link. Selecting a link shows the measured flanks and a schematic dashed gap when both flanks are available. **Full two hours** resets the time axis. The old westbound peak URLs still open the Renaissance–Hattaway selection. Individual gap selections now include a shaded [position range](florida-gap-position-ranges.md).

## Results by block and direction

These are one-to-one associations of recorded fragments. One trip may contribute observations on several blocks. Co-observed pairs are counted separately from gaps. Westbound Renaissance to Hattaway retains its previously published matches.

| From → to | Direction | Mapped in / out | AM new higher / ambiguous | PM new higher / ambiguous | AM all higher / ambiguous | PM all higher / ambiguous |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Cranes Roost → Hattaway Dr | Eastbound | 1 / 1 | 158 / 66 | 183 / 112 | 603 / 351 | 1,091 / 711 |
| Hattaway Dr → Cranes Roost | Westbound | 1 / 1 | 22 / 92 | 25 / 140 | 98 / 613 | 115 / 1,099 |
| Hattaway Dr → Renaissance Dr | Eastbound | 2 / 2 | 0 / 445 | 0 / 573 | 0 / 1,249 | 0 / 1,670 |
| Renaissance Dr → Hattaway Dr | Westbound | 0 / 0 | 0 / 0 | 0 / 0 | 339 / 546 | 308 / 1,307 |
| Renaissance Dr → Essex Ave | Eastbound | 2 / 2 | 0 / 238 | 0 / 298 | 0 / 874 | 2 / 1,826 |
| Essex Ave → Renaissance Dr | Westbound | 2 / 2 | 0 / 2 | 0 / 0 | 0 / 2,002 | 0 / 2,200 |
| Essex Ave → Plaza Entrance | Eastbound | 2 / 2 | 0 / 456 | 0 / 347 | 0 / 2,063 | 0 / 2,832 |
| Plaza Entrance → Essex Ave | Westbound | 1 / 1 | 123 / 156 | 109 / 141 | 414 / 958 | 584 / 1,408 |
| Plaza Entrance → Palm Springs Dr | Eastbound | 1 / 2 | 0 / 231 | 0 / 258 | 0 / 1,404 | 0 / 1,601 |
| Palm Springs Dr → Plaza Entrance | Westbound | 1 / 1 | 84 / 26 | 76 / 41 | 315 / 126 | 380 / 227 |
| Palm Springs Dr → Boston Ave | Eastbound | 4 / 3 | 0 / 5 | 0 / 4 | 0 / 3,977 | 0 / 3,855 |
| Boston Ave → Palm Springs Dr | Westbound | 3 / 3 | 0 / 1 | 0 / 2 | 0 / 438 | 0 / 439 |

The morning replay retained all 14,265 earlier gap pairs and added 2,105. The afternoon retained all 19,346 earlier gap pairs and added 2,309. The archives also contain 746 morning and 1,198 afternoon co-observed hypotheses. Across directed blocks, 19,114 morning and 17,192 afternoon eligible departure fragments still have no assigned downstream counterpart. The full audit gives the eligible pool, remaining departures and arrivals, and the screened and near-mouth counts for each directed block. [Per-block audit and proxy scores](validation/florida-corridor-peak-matches.json)

## Road access and matching

The directional inventory covers 25 mapped contacts with SR-436. The westbound Renaissance–Hattaway curb is the only directed block with no mapped mid-block opening. A compatible entry or exit can occur on each of the other 11 directed blocks. Map evidence gives an opportunity to turn. A trajectory counts as a possible turn only when the observed flank also agrees in position, lateral displacement, heading, speed and direction of access. That screen withheld 14 eligible arrival endpoints and zero departures in the morning, then 78 arrivals and one departure in the afternoon. These counts depend on visibility and the provisional rotations. [Directional inventory, OSM sources and turn-screen rules](florida-access-matching.md)

The new pass uses the previous westbound method on the free endpoints of each other directed block. It requires the same SDK class, compatible available dimensions, forward progress and a gap of at most 12 seconds. It preserves measured endpoint positions and speeds and permits acceleration to vary within ±6 m/s² and speed within 0–35 m/s. The assignment maximizes the number of feasible pairs, then minimizes their combined cost. Both endpoint competitor margins include occupied alternatives. The usual cost gate for open-access blocks still applies. [Motion model, cost thresholds and evidence margins](florida-westbound-recovery.md)

For the open-access blocks, each mouth is projected onto corridor station from both endpoint sensor frames. The range spans both estimates plus 18 m on either side, using the existing endpoint-turn search radius as a conservative allowance. Any gap touching that range is ambiguous. Missing projection at a mapped mouth also prevents a higher-evidence rating. This rule applies to previous and additional pairs. It kept 13,490 morning and 16,482 afternoon near-mouth gap matches ambiguous. The radius is a modeling choice. It has no surveyed error bound. Across the two peaks, Palm Springs to Boston had 7,832 candidate gap matches and all remained ambiguous. No assignment contributes to measured KPIs or verified CTM counts.

## Validation

The recorded replay verifies both archive checksums per peak, the 7,200-second windows, immediate geographic adjacency, exact observed endpoints, one-to-one endpoint use, mapped-turn exclusions, near-mouth ratings, and preservation of earlier pairs and overlaps. It checks the direction, speed, acceleration and integrated distance at every sample of each new path.

For the identity proxy, each directed block uses continuous recorded tracks at each of its two sensors. Four masks of 5, 15, 40 and 80 m hide the middle of the tracks. The two sides receive anonymous IDs. The source track ID is consulted after matching to score the pairing. Shape, lateral turn evidence and full-track movement are withheld. The proxy uses the real block geometry and directional mouth ranges, while masked track positions remain at their source site. The same vehicle can contribute at several widths and to both neighboring blocks. These are repeated test cases. Each peak uses its last 20 minutes (08:40–09:00 and 17:40–18:00 EST). The November 24 study hour provides a separate comparison window at relative minutes 40–60.

| Masked window | All added, correct / tested | New higher-evidence, correct / tested | New ambiguous, correct / tested |
| --- | ---: | ---: | ---: |
| Morning | 2,900 / 3,171 | 1,985 / 2,044 | 915 / 1,127 |
| Afternoon | 2,773 / 3,023 | 1,845 / 1,874 | 928 / 1,149 |
| November 24 study hour | 2,628 / 2,935 | 1,766 / 1,825 | 862 / 1,110 |

The same-sensor score estimates how well the algorithm can rejoin separated portions of a known track. Synchronized, independently labelled observations of the same vehicles across sensors would be needed to establish field accuracy. The driveway screen has no labelled entry/exit reference in these recordings. Uncertain sensor-clock offsets, rotations and fragmentation can affect both the associations and the plotted positions.

## Reproduction

Run from the repository root. Supply a new output directory for private ledgers. The detailed match times, fragment indices and source keys stay local. The aggregate JSON above includes results for all 12 directions in each peak and validation window.

```sh
node scripts/audit_corridor_peaks.cjs data/frozen/florida /tmp/sr436-peak-summary.json /tmp/sr436-new-ledgers
node scripts/validate_uncertain_connections.cjs --snapshot data/frozen/florida/20261113T140000Z/snapshot.json --baseline v6 --corridor-proxy yes --from 6000 --out /tmp/sr436-am-validation.json
node scripts/validate_uncertain_connections.cjs --snapshot data/frozen/florida/20261113T230000Z/snapshot.json --baseline v6 --corridor-proxy yes --from 6000 --out /tmp/sr436-pm-validation.json
```
