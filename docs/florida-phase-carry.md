# Can the model account for four consecutive counts at Essex?

[Open the westbound comparison](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=4#essexMass) · [How the passages were counted](florida-phase-essex.md) · [One interval at a time](florida-phase-availability.md)

At 13:31:39 on November 24, the replay with recovered Renaissance reports had **20.24 vehicle equivalents** on the entire westbound Essex approach. For 127 tracks to continue through the next five minutes with the modeled inflows, **at least 41.49** through vehicle equivalents would need to be on that approach at the start. This includes traffic still moving toward the junction. Before recovery, total stock was 21.97. Neither replay had enough traffic there.

The difference of about 21.25 in the recovered replay is a conditional shortfall. Adding that many vehicles to demand would change the physical replay and could change the inflows. These calculations give no basis for doing so.

## Which counts fit together?

The first 20 minutes start at 13:16:39 in America/New_York. Both replays use the same revised Boston input and the same frozen turn fractions. Only the available Renaissance reports differ. The two samples use the same November tracks and require stable phase 2 green under both versions of the receipt clock. Each observed count is a minimum to test. The calculation can release more traffic than the sample contains.

| Passage sample | Five-minute minima in order | Result with 2.31 vehicle equivalents at the start |
|---|---|---|
| Reached the sensor center without a break | 94, 91, 122, 127 | Can fit the relaxed accounting if 41.49–63.60 remain for interval four |
| All observed through passages on stable green | 113, 110, 152, 141 | Cannot fit. By 15 minutes the sample has 375 passages and the optimistic limit is 354.50 |

One way to meet the smaller minima is to release 94, 91, 144.12 and 127 vehicle equivalents respectively. At the start of the last interval this example has 41.49 on the approach, including 16.11 still in transit under the earliest possible admission times. A different distribution of arrivals within the same ten seconds could change the fraction in transit. This example establishes feasibility only under the assumptions below. In the physical model, queues, turns, downstream blocking and the availability of vehicles at each cell further constrain movement.

- Testing **only** the last minimum of 127 gives the same minimum stock of 41.49. The maximum rises to 119.51, the storage of the entire approach. Accounting for the first three minima reduces the upper end to 63.60.
- Removing the storage ceiling gives the same joint bounds for the smaller sample. The larger sample still fails in interval three.
- If initial stock at 13:16:39 could be chosen freely, the larger sample would require at least 62.19 immediately available through vehicle equivalents instead of the archived 2.31 total. This is a stress test. The recording does not establish a queue of that size.

## Correction to the inflow comparison

Both simulations admitted the same amounts from Plaza over each five-minute interval. **Within** the third interval, 12 ten-second blocks differed between 13:26:49 and 13:28:49. By 13:27:59 the recovered replay had admitted 59.12 vehicle equivalents more since recording start. The difference closed by 13:28:49. These are CTM flows. The previous note incorrectly described every ten-second inflow as identical. The prior calculations used each trace separately, so their limits remain unchanged.

[How much could the link receive from Plaza?](florida-phase-plaza.md) The thirty seconds immediately after the Renaissance gap show why similar five-minute totals can coexist with different modeled delays.

## How the check works

1. Hold the accepted inflow in each archived ten-second block fixed. Place it as early as the feeding Plaza greens and the first Essex cell's capacity allow. Multiply each admission by 1,767 / 1,842, the frozen share that continues straight. Credit all initial stock to through traffic at the stop line. Incoming traffic must traverse at least 11 one-second steps.
2. Let M(t) be initial stock plus cumulative through admissions after t steps. Let D(t) be cumulative through discharges, starting at zero. For storage S, require

   `max(0, M(t) − S) ≤ D(t) ≤ M(max(0, t − 11))`

   The left side limits total stock including traffic in transit. The right side excludes traffic still traveling. For this check all storage can hold through traffic. There is no downstream receiving restriction.
3. Increase D by zero to 4 × 2,300 / 3,600 per second of stable Essex phase 2 green, and by zero otherwise. Require the increment across each 300-second interval to meet the corresponding minimum. Pass the range of feasible cumulative departures forward. Reconstruct a complete discharge history at both extremes of M(900) − D(900), checking conservation, storage, transit and service each second. Count starting stock only once.
4. For the free initial stock test, compute the largest cumulative shortfall with zero starting stock. Each unit of extra stock could cover at most one unit of shortfall. Check that a feasible history exists at that lower bound before calling it sufficient in the relaxed calculation.
5. Earliest arrival alone need not give sharp bounds under finite storage. An independent linear program varies admissions within every ten-second block, keeps separate ready and total stock balances and optimizes the endpoints at second 900. It also minimizes initial stock independently. All 28 comparisons agreed on feasibility and every finite result agreed within 0.000001 vehicle equivalent.

## Reproduction and limits

With the saved local November summaries, run `node scripts/sr436_phase_carry.cjs` after the [availability check](florida-phase-availability.md). The [map calculation](../dashboard/static/florida-phase-carry.js) uses the existing local summaries. [JavaScript tests](../dashboard/tests/test_phase_carry.js) enumerate short discharge histories. The [independent linear programs](../dashboard/tests/test_phase_carry.py) require SciPy.

This check cannot resolve duplicated tracks, missed detections, access points, gate placement or actual starting queues. The two receipt clocks are related. The assumed phase assignments remain uncertain. No timing plan, demand, published errors or observed passages changed.
