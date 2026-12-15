# SR-436 offline signal learning protocol

**Question.** Can a fixed pattern of signal offsets and transfers reduce simulated arterial delay without shifting the burden to side streets? The [signal clock screen](florida-sandbox-clocks.md) defines 1,458 hypothetical combinations from November 24. The simulator uses 217 cells and a one-second step. It has no control connection. Every decision selects a whole joint state pattern from an immutable list.

The reference holds one repeating cycle at each site. The model uses the calibrated physical CTM with the receipt-timed Boston westbound arrivals and the same November demand, geometry, turn fractions and warm-up for all comparisons. A separate check evenly distributes each Boston five-minute count within its own interval. No learned traffic model or controller plan is deployed.

## What constitutes an episode?

Start with an empty schedule. At each step select one allowed action at the next intersection from west to east. The state is the prefix of decisions. There are seven steps. No action can change an earlier choice, add a green to an unknown state or change the cycle length. The first six rewards are zero. The last action evaluates a completed schedule in the simulator. This is offline reinforcement learning for a fixed schedule. The policy has no detector input or feedback from an operating intersection.

The CTM starts empty 600 seconds before the reporting window using the unedited clocks. Stock and exterior queues carry through the study. The first reporting bin begins on November 24, 2026 at 13:16:39.120 America/New_York.

| Block | Bins | Use |
|---|---|---|
| First 20 min | 1–4 | Train and compare schedule search methods |
| Next 10 min | 5–6 | Check the frozen choices |
| Last 30 min | 7–12 | Diagnose the same decisions without retuning |
| Whole hour | 1–12 | Summarize each scenario and check a flatter boundary profile |

The solver reproduces each earlier prefix before advancing the same state. Calibration, turn proportions, boundary input and schedule availability already rely on the archived hour. These conditional checks cannot establish generalization to a fresh recording. Rotating a cycle can move missing indications between blocks. Full-hour checks preserve unknown duration per phase. Report block-level exposure separately.

## How the reward works

Use the same scope and block for every paired comparison. The main group pools the 14 eastbound and westbound approaches. The side group covers 13 modeled approaches. The south approach at Renaissance lacks a supported split. For a cost with reference value $b$ and simulated value $x$, its contribution before weighting is

$$
g(b,x)=\frac{2(b-x)}{|b|+|x|+2}.
$$

Reverse the sign for service, where more is better. Adding one unit per value in the denominator keeps small changes near zero from dominating. Weighting and thresholds are study choices. The raw reward is the sum of these signed contributions multiplied by their weights.

| Scope | Measure | Weight |
|---|---|---:|
| Both SR-436 directions | Delay per completed approach traversal | 0.30 |
| Both SR-436 directions | Total time in cells and source queues | 0.12 |
| Both SR-436 directions | Mean congested length on through approaches | 0.06 |
| Both SR-436 directions | Stop-line flow offers held back by insufficient receiving space | 0.04 |
| Entire network | Vehicles still in cells and source queues at block end | 0.06 |
| Eastbound and westbound separately | Stop-line service | 0.04 each |
| Side streets | Delay per completed approach traversal | 0.10 |
| Side streets | Mean congested length on through approaches | 0.08 |
| Side streets | Total time in cells and source queues | 0.08 |
| Side streets | Vehicles waiting outside at block end | 0.04 |
| Side streets | Stop-line service | 0.04 |

Each gate counts local traversals. One traveler can appear at multiple sites. The delay numerator sums tagged travel time over the final 60 m less the free-flow time for the served mass. Divide by that tagged mass, in seconds per vehicle. A tag starts on entry after warm-up. A later block can include a vehicle that entered in an earlier block. Service includes all mass crossing the stop line, including vehicles already inside at the beginning. Time in cells and waiting outside is measured in vehicle-seconds, including uncompleted trips. A repeated blocked offer can contribute on several seconds. It is a measure of supply constraints, not a count of unique waiting vehicles. The queue proxy averages contiguous congested through-path length measured from the stop upstream up to 60 m, in meters per approach-second.

**Hard checks.** Deduct five points once if any of the following deteriorates by more than 0.000001 in the native units. Raw scores have magnitude below two. Every feasible plan therefore outranks every infeasible one.

- In each arterial direction, total service and through service at the final corridor exit must hold or rise. Exterior backlog cannot grow relative to the reference.
- For the pooled side approaches, service and tagged completions must hold or rise. Delay, mean queue, final exterior backlog and total exterior waiting time cannot increase. Report individual approaches since a pooled constraint can conceal a local loss.
- Total network stock including exterior reservoirs cannot increase relative to the reference at the end of the block.

To qualify in a block, a change must also earn a raw score above 10⁻¹⁰ and lower main delay by more than 10⁻⁶ s per vehicle. Require every block and the full hour to qualify for a consistent improvement. The flat boundary check is reported separately. Equal demand, source accounting, movement transfers, cell occupancy, storage, green-only service, the signal clock and network conservation are independent integrity checks. Conservation failures halt the study.

**Scenario service differs from count accuracy.** A new schedule has no corresponding measured outcomes. Comparing its throughputs to recorded counts under a different clock would confound timing response with prediction error. No count or delay target enters this reward. The original directional count MAE and pooled delay MAE on the recorded replay stay unchanged.

## Search and safeguards

Use tabular Q-learning on the finite schedule tree. A state and action determine a single next prefix. After each completed episode update the visited actions in reverse order with learning rate and discount factor both one. For immediate reward $r$, the update is

$$
Q(s,a) \leftarrow r + \max_{a'} Q(s',a').
$$

Terminal continuation is zero. Initialize unvisited actions at −7. The maximum after an update equals the best completed reward seen below that prefix. Start with all sites holding. On subsequent episodes choose uniformly among unexhausted actions with probability declining linearly from 0.65 to 0.10 over the 384 episode indices. Otherwise choose the highest Q among unexhausted choices, breaking ties uniformly. Exclude fully visited subtrees only from further exploration. Retain their values for backups and the final greedy policy. Break equal final rewards by earliest episode.

Use xorshift32 with seed 4361215. Compare with 384 unique plans in random order starting with the same reference, seed 4361216. Cache identical plans across methods. After both choices are sealed, evaluate the remaining combinations on training only to measure the gap to the best available reward in this finite library. Neither the random nor the exhaustive comparator may replace the learned choice. Comparing one seed per method cannot establish a general search advantage.

Keep the learned plan and the best visited non-hold plan separately. If the agent holds, the alternative is an illustration only. Show its offset and split components separately. Also check a prespecified simple plan with all available offsets five seconds later, Hattaway transferring five seconds to the side street and Essex transferring five seconds to SR-436. Compare that plan with its two components and the fixed reference. Evaluate the random choice under the same conditions. Use the reference, learned choice, non-hold example and fixed combined plan for the flat boundary sensitivity.

The isolated runner reads the original files, locks code and input hashes and writes private results once. Run `node scripts/sr436_sandbox_study.cjs` with successive stage arguments `freeze`, `train`, `grid`, `validate` and `diagnostic` only in a fresh study. Use the saved outputs for later review. No December outcomes or live signals enter this procedure.
