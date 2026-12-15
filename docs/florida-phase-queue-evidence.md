# Why slow traffic can produce a zero recorded queue

[Inspect Cranes Roost westbound](http://127.0.0.1:8773/florida-phase-study.html?date=nov&metric=queue&site=0&dir=westbound&bin=2#queues) · [Compare Plaza Entrance eastbound](http://127.0.0.1:8773/florida-phase-study.html?date=nov&metric=queue&site=4&dir=eastbound&bin=1#queues) · [Review the CTM queue comparison](florida-phase-queues.md)

**Every one of the 50 zero queue results contained slow traffic.** The recorded queue measures a line of slow vehicles beginning near an assumed stop line. Across these 50 five-minute comparisons, qualifying slow traffic appeared in 7,920 seconds. In 7,902 of those seconds, the nearest eligible vehicle was farther than 12 m upstream of the assumed line. Only 18 seconds started a positive queue under the existing rule.

The main unresolved measurement is the distance between the assumed line and where vehicles actually stop. A surveyed stop line and lane layout registered to each sensor, plus synchronized independent footage of the fronts and tails of queues, would help distinguish a placement error from tracking gaps, turns and genuine stopping behavior. These results give no reason to shift a gate to improve fit. The original observations, CTM inputs, masks and scores remain unchanged.

## One example on the map

At Cranes Roost westbound on November 24, 2026, the interval beginning at 13:21:39 America/New_York had 300 seconds with frame coverage.

| What the measured fragments show | Seconds |
| --- | ---: |
| No usable position in the segment | 1 |
| Only moving traffic among valid speed samples | 22 |
| Slow samples excluded by the movement filter | 95 |
| Eligible slow traffic farther than 12 m from the assumed stop line | 182 |
| A positive connected queue | 0 |

The recorded delay was 3.96 s/vehicle across 74 completed traversals. The measured queue p95 was 0 m. In each of the 182 eligible slow seconds, at least one qualifying vehicle also had an absolute longitudinal displacement rate at or below 2.5 m/s. Sorting the nearest eligible slow vehicle distance for each second, the 15th closest was 24.36 m upstream of the assumed line. A positive p95 requires at least 15 seconds with a positive tail out of 300. This example explains how delay can be positive while the queue proxy remains zero.

The [replay comparison](florida-phase-windows.md) shows a simulated queue p95 of 20 → 60 m at this location. Its cells measure congestion using critical occupancy. The difference between model and recording cannot establish a 60 m error in the field.

## How representative are these cases?

Across seven intersections, two directions and twelve five-minute periods, 112 of 168 approach intervals had complete frame coverage. The original comparison allowed 59 queue pairs after the remaining eligibility checks. All nine nonzero queue percentiles in those 59 pairs came from Plaza Entrance. Another 23 nonzero results occurred among 53 fully covered intervals without paired scores. Those intervals remain excluded. For instance, ten fully covered Essex eastbound intervals had positive queue p95 but none qualified for the original queue comparison. A missing score can hide material observations.

The table covers the eight site and direction combinations with at least one scored queue pair. The last two columns count seconds only in the 50 zero-p95 intervals.

| Approach | Paired bins | Zero p95 | Eligible slow seconds | Positive queue seconds |
| --- | ---: | ---: | ---: | ---: |
| Cranes Roost EB | 6 | 6 | 1,288 | 1 |
| Cranes Roost WB | 6 | 6 | 921 | 0 |
| Hattaway Dr EB | 8 | 8 | 1,498 | 0 |
| Essex Ave WB | 10 | 10 | 1,372 | 0 |
| Plaza Entrance EB | 9 | 5 | 334 | 14 |
| Plaza Entrance WB | 7 | 2 | 135 | 1 |
| Palm Springs Dr EB | 9 | 9 | 1,522 | 2 |
| Boston Ave WB | 4 | 4 | 850 | 0 |
| Total | 59 | 50 | 7,920 | 18 |

## How each second was classified

1. Use the sealed November 24 plotted observations and the existing vehicle class and direction filters. Exclude all estimated fragments and matches. Use only intervals where the archived coverage count confirms all 300 seconds. The footprint extends from 70 m to 10 m upstream of the sensor origin. The latter is the assumed stop line.
2. At each integer second inside a measured point bracket, locate the vehicle using the [existing KPI calculation](../scripts/florida_hour_kpis.cjs). Use the ending speed sample, reject unavailable or negative speeds and skip brackets longer than three seconds. No interpolation across separate fragments is allowed. The same observed fragment can contribute at several seconds.
3. Apply the 2.5 m/s threshold, omit stationary context and fragments with a non-straight turn label. A missing turn label alone does not establish through movement, but remains eligible under the original rule. Begin at the stop proxy and proceed upstream through consecutive distances with gaps at most 12 m. The tail stops at the first larger gap.
4. Rank the 300 nonnegative tails. The original interpolation uses 95% of the 285th smallest and 5% of the 286th. With 14 or fewer positive tails the result is zero. Independently rank the closest positive distance per eligible second. If at least 15 such seconds exist, the 15th distance must be at most 12 m for the percentile to be positive. That distance tests the first connection only. It does not locate the physical stop line.

The 15,000 seconds in the zero-p95 intervals partition into 801 without a usable position, 2,641 with moving traffic only, 3,638 with slow positions excluded by existing movement rules, 7,902 with eligible slow traffic too far from the proxy, and 18 with a positive queue. All 122,217 position samples inside these segments had a finite nonnegative speed. A recorded speed can still be inaccurate.

In all 50 intervals, at least 34 seconds showed eligible slow traffic with a low displacement rate in the same point bracket. The median 15th distance was 17.97 m across intervals, ranging from 12.71 to 27.05 m. Only Plaza Entrance eastbound interval 2 would have reached the 15-second requirement by also counting excluded turning vehicles near the line. No turns were added. These checks share a sensor stream and cannot verify true vehicle speeds or identities.

## Verification and reproduction

The [diagnostic](../scripts/sr436_phase_queue_evidence.cjs) checks the sealed snapshot digest and uses 29,343 measured vehicle fragments in memory. Its independent position calculation reproduced the existing queue tail for all 33,600 seconds in the 112 fully covered intervals. Counts, completed traversals, control delay, stopped time and queue percentiles matched the stored observations. On the three fully covered corridor intervals, positive queue totals also matched the directional and corridor aggregates, including 237, 467 and 381 positive approach-seconds across the corridor. This is software and measurement consistency evidence only.

With the local November snapshot, original reference and saved paired report available, run

```sh
node scripts/sr436_phase_queue_evidence.cjs --publish
node --test dashboard/tests/test_phase_queue_evidence.js
```

The publication option writes a local aggregate supplement containing only the 59 eligible comparisons. No raw payloads, IDs, calibration changes or field labels are produced. Choose **November 24 · Development**, **Queue p95** and **Why can delay improve while the queue error grows?** on the phase page. The bar groups seconds by proximity. It does not show chronological order. The supplemental evidence is unavailable for December 8 and the separate Boston experiment.
