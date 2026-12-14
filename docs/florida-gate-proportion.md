# Can one percentage explain the difference between the gates?

[Open Boston westbound on the map](http://127.0.0.1:8773/florida-gate-audit.html?date=nov&dir=westbound&site=6&metric=visibility#gateProportion) · [Compare equal durations](florida-gate-windows.md) · [Review the storage assumption](florida-gate-storage.md)

**No single percentage change to the upstream counts reconciles all three November periods at any of the 14 approaches under the assumed storage limits.** Each intersection and direction got its own test. This rules out using a fixed percentage alone to explain the gate differences under a closed-segment model. It does not identify an error rate or the number of missed vehicles.

We compared mapped all-movement crossings between adjacent raw frames at 70 m and 10 m upstream. A separate check addresses the [original road clipping at Boston](florida-directional-gate-audit.md). The frame-pair counts include short tracks and turns, so they differ from the dashboard's filtered entries and cannot simply replace them.

[How sensitive is that conclusion to available storage?](florida-gate-capacity.md) Allowing the space of one extra 60 m lane changes the combined result at Cranes Roost westbound alone.

## Boston westbound in one afternoon

The 60 m segment has space for 43.5 vehicle equivalents under the existing model assumptions. Imagine multiplying each upstream entry count by the same nonnegative number, leaving all downstream counts unchanged. A value of 1 leaves everything unchanged.

| November 13, America/New_York | Upstream entries | Downstream crossings | What the counts require |
|---|---:|---:|---|
| 16:30–16:40 | 331 | 439 | Factor at least (439 − 43.5) / 331 ≈ 1.1949 |
| 17:40–17:55 | 505 | 521 | Factor at most (521 + 43.5) / 505 ≈ 1.1178 |

Even starting the first window full and ending empty, the entries would need a minimum increase of about 19.49%. Even starting the second window empty and ending full, they would permit a maximum increase of about 11.78%. The two requirements conflict within the afternoon alone. The morning also has a conflict, with a lower bound of 1.1342 and an upper bound of 1.1032 after the extra exclusions.

The November 24 hour alone permits a range of 1.0200 to 1.3142 after those exclusions. Only three usable five-minute bins remain, including one adjacent pair. A wide feasible interval on limited support gives little guidance on how well either gate measures traffic.

## What changes across the corridor

Each cell below lists a lower requirement followed by an upper limit for the **same** factor across the two November 13 peaks and November 24. A larger first number means there is no solution. The table uses the additional exclusions at the start, end and near sensor breaks. Exact fractions determine the comparison. Rounded values are shown for readability.

| Intersection | Eastbound lower / upper | Westbound lower / upper |
|---|---:|---:|
| Cranes Roost | 1.0481 / 0.9270 | 1.0129 / 1.0062 |
| Hattaway Dr | 1.1503 / 0.9849 | 2.6149 / 1.8734 |
| Renaissance Dr | 2.3398 / 1.4430 | 1.2411 / 1.0361 |
| Essex Ave | 1.7919 / 1.1819 | 1.2830 / 1.1919 |
| Plaza Entrance | 1.1330 / 0.9973 | 1.4361 / 1.2233 |
| Palm Springs Dr | 1.1440 / 1.0523 | 1.2082 / 0.9649 |
| Boston Ave | 2.4237 / 1.8442 | 1.1949 / 1.1032 |

With the extra exclusions, five approaches conflict within the morning, 12 within the afternoon and four within November 24. Plaza Entrance westbound permits some factor in every period separately, but the three ranges share no common value. Cranes Roost westbound has a narrow conflict and merits particular caution about storage and count precision.

The same 14 approaches fail the combined check under the original timing exclusions alone. That screen retains 592 approach intervals and 1,724 overlapping windows. The additional exclusions retain 514 intervals and 1,506 windows. Overlapping windows do not represent independent trials. The map shows how many intervals and windows contribute to each result.

## Storage and the exact test

Let E and X be the upstream and downstream crossing totals in any contiguous window of usable bins. Let S be storage and m be the hypothetical factor. Without other flows, the stock change is mE − X. Stock must stay between 0 and S.

```
−S ≤ mE − X ≤ S
(X − S) / E ≤ m ≤ (X + S) / E      when E > 0
```

Intersect these bounds over every contiguous window in each uninterrupted block, and then over blocks and periods. Never join counts across a gap. The starting stock is free in each block. The same m must work in every block. Zero entries with more than S downstream crossings rule out all factors. Otherwise a zero-entry window contributes no restriction. An empty period gives insufficient evidence for the combined test.

The test is exact for continuous vehicle-equivalent storage at the five-minute boundaries. For any proposed factor, accumulate the stock changes from zero. The difference between the largest and smallest cumulative values equals the largest absolute change over a contiguous window. When this is at most S, choosing the negative of the minimum cumulative value as initial stock keeps every boundary feasible. Traffic within a bin could violate a limit even when all boundaries pass.

This deliberately simple hypothesis omits driveways, turning or merging traffic between gates, time-varying visibility, clock effects, changes in tracking IDs and possible errors in geometry or available storage. The November 13 comparison also assumes the November 24 projection remained applicable. The results cannot distinguish these mechanisms. No factor was selected and no counts, delay estimates, clock settings or CTM inputs were changed.

## Checks and reproduction

Run the following with the existing local November gate and storage summaries. The optional comparison panel stays hidden without its verified aggregate file. Select a period to see the two windows setting its limits.

```sh
python -B scripts/sr436_gate_proportion.py
python -B scripts/sr436_gate_checks.py
python -B -m unittest dashboard.tests.test_gate_proportion
node --test dashboard/tests/test_gate_proportion.js
```

The [interval calculation](../scripts/sr436_gate_proportion.py) uses integer tenths for storage and exact fractions for factors. At m = 1 the results agree with the earlier minimum-discrepancy test. A [separate linear program](../dashboard/tests/test_gate_proportion.py) with explicit stocks at each boundary agreed on all 112 comparisons, including the endpoints where feasible. The checks also cover missing periods, zero entries, single feasible values and exhaustive short examples. These are software and consistency checks. Independent field counts would be needed to assess actual detection accuracy.
