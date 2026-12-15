# Improving westbound counts on SR-436

[December 10 comparison map](http://127.0.0.1:8773/florida-westbound.html) · [November 24 calibration](http://127.0.0.1:8773/florida-westbound.html?date=nov) · [Arrival timing alone](http://127.0.0.1:8773/florida-westbound.html?mode=timing) · [Traffic volumes at all seven sites](http://127.0.0.1:8773/florida-westbound.html?metric=entries)

**Most of the gain came from measuring more of the westbound traffic entering at Boston Avenue.** Preserving some of the recorded arrival times gave a smaller additional gain. Both changes together reduced westbound count error without increasing eastbound count error or corridor delay error on either recorded hour. The page is a separate, retrospective physical CTM replay. The older dashboards, calibration, selection and test outputs remain available.

## What the numbers mean

Every row below compares the same eligible five-minute observations across three simulations. Entry errors are vehicles per five minutes. Delay errors are seconds per vehicle. Smaller is better. The clock is America/New_York.

| Recording | Mean absolute error | Before | Corrected Boston gate | Gate + arrival timing | Pairs |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 24, 2026 · 13:16:39 | WB entries | 70.96 | 25.42 | 24.38 | 52 |
| | EB entries | 20.134 | 20.049 | 20.045 | 36 |
| | Corridor delay | 12.27 | 11.66 | 11.35 | 109 |
| Dec 10, 2026 · 14:39:20 | WB entries | 91.21 | 23.71 | 22.94 | 57 |
| | EB entries | 28.433 | 28.433 | 28.433 | 43 |
| | Corridor delay | 13.98 | 13.03 | 12.88 | 124 |

Before uses the [phase recovery method](florida-phase-recovery.md) with the older Boston demand. All three runs use the [revised gate observations](florida-directional-gate-audit.md) for **scoring**. Earlier phase-only scores used a different reference and excluded more rows. This explains the change in the November baseline. The original CTM option on the map also includes the effect of recovering signal reports. The comparison with unchanged recovered clocks is the default.

The November clock recovered 1,722 phase-seconds across the eight channels at Renaissance. A second at two phase IDs contributes twice. December 10 added no reports. Existing indications, uncovered gaps, plausible but unverified Renaissance and Plaza movement assignments and the original scoring coverage all remain in place. The December 8 snapshot had already been spatially clipped. Raw frames for an equivalent Boston measurement were unavailable in that archive.

## Where the result changes

| Westbound, west to east | Nov 24 count MAE | Dec 10 count MAE | Nov 24 delay MAE | Dec 10 delay MAE |
| --- | ---: | ---: | ---: | ---: |
| Cranes Roost | 94.17 → 38.28 | 111.06 → 27.34 | 18.70 → 10.36 | 20.31 → 10.19 |
| Hattaway Dr | Insufficient visibility | Insufficient visibility | Insufficient visibility | Insufficient visibility |
| Renaissance Dr | 77.70 → 17.43 | 104.05 → 21.18 | 3.01 → 1.76 | 3.39 → 2.25 |
| Essex Ave | 57.77 → 19.57 | 76.78 → 19.36 | 7.28 → 5.91 | 10.00 → 9.02 |
| Plaza Entrance | 47.10 → 31.55 | 67.73 → 33.13 | 1.73 → 3.12 | 2.37 → 3.61 |
| Palm Springs Dr | 70.05 → 15.13 | 94.17 → 15.75 | 15.64 → 17.40 | 15.62 → 14.84 |
| Boston Ave | Demand input | Demand input | 17.08 → 16.57 | 14.32 → 14.06 |

The overall improvement hides local tradeoffs. Westbound delay error increased at Plaza on both dates and at Palm Springs on November 24. Isolating arrival timing alone on December 10, westbound counts got worse at Cranes Roost (26.49 → 27.34) and Renaissance (20.81 → 21.18). Excluding Boston westbound delay from the combined comparison still gives 11.78 → 10.82 on November 24 and 13.95 → 12.75 on December 10. Hattaway fell below 50% two-gate visibility in every westbound interval on both dates. Its simulated volumes remain visible under **CTM entries**.

## What changed in the simulation

1. Replay the 217-cell network on a one-second step, with finite receiving space, movement-specific signals, the original side-street inputs, November turning proportions and 2,300 vehicles/hour/lane arterial capacity. Keep the same 600-second warm-up procedure. The first measured Boston rate drives warm-up, so the gate change also changes the initial traffic stock. Timing-only comparisons keep the same initial stock.
2. Use read-only raw archives and the same receipt clock with delivery corrections, transforms and sampled track filters as the gate audit. Count observed westbound crossings of the plane 70 m upstream on the mapped road strip at Boston. Its center is roughly 20.4 m off the sensor axis, which placed part of the road outside the original 18 m half-width. Use the road center plus or minus 12 m. Deduplicate by sensor session and local ID. No inferred connections or internal measured arrivals feed the CTM. The hourly input increases from 409 to 1,437 in November and 437 to 1,655 in December. The one-second totals reproduce all 24 five-minute counts.
3. Let C be the measured five-minute total and c the recorded crossings in a shorter block of w seconds within that interval. The trial supplies **q = (1 − a) C/300 + a c/w** vehicles per second during the block. At the selected w = 1 second and a = 0.25, 75% of the rate stays uniform and 25% follows observed arrivals. The sum across 300 seconds is exactly C before floating-point rounding. At 120 entries per interval, a second with two detected arrivals supplies 0.8 vehicles and a second with none supplies 0.3. The smoothed rate is modeled demand. It creates no additional measured crossings. Vehicles wait outside when the first cell cannot receive them.
4. On November 24 the initial full-strength timing trials increased eastbound error against the corrected gate alone. Expand the November search to w in {1, 5, 15, 30, 60, 100, 150} and a in {0.25, 0.5, 0.75, 1}. Seven of 28 settings met the checks against both the phase-only model and the flat corrected-demand model. Choose the smallest eligible westbound count MAE, breaking ties by delay MAE then shorter blocks. Freeze the choice and dependency hashes before scoring the second hour. The December 10 gate diagnostics were previously reviewed. This separate hour cannot serve as a blind test.
5. Require a strict reduction in westbound entry MAE, unchanged or lower eastbound entry and corridor delay MAE, and zero lost pairs on each recording. Treat differences up to 10⁻⁸ as numerical noise. No newly supported rows enter a paired improvement. For the full change, the three checks also pass after leaving out any one site or any one five-minute period on either date. The incremental November eastbound benefit of timing alone is only 0.0037 vehicles per interval. One of seven site omissions fails the timing-only checks. Small numerical gains should be interpreted cautiously.

## Reading and checking the map

- Select a date, comparison, direction and interval. The top scores always summarize the hour. The map and the seven-site table follow the selected interval. Marker colors describe changes in absolute error. The blue cells show simulated density before or after. **CTM entries** shows modeled traffic totals and supplied boundary demand even where scoring is unavailable.
- Select an intersection to compare measured points and model bars. A click on a chart bar selects its five minutes. A second click restores the whole hour. The export includes both dates, both directions, two measures and four comparisons with excluded rows and reasons.
- Use the original signal and frame coverage threshold of 240 seconds, the two-gate visibility threshold of 50%, and at least 15 measured completed trips for delay. Westbound Boston and eastbound Cranes Roost are external inputs and receive no count prediction credit. Delay equals time over 60 m minus free travel time at 17.8816 m/s. Comparisons average absolute model-minus-observation differences equally across eligible approach intervals. Corridor delay error describes the local travel delays across both directions.
- The solver reproduces the archived engine with uniform five-minute rates. An independent check using a temporary copy of the dashboard solver with just its Boston source rate changed also reproduced the final time-varying replay. All 217 cell densities per interval, counts, completed mass, travel delay and network stocks agreed within 10⁻⁶. A separate CSV check covered all 2,688 exported rows. These are software checks. Field verification still requires independent counts, gate geometry and clock evidence. Signal timing optimization remains outside this comparison.

## Reproduce locally

The ignored gate, phase and validation archives, local map files and SDK environment must be available. The selection file preserves the November decision. No recorded frames, local phase payloads or per-vehicle IDs belong in Git.

```sh
.venv-deepctm/bin/python -B scripts/sr436_boston_arrivals.py nov
node scripts/sr436_westbound.cjs train
.venv-deepctm/bin/python -B scripts/sr436_boston_arrivals.py dec
node scripts/sr436_westbound.cjs compare
node --test dashboard/tests/test_westbound.js dashboard/tests/test_phase_replay.js dashboard/tests/test_boston_phase.js dashboard/tests/test_gate_audit.js dashboard/tests/test_phase_publication.js dashboard/tests/test_accuracy_study.js
```
