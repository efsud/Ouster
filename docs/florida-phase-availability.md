# Was there enough traffic in the Essex model to reproduce the fourth interval?

[Inspect the fourth interval on the phase map](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=4#essexMass) · [Review the observed passages](florida-phase-essex.md) · [Check downstream blocking](florida-phase-supply.md)

**No, given the starting inventory and the traffic actually admitted from Plaza Entrance.** In the November 24 replay with additional Renaissance reports, Essex westbound began the fourth interval with 20.24 vehicle equivalents on the approach and received another 92.80. Even if every vehicle went straight and none had to wait, at most **113.04** could pass. The recording contains **127** straight-through tracks that crossed the assumed stop line on stable green on both receipt clocks and continued to the sensor center. Another 14 passed the gate without meeting the continuation test.

This discrepancy persists even if the downstream road can receive unlimited traffic. It points to a difference between the available modeled traffic and the observed track counts. The cause remains open. It could involve upstream flow, unmodeled access, the starting queue, direction or turn classification, duplicate identities or the assumed count line. The result gives no basis for adding 14 vehicles to demand.

## Five-minute comparison

The table uses the revised Boston input for both replays. Times use America/New_York. Each interval starts with its own archived stock. Model limits are rounded upward. The last two columns describe the same recording in both runs.

| Start | All available, before | All available, recovered | Through limit, before | Through limit, recovered | Reached center | Observed on green |
|---|---:|---:|---:|---:|---:|---:|
| 13:16:39 | 130.34 | 130.34 | 118.83 | 118.83 | 94 | 113 |
| 13:21:39 | 116.11 | 113.55 | 111.90 | 109.34 | 91 | 110 |
| 13:26:39 | 267.57 | 153.12 | 245.23 | 130.78 | 122 | 152 |
| 13:31:39 | 114.78 | 113.04 | 107.49 | 105.75 | 127 | 141 |

The second interval had sufficient modeled stock to account for the 91 continuing tracks, but the original replay discharged almost no through flow. The [receiving check](florida-phase-supply.md) explains the downstream restriction. In the third interval the original replay started with 114.55 vehicle equivalents still present, compared with 0.10 after recovery. In the fourth interval, available traffic falls short even before imposing a receiving constraint.

**All available** is the stock at the start plus all vehicle equivalents admitted at the Plaza end during the interval. **Through limit** also applies the modeled through share, the earliest time new traffic can reach the stop line and capacity on stable green. The archived CTM's actual stable-green discharge after recovery in the fourth interval was bounded by 97.98–104.62 vehicle equivalents. The optimistic limit of 105.75 allows all available through traffic to use stable green without downstream blocking.

## Which assumptions matter in the fourth interval?

| Upper bound with the additional reports | Vehicle equivalents |
|---|---:|
| Fixed through share and at least 11 one-second steps | 105.75 |
| Allow all incoming movements to go straight | 109.38 |
| Keep the through share but allow instantaneous travel | 109.27 |
| Allow all movements to go straight and travel instantly | 113.04 |

The unrounded fourth-interval input was 20.23686 already on the approach and 92.80224 admitted. With the frozen through share of 1,767 / 1,842, at most 109.26051 are available for through service before timing constraints. All starting stock is deliberately treated as immediately available through traffic. The 11-step minimum follows from the 11 sequential CTM cells. It is a computational lower limit on travel time. It does not describe measured travel speeds.

## What if the five-minute boundary moves waiting traffic between rows?

Adding the four starting stocks would credit the same waiting traffic more than once. The cumulative check starts with just 2.31 vehicle equivalents and adds the archived inflows from that point forward. **Correction.** The two replays admit equal totals over each **five-minute interval**. Twelve individual ten-second blocks within the third interval differ. Computing each replay separately still gives the same cumulative optimistic limits at the four end times. The [joint check](florida-phase-carry.md) measures the timing difference and tests whether the same stock can support successive counts.

| Time from recording start | All available | Through limit | Reached center | Observed on green |
|---|---:|---:|---:|---:|
| 5 minutes | 130.34 | 118.83 | 94 | 113 |
| 10 minutes | 233.22 | 223.80 | 185 | 223 |
| 15 minutes | 386.24 | 354.50 | 307 | 375 |
| 20 minutes | 479.04 | 456.12 | 434 | 516 |

All 516 observed passage events exceed the 20-minute supply of 479.04 even with turns and travel time relaxed. The smaller 434-track subset fits under the cumulative limit. A cumulative check cannot establish that every five-minute target could be met at the correct time. Neither track count is a verified count of distinct physical vehicles.

## Method and independent checks

1. Keep the November replays, 1,437 westbound Boston entries, route shares, clock masks and cell capacities unchanged. Verify the per-block balance of starting stock plus incoming flow minus departures against ending stock. Use modeled inflow into the entire Essex approach, upstream of its separate 70 m measurement gate.
2. Within each ten-second block, allocate the admitted flow to the earliest seconds permitted by Plaza phases 2, 8 and 7 for the three feeding movements and the capacity of the receiving cell. Any earlier arrival can wait without cost in this relaxation. This front-loaded allocation maximizes cumulative available traffic at every step. Plaza phase assignments remain assumptions.
3. Give the starting stock immediate access to the stop line. Newly admitted traffic can reach it only after the minimum cell-step lag. On each stable green second allow up to the Essex stop capacity of 4 × 2,300 / 3,600 vehicle equivalents. Stable phase 2 green requires two green seconds on either side and uses the same boundaries as the passage screen.
4. Independently bound departures at each time split by the stock available up to that split plus remaining green capacity. The smallest such upper bound agrees with the earliest-arrival calculation. A separate linear program chose arrivals within each reported block, conserved waiting stock and maximized stable discharge. All 64 comparisons agreed within 0.000001 vehicle equivalent.
5. Keep the interpretation conditional. Changing signals could also change the starting stock and admitted traffic. These limits cannot predict such an intervention, identify which gate is correct or validate downstream vehicle identities.

Run `node scripts/sr436_phase_availability.cjs` after the Essex passage audit. The [map calculation](../dashboard/static/florida-phase-availability.js) uses locally archived summaries. [JavaScript tests](../dashboard/tests/test_phase_availability.js) check arrival order, topology and stock accounting. [Python tests](../dashboard/tests/test_phase_availability.py) verify the independent optimization with SciPy. No new simulation, training, demand change or revision to the published errors was used.
