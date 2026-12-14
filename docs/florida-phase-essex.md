# Did westbound traffic move through Essex when the model held it back?

[Open the four five-minute comparisons](http://127.0.0.1:8773/florida-phase-study.html?date=boston&dir=westbound&site=3&bin=2#essexThrough) · [Check the blocking calculation](florida-phase-supply.md) · [Review the demand assumptions](florida-boston-phase-interaction.md)

**The recorded tracks conflict with the original replay's near-zero westbound through flow at Essex.** On November 24 from 13:21:39 to 13:26:39, 110 observed straight-through tracks crossed the assumed stop line on stable phase 2 green using both versions of the receipt clock. Of these, 91 continued the next 10 m on the same fragment. The original clock gave the CTM less than 0.01 vehicle equivalent of through flow in those green seconds. With the additional Renaissance signal reports the range is **99.53–102.84**. The Essex signal and revised Boston input of 1,437 westbound entries stayed fixed.

The result supports the direction of the modeled change during that interval. It cannot establish the true through count, the exact seconds of blockage or the identity of vehicles at the next intersection. Both timestamps come from the same recording. These November data were already used in development.

## What the other intervals show

The table uses stable green seconds at Essex and the face 10 m before the sensor center. Both model columns count through flow to the first downstream cell toward Renaissance. Times use America/New_York. Fractional bounds are rounded outward.

| Start | Stable P2 green, s | Recorded passages on both clocks | Of those, reached center | CTM before | CTM with reports |
|---|---:|---:|---:|---:|---:|
| 13:16:39 | 143 | 113 | 94 | 101.59–107.44 | 104.13–109.99 |
| 13:21:39 | 133 | 110 | 91 | <0.01 | 99.53–102.84 |
| 13:26:39 | 167 | 152 | 122 | 227.53–230.09 | 117.09–123.14 |
| 13:31:39 | 188 | 141 | 127 | 98.96–105.60 | 97.98–104.62 |

In the third interval the original replay released a large pulse after the downstream gap. The recovered replay cuts that pulse substantially. In the fourth interval even the upper estimate of 104.62 is below the 127 tracks that continued to the center. The two observed columns are nested samples. They do not bracket the true count. Missing detections can lower both and duplicate local IDs can inflate them. The model represents all through traffic and does not replicate the observation filters.

In every row, all stable phase 2 green seconds were also stable phase 6 green seconds. No track passed on stable phase 2 red on both clocks. These passages cannot determine which phase governed westbound traffic. The [separate edge check](florida-phase-edges.md) explains why matching green endings at Essex does not imply matching durations.

[Check how much traffic was available in the fourth interval](florida-phase-availability.md). The recovered replay could supply at most 113.04 vehicle equivalents even if every movement went straight. Removing only the downstream restriction cannot reconcile that with the 127 tracks continuing to the center.

## Why 88 entries and 110 passages can coexist

- **88** is the revised-demand dashboard's observed upstream gate count in the second interval. That gate is 70 m before the sensor center.
- **118** straight-through passage events met the separate trajectory screen at the 10 m gate on the adjusted clock. Of these, 110 were on stable green on both clocks, three were near a change and five were on yellow. A vehicle could have crossed the upstream gate earlier or first appeared between the gates. The extraction rules also differ.
- **91** of the 110 reached the center without a break after the gate. This test requires no connection between sensors. It does not require the vehicle to have been seen at the upstream gate.
- **14.81 s/vehicle** is the recorded delay comparison for the second interval. Its model predictions were 126.10 and 19.97 s/vehicle. Only completed traversals enter the delay calculation. The original simulated eligible mass was just 1.55 vehicles. Delay cannot be recovered by subtracting the 88 and 110 counts.

## How we checked the comparison

**Observed tracks.** The [previous passage audit](florida-phase-passage.md) kept observed through fragments with reliable timing, excluded estimated connections, and required bracketing samples no more than 1.5 s apart on both clocks. It retained the earliest crossing for each session and local ID at this site. This comparison reads its saved joint clock classifications. A crossing counts only when both timestamps place it in the same five-minute interval on stable green. Taking the smaller of two independent totals would not guarantee that the same events qualified.

**Timing.** A stable green second has two covered green seconds on either side. The existing audit also excludes margins at the start of the recording and the 620-second split. For all four bins the stable seconds reconstructed from the frozen Essex clock match the archived coverage-screened totals. Since exclusion can only remove seconds, the surviving sets agree. The [two-phase comparison](florida-phase-contrast.md) supplies the simultaneous phase 6 result.

**Model.** Let F be inflow to the first Renaissance-bound cell in a ten-second block. That cell can receive through traffic from Essex and turns from the side streets. Let A be all Essex westbound service, B the maximum allowed side inflow, G the through capacity on stable green and H the through capacity on the remaining green seconds. Each capacity uses its source cell and the reported green seconds of the appropriate phase. The modeled through flow T and its stable portion U obey

```
max(0, F − B) ≤ T ≤ min(F, A, G + H)
max(0, F − B − H) ≤ U ≤ min(F, A, G)
```

No ten-second block here contains both an arterial green and a side green feeding the same cell. This makes T identifiable from the cached inflows. The allocation within green remains uncertain. For example, the second interval had 139 green seconds in total and 133 stable ones. The recovered model passes 107.78 vehicle equivalents over all green seconds, of which 99.53–102.84 fall on stable green. The timing bounds express aggregation uncertainty. They are not statistical confidence intervals.

## Reproduce locally

Run `node scripts/sr436_phase_essex.cjs --publish` after the November passage, contrast and Boston phase summaries. Run `node --test dashboard/tests/test_phase_essex.js` for the [regression tests](../dashboard/tests/test_phase_essex.js). The [comparison](../scripts/sr436_phase_essex.cjs) verifies archived clocks, movement connections, phase masks and flow balances. A separate linear program with per-second flows reproduced all 32 lower and upper endpoints for stable and total through flow across the two runs and four bins.

The optional map supplement uses the November source clocks, geometry, physics and aggregate flow traces. No new trajectory scan, traffic simulation, timing edit, change to the reference scores or December selection was used.
