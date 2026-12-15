# Does the difference between the two gates recur in earlier peaks?

[Open Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#peakStorage) · [Open Essex westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=3&metric=visibility#peakStorage) · [Inspect Hattaway eastbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=eastbound&site=1&metric=visibility#peakStorage)

**Boston westbound had more downstream crossings than the upstream count and the modeled storage could explain in both November 13 peaks.** Across the usable intervals this leaves at least **176.5 vehicle equivalents in the morning and 321.0 in the afternoon**. The residual could combine traffic entering the segment, losses at the upstream gate, repeated detections downstream and errors in geometry or assumed storage. Adding it to demand would treat all of those possibilities as new traffic.

The third period is the November 24 calibration hour. Only four of its twelve intervals passed the timing screen at Boston. A smaller discrepancy there gives limited information about relative accuracy. The two earlier periods also come from the same date and share the same sensors and assumed geometry. Recurrence can reveal a persistent limitation without validating a correction.

[Compare equal lengths of time](florida-gate-windows.md). Boston westbound has enough evidence to compare several ten-minute windows in both earlier peaks. November 24 supplies just one.

## Read one block on the map

On November 13 from 16:30 to 16:55 New York time, the 10 m gate at Boston westbound counted **982 crossings** and the 70 m gate counted **792**, a difference of 190. Even if the 60 m segment started completely full and ended empty, the model allows it to supply just 43.5 vehicle equivalents. This leaves **190 − 43.5 = 146.5** unexplained in those 25 minutes. Other nonoverlapping portions of that peak account for the rest of the 321.0. Each new block after a gap may start with any feasible number of vehicles.

Use the checkbox under “Does the difference recur in both peaks?” to exclude edge intervals and allow for uncertainty about which interval a sensor break began in. Boston still shows at least 152.5 and 250.5 vehicle equivalents in the morning and afternoon. Essex westbound also retains excesses in both peaks. At Hattaway eastbound, the small morning discrepancy disappears with this extra screen.

## Across the corridor

Each cell shows **minimum downstream excess / minimum upstream excess** in vehicle equivalents after allowing for storage, followed by the usable five-minute interval count in parentheses. The November 13 columns have up to 24 intervals each. November 24 has up to 12. A zero means storage could explain that side of the discrepancy. Excesses on both sides can occur at different times within the same period.

| Approach | Nov 13, 07–09 | Nov 13, 16–18 | Nov 24, 13:16:39–14:16:39 |
|---|---:|---:|---:|
| Cranes Roost EB | 0.0 / 96.8 (17) | 47.2 / 99.2 (20) | 0.0 / 0.0 (6) |
| Hattaway Dr EB | 2.2 / 0.0 (16) | 158.4 / 17.4 (20) | 42.4 / 0.0 (4) |
| Renaissance Dr EB | 1145.6 / 0.0 (16) | 1597.0 / 0.0 (20) | 538.8 / 0.0 (7) |
| Essex Ave EB | 115.4 / 0.0 (16) | 593.0 / 0.0 (12) | 684.6 / 0.0 (10) |
| Plaza Entrance EB | 30.4 / 0.0 (19) | 217.6 / 2.2 (20) | 17.2 / 0.0 (9) |
| Palm Springs Dr EB | 56.4 / 0.0 (16) | 107.4 / 0.0 (16) | 44.2 / 0.0 (9) |
| Boston Ave EB | 1743.0 / 0.0 (19) | 1487.0 / 0.0 (20) | 317.5 / 0.0 (4) |
| Cranes Roost WB | 0.0 / 0.0 (17) | 14.8 / 0.0 (20) | 0.0 / 0.0 (6) |
| Hattaway Dr WB | 1112.2 / 0.0 (16) | 1857.8 / 0.0 (20) | 385.4 / 0.0 (4) |
| Renaissance Dr WB | 255.2 / 0.0 (16) | 89.4 / 0.0 (20) | 34.4 / 0.0 (7) |
| Essex Ave WB | 120.6 / 0.0 (16) | 152.4 / 0.0 (12) | 300.4 / 0.0 (10) |
| Plaza Entrance WB | 415.0 / 0.0 (19) | 415.0 / 0.0 (20) | 392.0 / 0.0 (9) |
| Palm Springs Dr WB | 105.0 / 0.0 (16) | 63.0 / 23.5 (16) | 85.5 / 0.0 (9) |
| Boston Ave WB | 176.5 / 0.0 (19) | 321.0 / 0.0 (20) | 3.5 / 0.0 (4) |

Twelve of 14 approaches have a downstream excess in all three periods. Eleven retain that result after the extra exclusions. Differences in coverage and uninterrupted block duration affect how much storage can absorb. Use the per-interval column on the map for scale. A ranking of gate accuracy would need comparable observation windows and an independent reference.

## How the comparison works

1. **Use a common measurement rule.** Read saved, adjacent-frame crossing counts for both gates on the direction-specific SR-436 road, within 12 m of its mapped centerline. Both peak extractions used the November 24 rotation, reflection and bearing and checked sensor origins. Rotation stability and lane boundaries remain unverified. All eligible vehicle movements count, including turns. The check never requires survival to another gate or to a downstream location.
2. **Keep local identities local.** The underlying extraction used the first eligible crossing for each session and local ID per gate and direction, then checked the road mask. Consecutive frames must have a positive sensor step of at most 0.35 s, movement no faster than 60 m/s and at least as much longitudinal as lateral motion. The second receipt assigns the bin. Sensor clocks need no absolute alignment for this check. Lost IDs, occlusion, classification changes and delayed delivery can affect the counts.
3. **Screen timing at both gates.** Exclude every bin flagged for a sensor break or a receipt gap. November 13 used a 3 s receipt threshold and indexed sensor breaks in the arrival bin. November 24 used 1.5 s and marked both sides. The additional screen excludes the first and last bins of each recording and the bin before each November 13 sensor break. Across all approaches the basic screen retains 238/336, 256/336 and 98/168 intervals in table order. The extra screen retains 204, 228 and 82. There is no visibility, phase or clock correction filter in these three rows. The [earlier November 24 check](florida-gate-storage.md) also tests visibility and allows sampled and frame-pair readings to differ.
4. **Bound each side separately.** For downstream excess start with full storage. Add entries, subtract downstream crossings, count any deficit and clip the remaining stock to the range from zero to capacity. This keeps the greatest possible stock for the next interval. For upstream excess reverse the roles of the gates and use available space instead. A separate finite-storage calculation verifies that the two bounds add to the smallest sum of absolute discrepancies. Restart at every excluded bin. Never bridge a gap or cancel excesses from different periods.

## Reproducibility

The local script `scripts/sr436_gate_peak_storage.py` verifies 1,344 peak gate rows against saved timing, site IDs, aggregates and the November 24 reference before creating `nov-peak-gate-storage.csv` under the private gate audit. It checks an existing file byte for byte. The optional map supplement reads the verified table through `scripts/sr436_gate_checks.py`. The public code includes no raw tracks. Tests cover small stock paths exhaustively and compare both total residual and required capacity against independent linear programs for 316 blocks across the two screens.

The original demand, signal phases, matched trajectories, CTM results and comparison CSV are unchanged. There was no additional recording, trajectory reconstruction, model fitting or December 10 evaluation.
