# Would more room between the gates change the result?

[Inspect Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#gateProportion) · [Compare Cranes Roost westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=0&metric=visibility#gateProportion) · [Review the fixed percentage check](florida-gate-proportion.md)

**At 13 of 14 approaches a fixed percentage adjustment to entries still cannot explain the gate counts across three November periods, even allowing the space of one extra lane.** The exception is Cranes Roost westbound. There the assumed space for waiting traffic matters enough to change the conclusion. Without a percentage adjustment all 14 approaches still fail the combined check with the extra space.

This is a sensitivity test. The model uses 0.145 vehicle equivalents per metre per lane at jam density. A hypothetical additional 60 m lane would increase the storage between the 70 m and 10 m gates by 8.7. The lane inventory, vehicle counts, model demand and scores remain unchanged.

[Would dropping one interval or a whole recording change the result?](florida-gate-influence.md) The Boston westbound finding survives every such omission. The Essex westbound result depends on including November 24.

## What Boston westbound tells us

The existing segment holds **43.5** vehicle equivalents. Adding the hypothetical space gives **52.2**. The three periods together would require at least **71.31** even allowing a single percentage adjustment to every upstream count. Keeping both gate counts unchanged would require space for **190**. These requirements describe what the closed-segment equations would need. They do not measure actual queue lengths.

Two windows on November 13 explain the minimum. Times are in America/New_York.

| Time | Entries at 70 m | Crossings at 10 m | Required condition with storage S |
|---|---:|---:|---|
| 16:30–16:55 | 792 | 982 | Entry factor ≥ (982 − S) / 792 |
| 07:20–07:40 | 596 | 614 | Entry factor ≤ (614 + S) / 596 |

To make these conditions compatible, S must reach (982 × 596 − 614 × 792) / (792 + 596) = 24,746 / 347 ≈ 71.31. All other usable windows also admit a common factor at this threshold. The windows that bind at the minimum can differ from the [windows that set the factor limits at 43.5](florida-gate-proportion.md).

The November 24 recording alone would require about 21.67 with a constant factor or 47 without one. Only three five-minute intervals remain after the extra timing exclusions. This helps explain why a single recording can make a fixed adjustment look plausible.

## Comparison across the corridor

These are minimum storage requirements in vehicle equivalents across November 13 morning, November 13 afternoon and November 24. Each direction gets its own hypothetical factor. The table uses the extra timing exclusions. The *modeled* columns show current segment storage. *Fixed factor* allows any one nonnegative scaling of the entry counts. *Unchanged* keeps both counts as recorded.

| Intersection | EB modeled | EB fixed factor | EB unchanged | WB modeled | WB fixed factor | WB unchanged |
|---|---:|---:|---:|---:|---:|---:|
| Cranes Roost | 34.8 | 98.30 | 117 | 52.2 | 55.74 | 67 |
| Hattaway Dr | 34.8 | 105.24 | 166 | 34.8 | 183.67 | 737 |
| Renaissance Dr | 34.8 | 235.35 | 1,079 | 34.8 | 110.64 | 290 |
| Essex Ave | 52.2 | 194.38 | 412 | 34.8 | 48.47 | 173 |
| Plaza Entrance | 34.8 | 88.36 | 134 | 43.5 | 104.88 | 255 |
| Palm Springs Dr | 34.8 | 70.51 | 136 | 43.5 | 102.14 | 144 |
| Boston Ave | 43.5 | 136.14 | 662 | 43.5 | 71.31 | 190 |

At Cranes Roost westbound the required 55.74 falls between today's modeled 52.2 and the hypothetical 60.9. Using the basic timing exclusions instead gives 58.62, also inside that interval. At Essex westbound the threshold drops from 58.49 to 48.47 with extra exclusions. Even the smaller value is above 43.5, its hypothetical expanded capacity. The same 13 approaches still fail on both screens.

The data are all-movement crossings between adjacent frames on the mapped road. They include short fragments and movements excluded by the dashboard's trajectory filters. The [timing screens](florida-gate-peak-storage.md) retain 592 and 514 five-minute approach intervals respectively. Neither screen guarantees complete visibility. Neither is an independent replication.

## How the bounds are verified

For each uninterrupted block, allow a free initial stock between zero and S. For every contiguous window i with totals Eᵢ and Xᵢ, conservation with no other flows requires |mEᵢ − Xᵢ| ≤ S. All windows must share a common nonnegative m. The same constraint over every contiguous window ensures that the cumulative stock changes can fit within S at all five-minute boundaries. Stock can reset after excluded bins and between periods.

- With m = 1 the minimum is the largest absolute discrepancy |Eᵢ − Xᵢ|.
- When Eᵢ = 0, S must be at least Xᵢ regardless of m.
- For any two positive-entry windows, the lower factor limit of each must be no larger than the upper limit of the other. Rearranging gives S ≥ |XᵢEⱼ − XⱼEᵢ| / (Eᵢ + Eⱼ).
- The largest requirement, including zero, is sufficient because the resulting factor intervals intersect. Missing periods leave the combined test unsupported. An empty interval and an observed zero count have different meanings.

The [calculation](../scripts/sr436_gate_capacity.py) compares integer cross products and stores exact fractions locally. The [independent check](../dashboard/tests/test_gate_capacity.py) minimizes storage with one stock variable per boundary, using both a free and a fixed entry factor. All 224 optimizations agreed within 0.000001 vehicle equivalent. The map uses exact comparisons before rounding for display.

To reproduce with the archived November aggregates, run `python -B scripts/sr436_gate_capacity.py` after the fixed percentage check and then `python -B scripts/sr436_gate_checks.py`. Select a period under **Could one percentage explain the difference between the gates?** Toggle the extra exclusions above the table to compare support.

An infeasible result can reflect side access, turning, changing visibility, timestamps, tracking errors or geometry. A feasible result only shows that five-minute boundary stocks could fit. No factor was selected for prediction. Independent traffic counts and lane measurements would help distinguish the causes.
