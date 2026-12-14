# Does recovering phase reports improve SR-436 consistently?

[Inspect November 24](http://127.0.0.1:8773/florida-phase-study.html?date=nov&dir=westbound&metric=count&site=0#blockCheck) · [Inspect December 8](http://127.0.0.1:8773/florida-phase-study.html?date=dec8&dir=westbound&metric=count&site=0#blockCheck) · [Read the original comparison](florida-phase-recovery.md)

**Westbound counts are the weak point in November.** In the saved November comparison, the trial lowers corridor delay error and reduces westbound count error by 0.48 vehicles per five minutes. That count advantage can disappear with a modest change to how the hour is weighted. The previously reviewed December comparison was more stable, although its opening half-hour showed no improvement. Keep the existing model in place. Neither hour is an independent field test of a timing strategy.

## A check that keeps every observation

Give the first ten minutes of November a weight of 0.88, the next two ten-minute periods a weight of 1.12 each, and the final three a weight of 1.00 each. Use those weights for both directions, all seven intersections, both runs and each metric. No interval is dropped. The table shows the change in mean absolute error (MAE), trial minus retained. Negative means lower error.

| Weights | Corridor delay, s/vehicle | Eastbound count, vehicles/5 min | Westbound count, vehicles/5 min |
| --- | ---: | ---: | ---: |
| All equal | −4.92 | −17.62 | −0.48 |
| Example above | −4.75 | −17.83 | +0.04 |

Why can this happen? The November opening ten minutes lower the sum of westbound absolute count errors by 105.81 across six paired observations. The next ten increase it by 81.96 across seven pairs, followed by another 2.84 increase across seven pairs. The remaining half-hour contributes almost no net change. The change in the full-hour average is small compared with these opposing contributions. See the [timing and completion check](florida-phase-windows.md) for the role of trips that finish the segment.

## Repeat or omit entire periods

Divide each recorded hour into six ten-minute blocks aligned with the first five-minute interval. Draw six blocks with replacement. Any block can occur more than once or be absent. All saved outcomes in that block move together, keeping neighboring sites and both directions paired. Repeat the calculation using four fifteen-minute blocks. The method changes the weight of saved errors only. No signal sequence is spliced and no CTM state is reset.

A selection passes when corridor delay MAE decreases, neither directional count MAE rises and no previously scored row loses support in the trial. Each metric must have at least one valid pair. All selections satisfy the support requirement. The seven additional December delay intervals have no paired error and are excluded throughout. The comparison uses the existing 10⁻⁸ numerical tolerance. A tie on delay fails the test. A tie on counts is allowed.

| Recording and block length | Ordered selections | Lower delay error | Higher eastbound count error | Higher westbound count error | All criteria met |
| --- | ---: | ---: | ---: | ---: | ---: |
| Nov 24 · 10 min | 46,656 | 46,656 | 666 | 20,742 | 25,850 (55.4%) |
| Nov 24 · 15 min | 256 | 256 | 16 | 80 | 175 (68.4%) |
| Dec 8 · 10 min | 46,656 | 45,927 | 0 | 0 | 45,927 (98.4%) |
| Dec 8 · 15 min | 256 | 240 | 0 | 0 | 240 (93.8%) |

Failures overlap. In November, both count errors rose together in 602 ten-minute selections. Even the largest increase in eastbound MAE under that grouping was below 0.005 vehicles per five minutes. Some delay decreases were also smaller than the displayed precision. Westbound changes were more substantial. The fifth and ninety-fifth percentiles of the November ten-minute selections were −5.74 and +3.85 vehicles per five minutes for westbound count MAE changes.

In December, all 729 ten-minute selections with no improvement drew only the first three blocks. The 16 ties at fifteen minutes likewise used only the first half. Because these are different weightings of a single hour, they say little about how another day would behave. The fractions are descriptive sensitivity measures. They do not quantify statistical confidence or the probability of successful field deployment.

## Calculation and independent verification

For a metric in block i, let Dᵢ be the sum of the differences in absolute error over its nᵢ paired observations. For weights wᵢ, the change in error is

`ΔMAE = Σ(wᵢ Dᵢ) / Σ(wᵢ nᵢ)`.

This pools the paired observations even when the number of scored approaches differs between blocks. A selection with multiplicities mᵢ represents `k! / ∏ mᵢ!` ordered selections. The [dashboard code](../dashboard/static/florida-phase-blocks.js) uses 462 multiplicity patterns for the six blocks and 35 for the four.

A second calculation keeps all weights positive, between 1 − r and 1 + r with r below 1. Take the decision threshold t as −10⁻⁸ for delay and +10⁻⁸ for counts. Define gᵢ = Dᵢ − t nᵢ. The worst possible weighted numerator relative to that threshold is `Σgᵢ + r Σ|gᵢ|`. It occurs at the upper weight for positive gᵢ and the lower weight for negative gᵢ. The zero of that expression gives the boundary. A count fails only after crossing the boundary. For November westbound this occurs at about 11.02% for ten-minute groups and 64.70% for fifteen-minute groups. In December both directional count checks hold for every strictly positive weighting of either grouping.

The [read-only audit](../scripts/sr436_phase_blocks.cjs) verifies the locked dependencies, all 336 map rows and the unweighted scores. [Independent Python checks](../dashboard/tests/test_phase_blocks.py) recompute errors from observations and predictions, enumerate every ordered selection on both dates, and verify the weight boundary by examining all corners of each weight range. The [Node tests](../dashboard/tests/test_phase_blocks.js) cover lost support, ties, unequal sample sizes and opposing directional errors. Only the original November development and reviewed December 8 paired reports are read. There is no new simulation or parameter selection.

```sh
node scripts/sr436_phase_blocks.cjs
node --test dashboard/tests/test_phase_blocks.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_phase_blocks
```

On the **Phase recovery** page, expand **Does one site or one interval drive the result?** under the score coverage table. The block results cover the full selected recording and stay fixed when inspecting a particular map interval. The separate Boston demand experiment uses a different reference and is excluded.
