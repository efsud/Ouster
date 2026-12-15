# Which crossings survive the longer track requirement?

[Inspect Boston westbound on the gate map](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#peakStorage) · [Review the gate evidence](florida-directional-gate-audit.md)

**At Boston westbound, crossings outside the original ±18 m strip were more likely to remain continuously visible than crossings inside it.** Comparing the same five-minute periods, the difference was **8.5 percentage points in the morning and 9.7 in the afternoon**. Requiring a long continuous path therefore increases the share that the old strip would have missed at this gate. It cannot explain why so many crossings were outside that strip in the first place.

At Cranes Roost eastbound the pattern reverses. Only one of the 456 outside entry crossings eligible across both peaks passed the longer check. Retention depends on the road and movement mix. Applying a Boston percentage to other sites would be unwarranted.

## From the first crossing to 30 m downstream

Both windows were recorded on November 13, 2026 in America/New_York. The AM peak is 07:00–09:00 and the PM peak is 16:00–18:00. The two columns with fractions give the number passing the entire path check divided by the number passing the opening crossing check. Both groups are on the direction-specific mapped road.

| Gate and period | Outside old strip | Inside old strip | Outside minus inside, same time weights |
|---|---:|---:|---:|
| Boston WB entry AM | 1,617 / 1,839 (87.9%) | 604 / 760 (79.5%) | +8.5 points |
| Boston WB entry PM | 2,133 / 2,300 (92.7%) | 768 / 925 (83.0%) | +9.7 points |
| Cranes Roost EB entry AM | 0 / 142 (0%) | 2,278 / 3,356 (67.9%) | −65.4 points |
| Cranes Roost EB entry PM | 1 / 314 (0.3%) | 3,525 / 4,235 (83.2%) | −83.0 points |
| Essex WB downstream AM | 99 / 101 (98.0%) | 2,580 / 2,725 (94.7%) | +1.9 points |
| Essex WB downstream PM | 197 / 200 (98.5%) | 3,004 / 3,099 (96.9%) | +1.4 points |

For example, Boston's morning share of crossings outside the old strip is 1,839 / 2,599 = **70.8%** at the opening check. It becomes 1,617 / 2,221 = **72.8%** among long continuous paths. These percentages answer a different question from the 87.9% retention rate above. None measures the fraction of real vehicles the sensor detected.

**Checks on gaps.** The two categories were observed together in 20 intervals in each Boston peak. Removing crossing intervals with a sensor-time break leaves differences of +8.4 and +9.7 points. For Cranes Roost eastbound the corresponding figures are −69.1 and −83.0. At Essex westbound downstream they are +1.6 and +0.7. These exclusions concern the crossing interval. The longer check separately requires continuity throughout the path.

Among Boston morning crossings outside the strip, 222 failed the full check. Of those, 31 otherwise met the continuity requirement and failed only because a later part of the path touched an interval affected by a receipt gap. In the afternoon, 5 of 167 failures fall into that group. The remaining failures could reflect a turn, an occlusion, an identity or class change, a tracking interruption, the edge of the recording or the mapped-road tests. The saved totals cannot assign individual causes.

## All approaches

Positive differences mean greater retention outside the old strip. A dash means no interval contained eligible crossings from both groups. There are 29 supported comparisons out of 56. The weight sums the smaller group count in each common interval. It is a measure of support, not the number of verified vehicles or matched pairs. Sparse examples such as Hattaway eastbound at 10 m are particularly unstable.

| Approach | Gate m | AM bins | AM weight | AM difference, points | PM bins | PM weight | PM difference, points |
|---|---:|---:|---:|---:|---:|---:|---:|
| Cranes Roost EB | 70 | 19 | 142 | −65.4 | 21 | 314 | −83.0 |
| Cranes Roost EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Cranes Roost WB | 70 | 0 | 0 | — | 4 | 4 | −16.1 |
| Cranes Roost WB | 10 | 19 | 1275 | 5.0 | 21 | 1947 | 0.8 |
| Hattaway Dr EB | 70 | 0 | 0 | — | 0 | 0 | — |
| Hattaway Dr EB | 10 | 1 | 1 | −97.6 | 3 | 4 | −96.7 |
| Hattaway Dr WB | 70 | 20 | 446 | −3.4 | 20 | 529 | −8.4 |
| Hattaway Dr WB | 10 | 20 | 571 | 2.6 | 20 | 743 | 3.2 |
| Renaissance Dr EB | 70 | 0 | 0 | — | 0 | 0 | — |
| Renaissance Dr EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Renaissance Dr WB | 70 | 0 | 0 | — | 0 | 0 | — |
| Renaissance Dr WB | 10 | 11 | 21 | 2.0 | 20 | 96 | −0.7 |
| Essex Ave EB | 70 | 6 | 7 | −82.6 | 6 | 9 | −70.5 |
| Essex Ave EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Essex Ave WB | 70 | 0 | 0 | — | 0 | 0 | — |
| Essex Ave WB | 10 | 20 | 101 | 1.9 | 20 | 200 | 1.4 |
| Plaza Entrance EB | 70 | 0 | 0 | — | 0 | 0 | — |
| Plaza Entrance EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Plaza Entrance WB | 70 | 20 | 655 | −6.9 | 20 | 778 | −15.6 |
| Plaza Entrance WB | 10 | 20 | 1050 | 0.4 | 20 | 1159 | −0.8 |
| Palm Springs Dr EB | 70 | 0 | 0 | — | 0 | 0 | — |
| Palm Springs Dr EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Palm Springs Dr WB | 70 | 19 | 61 | 42.2 | 20 | 136 | 53.8 |
| Palm Springs Dr WB | 10 | 20 | 516 | 7.1 | 20 | 678 | 12.9 |
| Boston Ave EB | 70 | 0 | 0 | — | 0 | 0 | — |
| Boston Ave EB | 10 | 0 | 0 | — | 0 | 0 | — |
| Boston Ave WB | 70 | 20 | 760 | 8.5 | 20 | 925 | 9.7 |
| Boston Ave WB | 10 | 20 | 681 | 13.8 | 20 | 816 | 14.3 |

At Renaissance westbound entry there were no eligible inside crossings in either peak. Its missing comparison reflects lack of overlap. At Palm Springs westbound entry the large positive differences rely on only 61 and 136 inside crossings. Plaza westbound entry shows the opposite direction in both peaks. A higher or lower retention rate does not identify the correct lateral cutoff.

## Method and independent checks

1. Keep the original November 24 projection and mapped ±12 m road strips for the earlier peaks. Their stability across dates is unverified. Classify an on-road entry or downstream crossing by whether the lateral coordinate at that gate exceeded 18 m in absolute value. Use the first eligible adjacent-frame bracket per session and local ID at each gate. The fixed projection, longitudinal direction, speed and timing checks stay unchanged.
2. For the opening check, require both ends of the bracket to avoid five-minute intervals touched by a receipt gap over three seconds. Group by the second frame's receipt time. For the full check, require all remaining gates in order through the origin and 30 m downstream, with uninterrupted local ID, class and eligible frame progression. No part of the path may touch an interval affected by such a gap. The 70 m test includes crossing the 10 m gate. The 10 m test starts there.
3. Within each class, let N be mapped crossings, G the opening cohort, C continuous paths before the whole-path interval exclusion and H the final cohort. In each interval the number excluded solely by the added receipt-gap rule lies between max(0, G + C − N − H) and min(G, C) − H. Sum the bounds across intervals. At Boston WB entry these limits coincide for both classes and peaks.
4. Compute H/G separately for each class and interval with both denominators positive. Weight both rates by the same smaller denominator in that interval, then subtract the weighted inside rate from the weighted outside rate. This reduces sensitivity to the time mix. It does not balance movement type, visibility or speed. Across different gates the same traffic can appear more than once.

The [calculation](../scripts/sr436_gate_retention.py) checks 1,344 archived bin records against both peak tables and the original per-stream aggregates. [Tests](../dashboard/tests/test_gate_retention.py) verify the weighted rates independently with SQL and enumerate the possible overlaps of the two screening rules. Reproduce with `python -B scripts/sr436_gate_retention.py` using the previous local peak reports. The resulting `peak-gate-retention.csv` stays local. No recording, match, count, clock, geometry or CTM result was changed.
