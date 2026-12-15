# What changed downstream when Boston's westbound signal reports were used?

[Open all three intersections on the December map](http://127.0.0.1:8773/florida-simulation.html?model=fit-check&gap=boston&bin=9#ctm-map) · [Five-minute curves, tables and download](http://127.0.0.1:8773/florida-simulation.html?model=fit-check&gap=boston#boston-study)

## What the signal archive supports

The December 8, 2026 recording spans 20:01–21:01 in America/New_York. Of 793 Boston polls in that hour, 399 lacked a complete intersection snapshot. The same collector session supplied the phase and trajectory archives. Boston's through phase went unknown at 20:30:07 and stayed unknown in the complete-snapshot replay until 21:01. Two shorter gaps totalled four seconds earlier in the hour. The archive establishes loss of completeness while individual channels continued updating. It does not establish the physical cause or the controller clock offset.

The comparison uses the existing Plaza rule on Boston's assigned westbound channels. Two consecutive incomplete polls must be from the same session, at most ten seconds apart. Each channel needs a fresh explicit update after the start of the incomplete epoch and no more than 180 seconds old. An unchanged state must share the same update timestamp. A change must follow the red–green–yellow–red order and have a receipt timestamp inside the poll bracket. Only originally unknown seconds can be filled. Channel resets, missing updates and unsupported intervals continue to receive zero modeled service. Vehicle crossings do not determine signal colors.

| Boston channel | Seconds in original clock | Additional supported seconds | Green seconds among additions | Still unknown out of 3,600 |
|---|---:|---:|---:|---:|
| Phase 2 · westbound through/right | 1,743 | 1,800 | 1,115 | 57 |
| Phase 5 · westbound left | 1,624 | 1,527 | 112 | 449 |

With initialization withheld in five five-minute blocks earlier in the same recording, all 1,273 comparable returned through-phase seconds and all 1,118 left-phase seconds agreed with the original clock. This checks the reconstruction against the same archived source. The partial reports and provisional movement mapping still lack independent controller verification.

## Two otherwise identical simulations

Before uses the [previous Plaza revision](florida-ctm-map-and-kpi-checks.md#plaza-westbound-phase-gap-experiment-december-8). After adds only the supported Boston channels. Demand, geometry, the November 24 calibration, warm-up, Plaza clock and all other signals are identical. Both replays conserve mass to within 0.000001 vehicles. The first six intervals at all three approaches give identical outputs. Densities in the baseline match the published Plaza-only layer exactly.

The map shows five-minute mean vehicle density by CTM cell. For the three westbound approaches, station labels can show entries or delay in recorded / before / after order. Select a marker for that approach's figures or pick a time in its table. The CSV contains all 36 rows, both modeled completion counts, original exclusion reasons and Boston phase coverage. Counts use crossings at the 70 m upstream gate. Delay uses travel time over the final 60 m to the 10 m gate less free-flow time, binned by completion time. Observed means use continuous recorded trips. Modeled means need at least one completed vehicle of mass.

## Hourly results and limits

| Approach | Recorded entries | Before | After | What the comparison measures |
|---|---:|---:|---:|---|
| Boston Ave | 276 | 187.0 | 276.0 | The observed count sets offered boundary demand. The recovered service let more demand enter the model. |
| Palm Springs Dr | 23 | 176.1 | 298.6 | The discrepancy grew. Only one count interval passed the original observation and signal checks. Each interval had at most three recorded complete trips. |
| Plaza Entrance | 608 | 213.6 | 328.4 | The count shortfall decreased. All twelve bins have usable track comparisons, and five retain the original exclusion for incomplete through signal. |

At Plaza, five-minute count mean absolute error fell from 32.87 to 23.30 vehicles and delay mean absolute error from 8.33 to 1.53 s/vehicle across the same twelve bins. In the six affected intervals from 20:31, Plaza's mean absolute delay error fell from 15.62 to 2.00 s/vehicle. Boston's revised mean delay error was 14.33 s/vehicle in those six intervals. The baseline completed too little flow to produce comparable delays there. Only two of the six Boston bins had at least 15 recorded trips and adequate two-gate visibility. At Palm Springs, four of the six intervals had a recorded delay. On those four the revised mean absolute error was 56.62 s/vehicle. Sparse observations and unmeasured midblock flows limit attribution of the discrepancies. These results are conditional on this recording.

## Reproduce

Use a new output filename to preserve previous aggregates. For a fresh local installation with the archived study, run:

```sh
python3 scripts/build_plaza_gap_study.py --boston \
  data/mgctm/validation-20261124-20261208T200100 \
  dashboard/static/florida-simulation-boston-gap.local.json
python3 -m unittest dashboard.tests.test_boston_gap_study
```

The builder matches the original clocks to the archived polls, verifies the input fingerprint and November fit, and checks each displayed trajectory reference against its original target. Only aggregate results reach the dashboard. Source records and per-vehicle tracks stay local.
