# Why the SR-436 timing trial was rejected

**Keep the reference.** The change selected by Q-learning saved about 0.026 seconds per completed arterial approach traversal in the full simulation. Eastbound through service at Boston fell by 2.97 vehicle-equivalents. The plan failed the directional service check. The same choice emerged from the random search. Neither method demonstrated a dependable improvement.

The experiment concerns hypothetical schedules on the retained physical CTM. Its reference repeats one cycle per intersection. The measured variable-phase replay and its prediction errors are unchanged. [How clocks were chosen](florida-sandbox-clocks.md) · [Study and reward design](florida-sandbox-protocol.md) · [Verified study commands](florida-sandbox-run.md)

## Explore the local dashboard

Open [Signal coordination on the map](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=W&site=6&metric=delay&period=full#network) on the computer running the Florida dashboard. The top selectors choose the comparison, arrival timing at Boston and time block. The first number always comes from the repeating reference. Select the approach, the measure and one of the seven sites.

1. Check **Through exits** in the eastbound row. This is service on the through movement at the last intersection. The total served across all sites counts several crossings on one journey. It can rise even when fewer vehicles pass the final signal.
2. Open [Hattaway from the south](http://127.0.0.1:8773/florida-sandbox.html?demand=timed&case=learned&site=1&arm=S&metric=queue&period=full#network). Compare the queue change with other intersections. Select the map or the site table for local timing and through, left and right service. Each bar selects a five-minute interval. The colored road segments show cell density change. Each cell is clickable.
3. Inspect [Boston from the north](http://127.0.0.1:8773/florida-sandbox.html?demand=timed&case=learned&site=6&arm=N&metric=delay&period=full#coverage). Compare the green and unknown times on P4 and P8. These totals cover the full hour even when a single five-minute interval is selected.

The CSV contains all 336 approach and interval combinations for the current schedule and demand comparison. Missing delay and excluded approaches have empty values and explicit reasons. The locally generated view requires the original private archive and the sealed timing study. The read-only exporter is `node scripts/sr436_sandbox_export.cjs`. It verifies an existing local copy and refuses to overwrite a different file.

## A small corridor average hides different outcomes

Use the full November 24 hour for the following table. Each delay is in seconds per completed traversal of the final 60 m. The queue proxy is mean congested through-path length in meters, capped at 60. Exits are simulated through movements at the final signal for each direction. A single journey can contribute several approach traversals.

| Repeating scenario | Corridor delay | EB delay | WB delay | EB exits | WB exits | Side delay | Side queue |
|---|---:|---:|---:|---:|---:|---:|---:|
| Reference | 20.074 | 21.202 | 18.777 | 1,497.82 | 1,488.69 | 132.016 | 46.54 |
| Preset offsets | 19.859 | 20.981 | 18.570 | 1,495.43 | 1,489.80 | 131.967 | 46.55 |
| Preset splits | 20.078 | 21.061 | 18.949 | 1,499.41 | 1,498.76 | 122.655 | 44.44 |
| Both preset changes | 19.955 | 20.901 | 18.868 | 1,497.03 | 1,499.87 | 122.612 | 44.44 |
| Learned offsets alone | 20.030 | 21.338 | 18.530 | 1,493.08 | 1,498.76 | 132.013 | 46.54 |
| Learned offsets and splits | 20.048 | 21.222 | 18.700 | 1,494.85 | 1,499.83 | 122.652 | 44.44 |

The learned split component is identical to the preset split. It increased both exit totals slightly. The pooled arterial delay also rose. The preset offset case had the lowest full-hour delay of the listed cases. It lost eastbound exits and increased both side queue length and exterior waiting time. The experiment did not select a new plan after inspecting later outcomes.

### How a positive training reward can fail

The agent and the random search each tried 384 distinct schedules, starting with the unchanged one. The best training reward was 0.012927 in both. The agent reached it on episode 260 and the random search on episode 227. A separate enumeration of all 1,458 combinations in the training window confirmed the same unique maximum. Of those combinations, 356 met the hard constraints and 10 also passed the delay and positive-reward checks. Neither the maximum-reward plan nor its selection rule passed the separate delay check. The enumeration could not replace the sealed selection.

| Block | Arterial delay, reference → selected | Side delay, reference → selected | Reason for rejection |
|---|---:|---:|---|
| First 20 min, learning | 19.787 → 19.875 | 121.154 → 114.708 | Higher arterial delay |
| Next 10 min, validation | 20.819 → 20.970 | 136.073 → 125.484 | Higher arterial delay and lower WB service and exits |
| Final 30 min, diagnostic | 20.029 → 19.881 | 136.786 → 126.214 | Lower EB service and exits |
| Full hour | 20.074 → 20.048 | 132.016 → 122.652 | Lower EB exits |

Several other terms, especially side-street outcomes, can outweigh a small increase in arterial delay. A future study could make delay improvement a condition for selection during training. It would need a fresh evaluation. The flatter Boston boundary check kept the same counts in each five-minute bin. Full-hour arterial delay fell from 19.996 to 19.960 and eastbound exits again fell by 2.97. No separate date was opened.

## Three side-street checks

- **Hattaway, traffic from the south.** Simulated delay went from 230.91 to 94.23 seconds. Mean congestion length went from 58.52 to 30.46 m. Exterior stock at the end fell from 11.33 to zero. This approach explains much of the pooled benefit.
- **Essex, traffic from the north.** Delay increased from 94.51 to 99.38 seconds and mean congestion length rose from 18.75 to 19.48 m. A pooled average conceals this loss.
- **Boston, both side approaches.** The original November hour contained 356 s of reported green on phase 4 and 399 s on phase 8. The 192-second source cycle chosen for the offline scenario has no reported green on either. Repeating it leaves 342 s unknown per through phase over the hour and zero through green. Both side arms lack enough tagged completions to calculate delay. They still contribute about 391 vehicles waiting outside at the end. Blank delay cannot be treated as zero. This loss of service is an artifact of repeating that cycle. The actual recording has evidence of service.

The side-street delay calculation uses completed mass. The model still had 1,133.45 vehicles awaiting side-street admission under the reference and 1,122.12 under the learned plan. Large modeled backlogs and unsupported side movements make the apparent savings unreliable for timing decisions. Future clock screening should require evidence of service on active side movements and evaluate more than one observed cycle. The south approach at Renaissance is absent for lack of classified movements.

## Checks and limits

The maximum simulated mass residual across the final cases including exterior stock was below 3.1 × 10⁻⁹ vehicles. The independent checks rebuilt the source clocks, both seeded searches, the complete training grid, the guard decisions, every block's movement and KPI aggregates and the paired boundary volumes. Run `python -B -m unittest dashboard.tests.test_sandbox_study` with the private packets. These checks establish arithmetic consistency under the stated assumptions. They cannot verify controller constraints, pedestrian timings, movement assignments, observed vehicle identities, or field performance.
