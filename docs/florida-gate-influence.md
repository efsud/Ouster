# Could one bad five-minute interval explain the gate discrepancy?

[Inspect Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#gateProportion) · [Compare Essex westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=3&metric=visibility#gateProportion) · [Compare Cranes Roost westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=0&metric=visibility#gateProportion)

**At Boston westbound, no single interval or recording explains why a fixed percentage adjustment fails.** I left out each of the 38 five-minute intervals that passed the stricter timing screen, one at a time. In all 38 cases the retained counts still ruled out every constant entry factor. The result also held when leaving out a whole recording, when allowing the space of an extra lane and with the basic timing screen (43 intervals).

The test asks whether one multiplier on upstream counts can reconcile them with downstream crossings at every usable five-minute boundary. Each direction at each site gets its own test. The map shows the result under **All three periods**. Each omission is temporary. Every observation remains in the original dataset.

[Could a timestamp put a crossing in the wrong interval?](florida-gate-retiming.md) At Boston westbound, even ignoring all five-minute boundaries inside each uninterrupted block leaves a conflict across the three periods. The morning alone is more sensitive to timing.

## How to read the exceptions

- **Essex westbound** still fails after each individual interval is removed. Leaving out November 24 lets one factor reconcile the two November 13 peaks. That factor would have to change the entry counts. Unchanged counts still fail. This makes the November 24 evidence important, without establishing which recording is more accurate.
- **Cranes Roost westbound** is the only approach where omitting one interval can change the result at current storage. Ten different omissions each work under the stricter screen, all in the November 13 afternoon. Four of those allow unchanged counts. Dropping an interval also releases the constraint on how many vehicles can already be waiting just after it, so a passing check does not identify a bad interval.
- **Cranes Roost eastbound and Plaza Entrance eastbound** both allow a fixed adjustment if the afternoon is omitted. Keeping that afternoon and dropping any single five-minute interval still leaves a conflict.

## All seven intersections

The fractions show how often a conflict remained after removing one five-minute interval. The last two columns instead name the whole period whose removal would allow a common factor. “Any” means all three omissions work separately. The extra space adds 8.7 vehicle equivalents, the [hypothetical capacity of one more lane](florida-gate-capacity.md).

| Approach | Conflict, current | Conflict, extra space | Period omitted, current | Period omitted, extra space |
|---|---:|---:|---|---|
| Cranes Roost EB | 37/37 | 37/37 | Nov 13 PM | Nov 13 PM |
| Hattaway Dr EB | 35/35 | 35/35 | None | None |
| Renaissance Dr EB | 38/38 | 38/38 | None | None |
| Essex Ave EB | 31/31 | 31/31 | None | None |
| Plaza Entrance EB | 43/43 | 43/43 | Nov 13 PM | Nov 13 PM |
| Palm Springs Dr EB | 35/35 | 35/35 | None | Nov 13 PM |
| Boston Ave EB | 38/38 | 38/38 | None | None |
| Cranes Roost WB | 27/37 | 0/37 | Nov 13 PM | Any |
| Hattaway Dr WB | 35/35 | 35/35 | None | None |
| Renaissance Dr WB | 38/38 | 38/38 | None | None |
| Essex Ave WB | 31/31 | 31/31 | Nov 24 | Nov 24 |
| Plaza Entrance WB | 43/43 | 43/43 | None | Nov 24 |
| Palm Springs Dr WB | 35/35 | 35/35 | None | None |
| Boston Ave WB | 38/38 | 38/38 | None | None |

With the stricter timing screen, **504 of 514** omissions still leave a conflict at current storage, and **477 of 514** with extra space. With the basic screen the corresponding numbers are **583 of 592** and **549 of 592**. In both screens 13 approaches fail after every single-interval omission. For whole-period omissions, 10 approaches fail every time with current space and eight with extra space. With extra space Cranes Roost westbound already passes before any omissions.

These are overlapping sensitivity checks. The fractions do not measure matching accuracy, confidence or the likelihood of a sensor error. Both November 13 peaks share a date, and all three periods rely on the same site geometry.

## Method and verification

1. Use [the existing timing screens](florida-gate-peak-storage.md) for November 13 morning and afternoon and November 24. Keep all mapped-road movements observed crossing the 70 m and 10 m gates between adjacent frames. Do not add modeled trajectories.
2. Remove one eligible interval or one entire recording. Never join the blocks on either side of a gap. Allow each intact block to start with any stock from zero to the assumed storage S. If a required period has no remaining evidence, classify the case as unsupported. All cases here retained support.
3. Over every consecutive window in each remaining block, require |mE − X| ≤ S, where E and X are the upstream and downstream totals. The [same nonnegative factor](florida-gate-proportion.md) m must work across all retained windows of that approach. Also test m = 1. This assumes no other inflow or outflow in the 60 m segment. Turning, side access, geometry, changes in detection coverage and tracking errors can all affect that assumption or the measured counts.
4. The [calculation](../scripts/sr436_gate_influence.py) removes every window containing the omitted interval and intersects the remaining exact bounds. An [independent check](../dashboard/tests/test_gate_influence.py) splits the archived runs explicitly and solves a linear program for the stock at every boundary. It also checks unscaled counts using cumulative stock changes. The checks agreed for all 2,436 comparisons across two storage limits, including the full-data cases.

With the local November storage and capacity reports in place, run `python -B scripts/sr436_gate_influence.py` followed by `python -B scripts/sr436_gate_checks.py`. The detailed rows remain in the local `nov-gate-influence.csv`. No percentage correction, selective exclusion or change to CTM demand, delay, signal timing or test scores follows from this diagnostic.
