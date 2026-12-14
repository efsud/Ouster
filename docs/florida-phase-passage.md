# Did traffic move during the green indications recovered at Renaissance?

[Inspect eastbound Phase 6](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=eastbound&phase=6#passage) · [Inspect westbound Phase 2](http://127.0.0.1:8773/florida-phase-study.html?date=nov&site=2&dir=westbound&phase=2#passage) · [Review phase recovery](florida-phase-recovery.md)

**The eastbound traffic is consistent with part of the recovered signal record. Westbound remains unresolved.** In the first 620 seconds at Renaissance on November 24, 107 observed eastbound through vehicles crossed the assumed stop gate during stable Phase 6 green and none during stable red. The original westbound strip provided no qualifying passage for the same check. The Phase 2 and Phase 6 assignments at this intersection remain assumptions.

[Compare the two through channels](florida-phase-contrast.md). Of those 107 passages, 100 had green on both channels. Five distinguished Phase 6 from Phase 2. The remaining two had no stable Phase 2 color.

## Account for every early eastbound crossing

The recording starts at 13:16:39.120 America/New_York. The original phase record at Renaissance was unknown until 13:26:59.120. Individual channel reports recovered 360 seconds for Phase 6, including 269 green. The traffic check kept a smaller sample to avoid timing boundaries and incomplete coverage.

| Portion of the first 620 seconds | Seconds | Eastbound passages |
|---|---:|---:|
| Stable green | 241 | 107 |
| Stable red | 66 | 0 |
| Near a boundary | 24 | 3 |
| Yellow | 13 | 0 |
| Signal still unknown in usable frame intervals | 256 | 159 |
| Part of an incomplete five-minute frame interval | 20 | 0 |
| Total | 620 | 269 |

That leaves **107 of 269 passages** that could be compared with a stable green or red. The two totals of 269 above have different units. The other 162 crossings offer no stable-color comparison. In the first five minutes, just five crossings qualified. The second five minutes supplied 102. Traffic within the same platoon shares the same light, so these observations cannot be counted as independent confirmations of a phase schedule.

The early rate was **26.6 passages per minute of stable green** (107 × 60 / 241). The later retained clock had 713 in 1,073 green seconds, or **39.9 per green minute**, and none in 172 stable red seconds. A rate can vary with demand, downstream congestion and detection. It is not a calibrated saturation flow. All 107 early passages continued to the sensor center on the same fragment. None had a measured slow-to-moving transition inside a stable color, so the release evidence cannot establish a start time.

The westbound record supplied 200 stable green and 143 stable red seconds in the opening window, with no eligible through crossings. Even the later period supplied just one crossing inside a stable color. The [separate gate audit](florida-directional-gate-audit.md) shows how the original strip missed westbound traffic here. That audit uses different gates or filters. Its hourly counts cannot be assigned to specific seconds in this check.

## Compare the seven intersections

Each pair is **green / red**. Seconds show how much of the corresponding period was usable. Counts use adjusted trajectory time and only measured straight movements. Only the opening Renaissance rows use additional individual channel reports. All other rows use retained signal indications. EB is eastbound and WB is westbound.

| Direction | Early seconds | Early passages | Later seconds | Later passages |
|---|---:|---:|---:|---:|
| Cranes Roost EB | 268 / 293 | 260 / 0 | 616 / 480 | 660 / 2 |
| Cranes Roost WB | 287 / 272 | 179 / 0 | 582 / 510 | 359 / 0 |
| Hattaway Dr EB | 162 / 138 | 124 / 0 | 1277 / 654 | 1162 / 0 |
| Hattaway Dr WB | 147 / 157 | 87 / 0 | 1269 / 665 | 713 / 0 |
| Renaissance Dr EB | 241 / 66 | 107 / 0 | 1073 / 172 | 713 / 0 |
| Renaissance Dr WB | 200 / 143 | No passages | 1082 / 302 | 1 / 0 |
| Essex Ave EB | 334 / 231 | 228 / 0 | 1523 / 692 | 991 / 0 |
| Essex Ave WB | 294 / 268 | 233 / 0 | 1312 / 903 | 1042 / 1 |
| Plaza Entrance EB | 435 / 106 | 271 / 0 | 1442 / 465 | 959 / 0 |
| Plaza Entrance WB | 398 / 160 | 122 / 0 | 1382 / 561 | 610 / 0 |
| Palm Springs Dr EB | 275 / 305 | 228 / 0 | 1043 / 898 | 844 / 0 |
| Palm Springs Dr WB | 232 / 339 | 16 / 0 | 991 / 939 | 118 / 0 |
| Boston Ave EB | 309 / 228 | 236 / 0 | 909 / 496 | 733 / 0 |
| Boston Ave WB | 262 / 272 | 58 / 0 | 863 / 535 | 140 / 0 |

Across the 14 directions, the common screen kept 19,208 green and 11,250 red approach-seconds. There were 11,194 green and three red passages on the adjusted clock. Two red passages were at Cranes Roost eastbound and one at Essex westbound. A crossing at an approximate gate cannot establish a traffic violation. The observations alone cannot resolve stop-line location, phase assignment, turning classification or clock error.

## What we checked

1. Verify the sealed snapshot hash and the retained comparison. Keep the existing movement assignments of Phase 6 eastbound and Phase 2 westbound. Never infer a signal from traffic here. Previously, movement evidence helped assign some phases, which limits the independence of this check. Plaza Entrance and Renaissance use assumed directions.
2. Require a full 300 seconds of archived frame coverage in a five-minute bin. Remove seconds touched by a receipt or adjusted observation gap over 1.5 seconds. At Palm Springs westbound, bin six has 296 covered seconds on the original strip and 299 on the remapped one. Both screens omit it. For each stable second require two supported seconds of the same color on each side, within the same early or later period. Yellow, missing reports, phase edges and missing coverage stay separate.
3. Use original measured vehicles only, SDK classes 1–9 and 15. Require the recorded provisional geometry to classify a straight SR-436 approach and departure. Exclude stationary context, uncertain timing and estimated fragments. Take the first forward crossing 10 m before the sensor center per session, local ID and direction. Interpolate the crossing time only between adjacent measurements no more than 1.5 seconds apart on both clocks. Do not connect fragments. A stricter subset continues on the same fragment to the sensor center.
4. For starts, look between 70 m and 10 m upstream for a change from at most 2.5 m/s to above 2.5 m/s. Require a valid chain moving above that speed to the crossing. Use the earlier timestamp of the speed-change bracket. No signal color enters this rule. Across the hour, 1,241 such starts fell in stable green and none in stable red. This sample requires visible through traffic and favors successful departures.
5. Switch to original receipt time on the map to count the same brackets using the saved unadjusted receipt offsets. Six passages move from edges into stable green and one moves from yellow to an edge. No passage switches directly between stable red and green. Both clocks give the same early Renaissance counts. Neither clock independently identifies when a physical lamp changed.

## Reproduce the local check

With the sealed November data and local study present, run `node scripts/sr436_phase_passage.cjs --publish` from the repository root. The command checks the existing phase decisions and map clock and writes only local aggregates. The optional panel is under the November 24 development timeline with the corresponding through phase selected. The comparison uses no December recording. A second calculation classified every five-minute group on both clocks, independently finding crossings and scanning backward for starts. It reproduced the three event types and seven coverage and phase categories for all 168 groups.

This evidence supports retaining the distinction between reported indications and unknown seconds. It does not justify assigning a missing green time, changing a controller setting or revising a CTM score.
