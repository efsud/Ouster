# How can the CTM reproduce delay better and counts worse?

**Keep the timed CTM.** Both November trials improved average delay error over the final 60 m, especially eastbound. Both made the eastbound five-minute counts worse. The measured westbound count error also rose slightly in each trial. Neither trial met the rule for adoption.

Open [Palm Springs eastbound at 13:46](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=count&site=5&bin=7#errorLedger) or [Plaza Entrance eastbound at 13:51](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=delay&site=4&bin=8#errorLedger) on the dashboard computer. In **Westbound CTM**, select the shared-lane or graph study and open **Explain count and delay errors** beneath the map. Select any site, direction and interval. The map follows those choices. The two downloads contain the calculation for every interval and the sensitivity checks.

## A worked example at Palm Springs

Between 13:46:39 and 13:51:39 America/New_York, November 24, the shared-lane trial moved the average delay closer to the recorded value. It also admitted more traffic into a period that the timed CTM had already overpredicted.

| Eastbound measure | Recorded | Timed CTM | Shared lanes |
|---|---:|---:|---:|
| Entries | 125 | 136.928 | 146.059 |
| Completed traversals | 111 | 106.879 | 114.524 |
| Excess time on completed traversals, vehicle-seconds | 1,117.41 | 2,201.26 | 2,026.56 |
| Delay, seconds per completed traversal | 10.067 | 20.596 | 17.696 |
| Absolute entry error | — | 11.928 | 21.059 |
| Absolute delay error | — | 10.529 | 7.629 |

The trial's completed vehicles accumulated less excess time and more of them finished. The two effects reduced delay error by 1.580 and 1.320 seconds per vehicle respectively. Entry error rose by 9.131 vehicles. A better average alone would have missed the count problem.

In the following interval at **Plaza**, even the direction of the average can be surprising. Excess time fell from 3,647.64 to 3,579.47 vehicle-seconds. Completed traffic fell from 137.353 to 121.001 vehicles. The average therefore rose from 26.557 to 29.582 s/vehicle, further from the recorded 7.809. The excess-time term reduced the error by 0.530, while the completion term increased it by 3.555. The net increase was 3.026 s/vehicle before display rounding.

## Why the accounting works

Within an approach and interval, the model tags traffic entering the final 60 m after the start of the study hour. A tag tracks fractional traffic in the simulation. No individual identity match is needed.

```text
Tagged stock at end = tagged stock at start + entries − tagged completions
Stop-line service   = tagged completions + departures of traffic already inside at the start of the hour
Delay               = completed excess vehicle-seconds / tagged completions
```

At Palm Springs, the timed CTM had 0.138 tagged vehicles at the start. It admitted 136.928 and completed 106.879. That leaves 30.187 for the next interval. The trial left 31.673. A delay observation belongs to the completion interval even if the vehicle entered earlier.

Across all 14 arterial approaches, the timed CTM tagged 21,759.773 entries and completed 21,650.221 during the hour. The remaining 109.552 were still inside. Stop-line service also included 130.277 vehicle-equivalents already inside after warm-up. The shared and graph trials ended with 109.557 and 109.629 tagged vehicles respectively. These are local traversals and include all modeled intervals, including ones excluded from accuracy scores. The same traveler can enter several approaches.

The aggregate mass balance was checked for every movement on all 27 modeled approaches. The graph solver stored tags at both ends of each interval for its control and trial. Those direct readings also check the reconstructed control used in the shared-lane study. The shared-lane trial did not save per-movement tag stocks. Its carry was computed from its flows and checked for nonnegative stock and consistency with the solver's whole-network conservation checks. The [separate side-street results](florida-shared-turn-results.md) include exterior waiting that cannot appear in this 60 m delay.

The same conservation equation cannot be applied directly to the recorded entry and completion columns. The recording uses distinct visibility checks, some tracks end prematurely, and a count gate can have a different sample from the delay strip. The observed excess total is the recorded mean times its number of complete traversals. A difference in totals can reflect different traffic coverage as well as different delays.

## Separating the two terms

Let $S$ denote total excess seconds accumulated by completed traffic and $N$ the completed vehicle mass. Subscripts 0 and 1 denote the timed CTM and a frozen trial. For valid positive masses,

$$
D_1-D_0 =
(S_1-S_0)\frac{1/N_0+1/N_1}{2}
+ \frac{S_0+S_1}{2}\left(\frac{1}{N_1}-\frac{1}{N_0}\right).
$$

This identity averages the two orders of changing the numerator and denominator. It is an accounting split. Both quantities evolve together in the simulation.

To convert the two signed terms to changes in **absolute error**, define $e_i=D_i-D_{obs}$. Multiply each term by

$$
k=\frac{e_1+e_0}{|e_1|+|e_0|}.
$$

Set $k=0$ if both errors are zero. This works when a trial changes from overprediction to underprediction because $k(e_1-e_0)=|e_1|-|e_0|$. The dashboard computes the two terms on each eligible interval, then averages them using exactly the original pairs. A mean of ratios can differ from a ratio of hourly sums.

| Change in error relative to the timed CTM | Shared lanes | Graph pilot |
|---|---:|---:|
| Excess-time term, s/vehicle | −0.68747 | −0.28875 |
| Completion term, s/vehicle | +0.05257 | −0.00632 |
| **Pooled delay MAE change, s/vehicle** | **−0.63489** | **−0.29507** |
| Eastbound entry MAE change, vehicles per five minutes | +1.31301 | +0.21625 |
| Westbound entry MAE change, vehicles per five minutes | +0.000000046 | +0.00003233 |
| Absolute excess-time error change, vehicle-seconds per pair | −103.73 | −40.63 |
| Absolute completion error change, vehicle-equivalents per pair | +0.022 | +0.112 |

The last two rows are separate diagnostics. They have different units from the two terms above. For the shared-lane trial, delay error fell on 45 of the 109 pairs. Of these, completion error increased on 15 and excess-time error increased on four. For the graph pilot, those figures are 49, 20 and seven. The two subsets can overlap.

## Which sites influenced the decision?

For each measure, divide the site's sum of changes in absolute error by the full number of paired observations in that column. These site contributions add to the change in corridor MAE. The 168 approach-intervals included 87 with both scores, one with count only, 22 with delay only and 58 with neither. This leaves 36 eastbound counts, 52 westbound counts and 109 delay pairs pooled across directions.

| Site | Shared delay | Graph delay | Shared EB count | Graph EB count |
|---|---:|---:|---:|---:|
| Cranes Roost | −0.2638 | −0.2037 | Input | Input |
| Hattaway | −0.1045 | −0.0188 | −0.0714 | −0.0022 |
| Renaissance | <0.0001 higher | <0.0001 lower | — | — |
| Essex | +0.0015 | −0.0043 | — | — |
| Plaza Entrance | +0.0562 | −0.0050 | +0.9793 | +0.1214 |
| Palm Springs | −0.3243 | −0.0632 | +0.4051 | +0.0971 |
| Boston | 0.0000 | 0.0000 | — | — |

Units are s/vehicle for delay and vehicles per five minutes for entries. A dash indicates no eligible pair. Lack of visibility still prevents a westbound Hattaway score. Boston westbound also supplies demand. Its count is excluded. A site's contribution depends on both its observations and its errors, so the table cannot rank underlying field performance.

At [Renaissance westbound in the graph trial](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=westbound&metric=delay&site=2&bin=3#errorLedger), the third interval had 127 recorded entries. The prediction moved from 124.440047 to 124.438829, adding about 0.001218 to that interval's absolute error. Almost all the small net westbound increase came from Renaissance. Other westbound changes largely cancel across intervals. The westbound differences exceed the fixed numerical tolerance of 0.00000001 vehicles. They are too small to establish a meaningful traffic difference. The larger eastbound increases independently prevent adoption.

### Sensitivity to coverage

We left out one site at a time and then one consecutive 15-minute window at a time. We recalculated only the sums and denominators. No simulation was restarted. No trial was fitted or selected again.

- Delay MAE improved for both trials in all seven site omissions and all ten time omissions.
- Eastbound count MAE worsened in all seven site omissions for both trials. It also worsened in all ten time omissions for shared lanes and nine of ten for the graph pilot.
- The graph exception omitted 13:36:39–13:51:39. Eastbound count MAE then decreased by 0.0108, while westbound count MAE increased by 0.000286.
- Neither trial protected both directional counts in any of these omissions.

The windows overlap. This is a check of how the published comparison depends on available observations, with no independent test date. The [shared-lane results](florida-shared-turn-results.md) and [graph results](florida-graph-ctm-results.md) remain unchanged. The [movement timing audit](florida-movement-timing-results.md) separately documents missing evidence about right turns.

## Verification and CSV fields

The interval CSV retains raw observation columns, the separate count and delay gate sample sizes, exclusion reasons, tag balances, warm-up departures, signed errors, changes in absolute error and the two delay terms. Masked pairs have blank errors and contributions. The omission CSV contains 17 groups. It reports the omitted pair count and contribution to the full score, then the remaining sample size and recomputed errors. Both use local time in America/New_York.

The calculator operates on the existing November map packets. The independent checks use the sealed solver results and original gate references. Run the tests from the project root.

```sh
node --test dashboard/tests/test_error_ledger.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_error_ledger
```

These software checks verify arithmetic and consistency. Field geometry, phase permissions, coverage of missing movements and performance on a new recording remain unverified.
