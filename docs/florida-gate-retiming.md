# Could crossings have fallen in the wrong five-minute interval?

[Open the Boston westbound gate evidence](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#gateProportion) · [Check the influence of individual intervals](florida-gate-influence.md)

**Shifting crossings between neighboring five-minute intervals cannot explain the combined November discrepancy at Boston westbound if every uninterrupted block keeps its totals.** Even if timing inside those blocks is ignored entirely, the mapped counts require room for 190 vehicle equivalents between the two gates. The model allows 43.5. Allowing a single percentage adjustment to the upstream counts still requires 69.06.

There is an important limit to this finding. A time error that moves events into or out of a recording or across an excluded gap could change the totals themselves. This check does not rule out that possibility or establish the sensor clock convention.

## Boston in two blocks

On November 13, two intact 25-minute blocks constrain the answer. The times are in America/New_York. E is the 70 m entry count and X the count crossing the 10 m gate.

| Block | E | X | Necessary condition for one entry multiplier m at storage 43.5 |
|---|---:|---:|---|
| 07:15–07:40 | 747 | 792 | m ≤ (792 + 43.5) / 747 ≈ 1.1185 |
| 16:30–16:55 | 792 | 982 | m ≥ (982 − 43.5) / 792 ≈ 1.1850 |

The limits conflict. Fitting both would require storage of at least (982 × 747 − 792 × 792) / (747 + 792) = 11,810 / 171 ≈ **69.06**. No other retained block demands more space at the common factor that meets this threshold. The [original calculation](florida-gate-capacity.md) retaining all five-minute boundaries required 71.31.

**The morning alone is more sensitive.** With the stricter timing exclusions, a single multiplier required 52.65 when using all five-minute boundaries but only 43.04 when disregarding internal timing. That narrowly fits the assumed 43.5. Unscaled morning counts still need 124, and the afternoon alone needs 66.80 even with a multiplier. A passing morning check cannot justify a correction for the full corridor.

## Comparison across all seven sites

The three periods are November 13 morning and afternoon and the November 24 calibration hour. Each row is tested separately. These are required storage amounts in vehicle equivalents under the stricter timing exclusions. “Unscaled” retains both gate totals per block. The last two columns allow any one nonnegative multiplier on entries for that approach across all three periods.

| Approach | Intact blocks | Modeled storage | Unscaled, block totals | Factor, five-minute cuts | Factor, block totals |
|---|---:|---:|---:|---:|---:|
| Cranes Roost EB | 13 | 34.8 | 117 | 98.30 | 98.30 |
| Hattaway Dr EB | 11 | 34.8 | 166 | 105.24 | 105.24 |
| Renaissance Dr EB | 10 | 34.8 | 1079 | 235.35 | 235.35 |
| Essex Ave EB | 10 | 52.2 | 412 | 194.38 | 194.38 |
| Plaza Entrance EB | 10 | 34.8 | 134 | 88.36 | 88.36 |
| Palm Springs Dr EB | 10 | 34.8 | 136 | 70.51 | 70.51 |
| Boston Ave EB | 10 | 43.5 | 662 | 136.14 | 124.19 |
| Cranes Roost WB | 13 | 52.2 | 67 | 55.74 | 55.74 |
| Hattaway Dr WB | 11 | 34.8 | 737 | 183.67 | 183.67 |
| Renaissance Dr WB | 10 | 34.8 | 290 | 110.64 | 101.45 |
| Essex Ave WB | 10 | 34.8 | 173 | 48.47 | 48.47 |
| Plaza Entrance WB | 10 | 43.5 | 255 | 104.88 | 104.88 |
| Palm Springs Dr WB | 10 | 43.5 | 144 | 102.14 | 97.83 |
| Boston Ave WB | 10 | 43.5 | 190 | 71.31 | 69.06 |

The stricter screen groups 514 usable approach intervals into 148 uninterrupted blocks. The basic screen groups 592 into 168. With either screen, all 14 approaches still fail the combined test at the modeled capacity. Only Cranes Roost westbound becomes feasible with both a multiplier and a hypothetical extra lane of 8.7 vehicle equivalents. Even with that space, unscaled counts fail everywhere.

## What the test allows

- Keep the same mapped road, rotations, adjacent-frame all-movement crossing counts, timing exclusions and gaps. Give each intact block an independent starting stock between zero and S. The stock can never go below zero or above S. Assume no other inflow or outflow over these 60 m.
- Ignore every internal five-minute cut. Across a whole block the necessary condition is |mE − X| ≤ S. It is sufficient for this relaxed check because both totals can be spread at uniform rates, moving the stock steadily between feasible endpoints. A single interval offers no timing freedom. Keep every missing block or period distinct from zero traffic.
- This allowance is much broader than a small clock error. It ignores travel time, capacity per second, signal state and vehicle identity. If the test passes, it only establishes that the two totals could fit. If it fails, look beyond timing within a block to visibility, side access, movement selection, changes in tracking, geometry and storage assumptions.

The [calculation](../scripts/sr436_gate_retiming.py) uses exact fractions. An [independent linear program](../dashboard/tests/test_gate_retiming.py) allocates both crossing totals freely to all the original intervals within each block and enforces stock conservation at every cut. It agrees with all 224 minimum storage calculations within 0.000001 vehicle equivalent. The unscaled residuals also reproduce the earlier block balance results.

Run `python -B scripts/sr436_gate_retiming.py` with the previous local November reports. The aggregate results stay in `nov-gate-retiming.csv`. No recorded times, gate counts, trajectory matches or CTM scores were changed.
