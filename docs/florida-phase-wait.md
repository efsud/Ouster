# Did the whole network save time once outside queues are included?

[Inspect the November pair](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=6&metric=delay&bin=0#sourceQueues) · [Compare Plaza Entrance](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=4&metric=delay&bin=0#sourceQueues) · [Check the signal opportunities](florida-phase-side.md)

**Greens and completion totals alone leave overlapping time ranges.** The [additional first-cell density check](florida-phase-head.md) separates them. This note documents the intermediate calculation. On November 24, recovering the partial signal reports reduced time inside the 217 modeled road cells by 74.94 vehicle-hours. Drivers in the model could also wait outside the network to enter. Here the rate of admission may take any value up to entry capacity.

This comparison keeps the same 1,437 westbound inputs at Boston in both runs. Both cover 13:16:39 to 14:16:39 in America/New_York. The changes in the second run come from partial reports at Renaissance. No signal timing was edited.

## Time during the hour

Each row is in vehicle-hours. The side-street and arterial waiting rows include only the external source queues. The road row includes travel and waiting inside the model. Adding these three rows counts each location once. We round interval endpoints outward and calculate totals before rounding.

| Location | Before recovery | With recovered reports |
|---|---:|---:|
| On the road cells | 362.79 | 287.85 |
| Outside the two SR-436 entrances | 1.08–121.46 | 0.19–116.52 |
| Outside the 13 side streets | 376.71–700.66 | 371.49–666.62 |
| **All locations** | **740.58–1,184.90** | **659.54–1,070.99** |

The earlier [bounds using entry capacity alone](florida-phase-origins.md) were 589.38–1,879.34 and 500.50–1,794.59. The extra evidence narrows the ranges by **65.6% and 68.2%**, respectively. These are limits from the saved information. They carry no probability or confidence level. Overlap leaves the ordering unresolved. Picking the two midpoints would create an unsupported estimate.

A useful next measurement would be to record the waiting mass at each model source every second, or sum it directly by five-minute interval. This would separate actual model waiting time from the assumptions used for these bounds. Field validation would still need independent side-street demand, lane and signal information.

## Which side streets matter most?

These are vehicle-hours spent outside over the hour. The map now shows the tighter bounds using first-cell densities under **See side-street delay and queues separately**. For example, a queue of 12 vehicle equivalents lasting five minutes contributes one vehicle-hour. A queue measurement at a single instant does not determine this area.

| Approach | Before recovery | With recovered reports |
|---|---:|---:|
| Cranes Roost from north | 89.32–98.02 | 89.32–98.02 |
| Cranes Roost from south | 118.34–132.10 | 118.01–126.73 |
| Hattaway Dr from north | 54.12–79.87 | 52.82–61.50 |
| Hattaway Dr from south | 1.84–45.37 | 0.90–43.31 |
| Renaissance Dr from north | 2.01–8.53 | 0.08–8.95 |
| Essex Ave from north | 0.00–12.67 | 0.00–12.98 |
| Essex Ave from south | 2.29–15.61 | 1.58–6.65 |
| Plaza Entrance from north | 29.99–91.55 | 29.99–91.55 |
| Plaza Entrance from south | 0.70–12.41 | 0.70–12.41 |
| Palm Springs Dr from north | 4.23–16.25 | 4.23–16.25 |
| Palm Springs Dr from south | 33.14–41.84 | 33.14–41.84 |
| Boston Ave from north | 35.12–104.32 | 35.12–104.32 |
| Boston Ave from south | 5.55–42.20 | 5.55–42.20 |

The largest remaining side-street uncertainties are from the north at **Boston** and **Plaza Entrance**. Their ranges span 69.19 and 61.55 vehicle-hours. Together they account for about 44% of the width of the side-street range with recovered reports. Equal bounds across two runs do not prove equal queue histories.

## What constrains the ranges?

For a given side street, consider the beginning of second t. Let B be the waiting demand outside at the beginning of the hour, r the constant new demand per second and C(t) the cumulative completed mass that entered the road during this hour. Let Q(t) be the outside queue and N(t) those new admissions still inside the approach.

**Q(t) + N(t) = B + rt − C(t)**

This accounting follows the cohort marked as it enters the 60 m approach. Vehicles already inside at the start stay outside that cohort. Traffic waiting outside at the start joins the cohort upon admission.

1. **Earliest completions.** Cap C(t) at both the saved whole-hour completed volume and the most that could pass by t. The latter follows the [shared stop calculation](florida-phase-side.md) with constant turn shares, four steps of minimum transit and the replay greens up to t. Red, yellow and unknown indications earn no service in this replay.
2. **Latest completions.** C(t) must be large enough for the remaining green capacity to handle all other completions. Count any second with a green for at least one active movement once, even if two could move. Multiply by shared stop capacity. Subtract that allowance from the final completed total and enforce a minimum of zero.
3. **Outside queue.** N(t) lies between zero and the road storage. Use both completion bounds in the equation above. If the entry can admit up to K per second, then r − K ≤ Q(t + 1) − Q(t) ≤ r. Apply this limit forward and backward, using the known initial queue and the saved ending value or its bounds.
4. **Inside time.** In each five-minute interval, the tagged vehicles' time cannot exceed the total area from the four cells' densities. Subtract that area from the minimum combined time to tighten the outside lower bound. Across the hour, the tagged time must include at least the completed trips' travel time, equal to saved delay seconds plus completed volume times 60 m divided by free speed. Deduct this from the upper bound on combined time. This last constraint applies only to the hour because completion times by side-street interval were unavailable.
5. **Sum over the recording.** Count beginning-of-second stocks at t = 0 through 3,599. The last stock constrains the calculation but adds no time. Keep the [earlier bounds](florida-phase-origins.md) on the two arterial inputs, where five-minute admissions and outside stocks at the cuts are known. Sum the outside bounds and add road time once. Waiting beyond the end of the recording is excluded.

## Checks and limitations

The [dashboard calculation](../dashboard/static/florida-phase-wait.js) uses saved summaries. The [offline check](../scripts/sr436_phase_wait.cjs) verifies those inputs against the earlier source and signal checks. [Small exhaustive tests](../dashboard/tests/test_phase_wait.js) include vehicles already on the road at the start, interrupted greens, unfinished traffic and the final time boundary.

A separate [linear program](../dashboard/tests/test_phase_wait.py) optimizes per-second outside queues and cumulative discharges by movement. It enforces joint capacity, eligibility, the two time-area constraints, storage and admission rates. All **52 extrema** for 13 approaches, two clocks and two optimization directions lay inside the reported bounds. Of these, 35 matched the endpoints within 0.000001 vehicle-hour. The others were tighter, by at most 4.69 vehicle-hours. This verifies conservative arithmetic under the assumed model. The calculations make no field claim about the signal assignments or demand.

Run `node scripts/sr436_phase_wait.cjs` after the source and service checks with local November data, then `python -B -m unittest dashboard.tests.test_phase_wait` with SciPy. The detailed report stays in the ignored `nov-external-wait.json`. No observations, CTM outputs, phase assignments or published scores change.
