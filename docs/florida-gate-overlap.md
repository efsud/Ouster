# Which westbound crossings are already in the entry count?

[Open Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#overlap) · [Inspect the five minutes starting at 13:51:39](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility&bin=8#overlap) · [Read the gate investigation](florida-directional-gate-audit.md)

**Keep the Boston demand unchanged.** Among 219 continuous raw crossings associated with incomplete sampled trips on November 24, 93–142 local IDs already appeared in the sampled 70 m entry list. Adding all 219 would count some IDs twice. Even the 77–126 absent IDs cannot establish additional physical vehicles, complete trips or delay. The raw and sampled procedures apply different filters.

The analysis uses local session and object IDs within one site. A sampled entry may appear anywhere in the hour. It may belong to a different fragment or crossing. No intersignal trajectory match is assumed. Grouping uses the selected downstream crossing at 10 m, in America/New_York.

## A five-minute example with an exact result

In the interval beginning at **13:51:39**, Boston recorded 111 downstream crossings. Seventy had an intact sampled trip from 70 m. Of the other 41, nineteen had no same-key raw vehicle position beyond 70 m through the downstream bracket. The remaining 22 all showed a raw entry crossing and uninterrupted same-class observations through the end of the sampled downstream bracket.

Sixteen of those 41 incomplete downstream IDs appear on the sampled entry list. The saved totals also show that none of the nineteen lacking upstream positions appeared there. All sixteen therefore belong to the 22 continuous cases. **Six were absent from the sampled entry list.** The interval also had 16 continuous cases with a timing flag. Equal totals do not tell us whether those are the same sixteen.

## How the limits work

For each group let **U** be the number of incomplete cases with any raw position beyond 70 m, **C** the number with a qualifying entry and continuous raw observations, and **E** the number with a key on the sampled entry list. The saved aggregate check verifies that all E cases are in U. C is also a subset of U. The number X of continuous cases absent from the entry list satisfies

```text
max(0, C − E) ≤ X ≤ min(C, U − E)
```

For Boston as a whole, U = 821 − 509 = 312, C = 219 and E = 171. The crude interval is 48–141. Summing the lower and upper limits separately across twelve disjoint five-minute intervals yields **77–126**. A second partition by provisional movement alone gives 57–136. Intersect the hourly intervals and restrict each subgroup so its complement can still attain the hourly range. Do not add the movement and time partitions. The 201 provisionally through cases among the 219 continuous observations account for 71–126 absent IDs.

| Westbound approach | Incomplete sampled trips | Continuous raw observations | Continuous IDs absent from entries | Continuous with sample timing flag |
| --- | ---: | ---: | ---: | ---: |
| Cranes Roost | 358 | 136 | 47–53 | 78–85 |
| Renaissance | 572 | 144 | 81–98 | 50–70 |
| Essex | 743 | 120 | 78–97 | 18–29 |
| Plaza Entrance | 845 | 144 | 109–119 | 39–47 |
| Palm Springs | 641 | 113 | 58–66 | 29–46 |
| Boston | 821 | 219 | 77–126 | 130–169 |

Hattaway's separate distance check lacks the continuous-entry classification. The six sites together have 450–559 absent local IDs among 876 continuous cases. A car can contribute at multiple intersections. These are logical limits from available margins. They are not statistical confidence intervals or an estimate of missing demand.

## Can timing explain the missing trips?

There are two different timing checks.

- The **sample timing flag** examines the observation immediately before the selected fragment. The sensor time increment or processed sample time increment was nonpositive, or their ratio fell outside 0.5–2. The screen labels class changes, road exclusions and gaps over three seconds first. Timing can be flagged even with a continuous raw sensor clock. This flag alone cannot establish which filter caused the missing trip.
- A **flagged five-minute interval** contains a delivery pause over 1.5 s, a sensor time step outside (0, 0.35] s or a session break. Only the downstream interval is classified. An earlier part of the trip could fall in another interval.

At Boston, 130–169 continuous cases had a sample timing flag. Only 10–105 can be both flagged and absent from the sampled entry list. Four unflagged intervals still had 240 incomplete cases, including 157 without an earlier raw position beyond 70 m. Of the 157, **146 had no prior sample** under that local key. The four intervals also contain 34–38 continuous IDs absent from the entry list. Removing all flagged intervals would leave both problems unresolved.

For the timing bounds, let A be the number without an upstream point, Q those without a prior sample, H the measured overlap of A and Q, and T the total with a sample timing flag. A timing flag requires a prior sample. Between max(0, T − (A − H)) and min(T, U − (Q − H)) flagged cases can belong to U. Intersect those bounds with C and X inside U using the same inclusion and exclusion arithmetic. All results use the original direction-specific mapped strip. No turn, clock or identity correction is applied.

## Checks and reproduction

Only saved aggregate counts are needed. The map panel is limited to November 24 westbound at the six supported sites. It does not affect the other dates or directions. The separate 105-row private table contains six site totals, 72 bins, 15 movement groups and 12 clock groups. The existing comparison CSV and CTM runs are unchanged.

```sh
.venv-deepctm/bin/python -B scripts/sr436_gate_overlap.py
.venv-deepctm/bin/python -B scripts/sr436_gate_checks.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_gate_overlap dashboard.tests.test_gate_checks
node --test dashboard/tests/test_gate_checks.js
```

Small cases are checked by enumerating all possible overlaps. When SciPy and the local aggregates are present, a separate integer optimization checks the hourly ranges against all movement, time and reason margins together. It confirms the Boston endpoints and that the reported bounds contain the feasible extrema for all six sites. The simpler published ranges can be conservative. For example, the joint check tightens the Palm Springs timing range to 31–46. The cases remain anonymous and no raw IDs are recovered.
