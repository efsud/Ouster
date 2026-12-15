# What the November tracks say about the assumed phases

**Right turns need separate attention.** The CTM currently lets a right turn use the through green. Among 150 recorded right-turn tracks with a qualifying restart, the assigned through signal showed stable red for 70, stable green for 49 and an unresolved color for 31. Of the 70 red observations, 66 came from side streets. No westbound right turn qualified for this check. These observations cannot justify changing a westbound release rate.

Open [Hattaway, right turn from the north](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=1&arm=N&turn=2&event=departure#observed) on the computer running the Florida dashboard. Select any turn in the table to inspect its sample. The intersection and approach selectors also update the map. The evidence section stays on the original November 24, 2026 hour, 13:16:39–14:16:39 America/New_York, regardless of the hypothetical timing plan.

## What this measures

The analysis uses the [fixed event rules](florida-movement-timing-protocol.md). It looks at local classified movements on complete observed fragments. Neither cross-sensor matches nor gap extensions enter. Each track can contribute once to each of two separate tables.

- **Movement after stopping** records the last qualifying restart before reaching the central area. Both original and adjusted point times must identify the same stop marker and subsequent step. The restart can happen upstream of a stop line.
- **Entry within 25 m** records the first observed pair entering a circle around the sensor. This measure includes moving vehicles. A curved turn can miss the circle altogether.

The production movement summary skips comparisons between receipt-based signal reports and adjusted trajectory times. Its zero release count reflects that safeguard. This separate audit retrieved the receipt times of the same observed points. It required agreement on the movement, continuity, the original session and a stable color at every surrounding poll and on the original one-second clock. It included the time interval covered by both versions of each point pair plus a margin. It used neither recovered indications nor the simulated repeating schedule. No clock shift was fitted.

### Movements after a stop

| Inbound movement | Classified | Continuous | Restarts | Green | Red | Unresolved |
|---|---:|---:|---:|---:|---:|---:|
| SR-436 eastbound through | 11,642 | 9,956 | 626 | 596 | 0 | 30 |
| SR-436 westbound through | 11,810 | 9,696 | 800 | 735 | 0 | 65 |
| Side-street through | 297 | 176 | 73 | 69 | 1 | 3 |
| All left turns | 2,751 | 1,690 | 777 | 721 | 2 | 54 |
| All right turns | 1,658 | 1,258 | 150 | 49 | 70 | 31 |
| **Total** | **28,158** | **22,776** | **2,426** | **2,170** | **73** | **183** |

The 1,331 supported arterial through restarts coincided with green. Another 95 lacked a stable color. Several phases often show green together. These numbers cannot identify the correct phase on their own. No stable yellow survived the surrounding-poll requirement for either event. A short indication may fall between polls.

### First entry into the central circle

| Inbound movement | Entry pairs | Green | Red | Unresolved |
|---|---:|---:|---:|---:|
| SR-436 eastbound through | 9,956 | 9,156 | 60 | 740 |
| SR-436 westbound through | 8,516 | 7,902 | 12 | 602 |
| Side-street through | 175 | 140 | 15 | 20 |
| All left turns | 1,686 | 1,253 | 65 | 368 |
| All right turns | 599 | 252 | 232 | 115 |
| **Total** | **20,932** | **18,703** | **384** | **1,845** |

The two tables have overlapping tracks. Do not add their event counts. The circle is an imperfect proxy for crossing a stop line. A vehicle can clear the stop line before a color change and enter the circle later. Neither a red coincidence nor a green coincidence establishes a legal movement, a violation or the accuracy of a trajectory match.

## Where the assumptions matter most

**Hattaway.** From the north, 231 tracks were classified as right turns. Of 162 passing continuity checks, 79 had a qualifying restart. The assigned P8 showed green for 18 and red for 38. The other 23 were unresolved. The 38 red events spread over 10 of 12 five-minute bins. Across the corridor the 70 red events span nine site and movement combinations. Even excluding Hattaway, there are 32 such events. The original and adjusted endpoint times for all 150 right-turn restarts were identical. This rules out a change to those particular endpoints as the explanation. Delivery latency and phase interpretation still matter.

**Plaza Entrance.** [Westbound through](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=4&arm=E&turn=0&event=departure#observed) has 120 restarts. P2 was stable green for 118. Of those, P6 was also green for 114 and red for four. For [eastbound through](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=4&arm=W&turn=0&event=departure#observed), P6 showed green for 61 of 73 restarts. Of the 61, P2 was green for 16, red for 34 and unresolved for 11. Sharing a green at some instants cannot justify replacing one phase with the other.

**Renaissance.** [Westbound through](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=2&arm=E&turn=0&event=departure#observed) has 86 restarts. All 64 with a stable P2 indication also showed P6 green. These events cannot distinguish the two IDs. At eight of those 64 events P4 was stably red. P2 and P4 cannot be treated as interchangeable. The single eastbound through restart had no stable color. The [westbound central-entry check](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=2&arm=E&turn=0&event=entry#observed) has substantially more evidence, including 1,092 green, one red and 243 unresolved pairs.

**Westbound right turns.** All 180 continuous tracks among 205 classified westbound right turns lacked a usable entry pair. The restart definition also needs that pair. This blind spot includes all 93 continuous westbound right turns at Plaza. A future audit should use documented lane-specific stop bars or surveyed approach geometry. Changing the 25 m screen after seeing the results would require a separate study.

**Left turns.** On seven positive side-street left movements the original model used the through phase because the assumed left channel had no reported green in the hour. This affects both side approaches at Cranes Roost, Essex and Palm Springs, plus the north approach at Hattaway. They account for 1,026 of 2,751 classified left turns. Among 226 qualifying restarts on these movements, 212 coincided with stable through green and 14 were unresolved. This evidence does not establish the applicable yield rule or a protected phase.

### How the right-turn evidence varies over time

| Elapsed minutes | Green restarts | Red restarts | Unresolved | Red central entries |
|---|---:|---:|---:|---:|
| 0–20 | 21 | 13 | 14 | 72 |
| 20–30 | 6 | 12 | 3 | 35 |
| 30–60 | 22 | 45 | 14 | 125 |

An event belongs to the bin of the second observed point on the processed clock. Events in one platoon or one green are dependent. This descriptive split uses the same development hour throughout. It cannot validate a new model.

## Sample reconciliation and files

The frozen journal includes 243,012 frames. The plotted snapshot closed before the final 197 frames. The audit reproduced all 242,815 included frames, zero duplicate payloads, 46,225 sampled frames and every minute's recorded coverage. Original receipts had 47 gaps over 1.5 seconds. Processed samples had 22 such gaps. The different clocks and sampling rule mean these are two diagnostics of the same hour.

The collector ran before the road display filter. A further 10,023 fragments of at least eight points had uncertain geometry and stayed outside the 28,158 classified tracks. The ten eligible motor labels yielded 27,151 car, 705 truck, 272 trailer and 30 bus classifications. These are local track classifications. One traveler can appear at multiple intersections.

From 28,158 classifications the check excluded 3,314 for clock-rate disagreement, 981 for interval bounds, 755 for skipped samples, 330 for multiple fragments under one identity and two for the speed limit in the continuity check. Of the remaining 22,776, 1,844 lacked an entry pair. Another 18,506 had no qualifying restart. That leaves 2,426 restart events. The 183 unresolved restart colors include 85 invalid update times, 44 transitions, 30 uninitialized reports, 20 polling gaps and four unreported channels.

The movement download has 168 rows, one for every movement slot and event type. It retains exclusions, absent events and reasons for unresolved signal evidence. The phase-pair download has 1,050 rows for the 75 positive movements, two events and seven other IDs. In the two-letter columns, the assigned phase comes first, the comparison phase second. G, Y and R indicate stable colors. U means unresolved. When either channel is unresolved the event cannot contribute to joint color agreement.

The project keeps all recorded data and aggregate JSON local. The locked one-time reader in `scripts/sr436_movement_reports.py` refuses to overwrite an existing ledger. The exporter checks the ledger and protocol digests against the archived results. The commands below only check existing results and tests.

```sh
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_movement_timing dashboard.tests.test_movement_reports dashboard.tests.test_movement_archive
node scripts/sr436_movement_export.cjs
node --test dashboard/tests/test_observed_movements.js
```

The [simulation comparison](florida-service-coverage.md) and [original phase evidence](florida-joint-phases.md) address different questions. This audit changes no simulated service, calibrated parameter or previously published error. Before introducing permissive turns, obtain lane-level turn restrictions, control indications and observations of opposing traffic and pedestrian conflicts. Evaluate any predeclared change on separate data while preserving the eastbound and westbound count checks.
