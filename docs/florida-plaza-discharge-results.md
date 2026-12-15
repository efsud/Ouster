# Plaza discharge replay checks

[Experiment protocol](florida-plaza-discharge.md) · [Westbound arrival and release timing](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay#plazaRelease) · [Earlier observations](florida-plaza-hattaway.md)

## The disabled rule reproduces the physical baseline

The separate one-second solver in `scripts/sr436_plaza_discharge.cjs` consumes the archived network, signal replay and Boston input profile. It receives no measured internal arrivals or delay targets. The physical comparison starts with the timed replay. The per-vehicle Plaza correction remains a separate comparator.

The November 24 control used zero ramp duration. Its 168 main-road approach records matched the original timed replay across entries, completed mass, total delay and mean delay. Maximum absolute difference across those fields was below 1.1 × 10⁻¹¹. All 2,604 five-minute cell densities agreed within 8 × 10⁻¹³ vehicles/km/lane. At Plaza, 720 five-second bins agreed with the previously saved entry flows, exits, completions, total delay, phase states and mean queue lengths.

The conservation check includes vehicles waiting outside the network. Initial stock of 427.923 vehicles plus 6,100 arrivals minus 5,375.050 exits left 1,152.872 vehicles at the end, including 889.668 in external queues. Totals here are rounded. The maximum absolute residual before rounding was below 3.1 × 10⁻⁹ vehicles. Source backlogs are distinct from the modeled through queue, which counts consecutive congested cells within the final 60 m working upstream from the stop cell. Neither measure verifies an actual field queue.

The solver tracks the mass crossing the 70 m interface and the accumulated vehicle-seconds carried by that mass. The 10 m interface records completions and elapsed time. Starting stock inside the segment may leave without a recorded-hour entry and is excluded from completion delay. Conservation checks follow both the tagged mass and its accumulated time. No vehicle identities are reconstructed.

## Two signal coverage measures

The first control check exposed a difference between coverage for **scoring** and coverage for **replay**. The original scoring exclusions use the frozen archive. The running model already uses [additional archived phase reports](florida-phase-recovery.md). Only six November approach intervals differ. All are at Renaissance, where the phase assignment remains assumed.

| Interval start in America/New_York | Eastbound phase 6, original → replay (s) | Westbound phase 2, original → replay (s) |
| --- | ---: | ---: |
| 13:16:39 | 0 → 70 | 0 → 78 |
| 13:21:39 | 0 → 274 | 0 → 300 |
| 13:26:39 | 280 → 296 | 280 → 296 |

For example, the second interval still fails the original 240-second signal requirement even though the replay uses 300 known seconds westbound. All comparisons retain the original mask. The verifier checks each saved indication at all eight phase IDs, counts known seconds separately in each clock and verifies the sequence of simulated states. Unknown reports break the history required for a discharge ramp. Simulation inputs and gate definitions remain unchanged.

## Reproduction

Use the project root and the archived private November inputs described in the [timing checks](florida-plaza-hattaway.md). Only aggregate model results and source hashes are stored locally.

```sh
node --test dashboard/tests/test_plaza_discharge.js
node scripts/sr436_discharge_baseline.cjs
```

The baseline command verifies only the disabled rule. It reuses a saved result when its input hashes still match. Synthetic tests cover known and unknown signal histories, phase-specific scaling before receiving limits, preservation of delayed stock, the half-hour boundary, late input changes and independent flow comparisons. These are implementation checks. They do not demonstrate an improvement in traffic predictions.
