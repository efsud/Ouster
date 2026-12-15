# Plaza timing uncertainty in the physical CTM

This protocol precedes the simulation comparison. It tests the consequences of one [signal assumption](florida-plaza-phase-support.md) on November 24. The archived indication is unknown in each affected second. The amber and green assumptions below are retrospective. Both depend on observing subsequent messages. Neither is appropriate for live control.

## Question

Would allowing service until the last shared yellow receipt help the observed delay at Plaza westbound while preserving count accuracy in **each** direction and the corridor delay? Test every qualifying shared ending in the November recording. Report all outcomes even if a safeguard fails. The existing timed model remains the operational baseline because independent phase confirmation is missing.

## Fix the cases from signals first

1. Use the saved signal-only summary from `scripts/sr436_plaza_phase_support.py`. Verify its inputs and hash before running. Require a joint ending at Plaza with the exact same yellow receipt and then the exact same red receipt on IDs 2 and 6. Keep each channel’s original green start.
2. Inspect the 31 one-second steps preceding the first grid time at or after the joint red receipt. This span equals the longest observed Plaza phase 2 gap. Require one initialized session, no interval over ten seconds between relevant polls, unchanged cached greens through the last poll before yellow and receipt order consistent with neighboring poll times. Require both channels’ known colors to agree with green before yellow and yellow before red, all other cached statuses red, and no recorded green or yellow on those other IDs in that span. Unresolved competing phases stay unknown. A repeated cached red does not confirm a red.
3. The signal-only check identified **five** qualifying windows with missing through time, three in minutes 0–30 and two later. They are defined by the first red offsets 511, 741, 1661, 2121 and 3271 seconds. Only the window ending at 1661 has missing phase 2 values. Use the entire set. Do not select individual events by count or delay.
4. Copy the network in memory. Write only to previously missing cells in the Plaza replay for phases 2 and 6. Preserve every known status, all six other channels at Plaza, the other six intersections, the original scoring clocks, time origin, initial conditions, warm-up, Boston profile, all demand, turn fractions, capacities, cell geometry, reference speed and gates. Keep every synthetic second labeled as an assumption. Save no alternative indicated state into an archive.

## Three fixed comparisons

- **Timed baseline** uses the original November replay, including its existing signal recovery. Reuse the verified zero-ramp control. Both rejected discharge ramps remain disabled.
- **Yellow only** assumes yellow from the grid second at or immediately after the shared yellow receipt to the grid second before red. This changes five missing seconds on each through phase and allows no additional flow. It is a negative control. Counts, completions, delays, queues and densities must reproduce the baseline. Coverage under the assumption must stay distinct from reported coverage.
- **Assumed continuity** also permits green on each unknown second in those windows preceding its own yellow receipt. This adds 26 conditional green seconds on phase 2 and 58 on phase 6. No other states change. The two channels overlap. The 84 phase-seconds span 74 distinct grid seconds.

Neither alternative treats the final fresh observation as proof of a later state. Neither uses observed internal arrivals to move vehicles, imputes identities, nor adds the separate empirical delay correction to physical travel time.

## Chronology and safeguards

Freeze source, intervals, scenario definitions and input hashes before the first half. Record a fingerprint of the first six bins, paired masks, balances and scores before advancing either scenario to the second half. Carry the same network state, tagged travel times and reservoirs through that boundary. Do not refit or select a duration. This check uses existing November-calibrated inputs. It is a development comparison.

1. Independently verify every clock change, support flag and attribute of the copied network. Check phase 2 and phase 5 service against their own indications, all 217 cell densities, storage, queues and mass including external reservoirs. Use the prior balance requirements, including maximum absolute mass error under 10⁻⁶ vehicles. Verify zero control differences within the existing numerical tolerances.
2. Compare raw observations, predictions, signed and absolute errors, exclusions and counts of matched intervals for seven intersections in both directions. Count by entry time and delay by completion time. Report the original 52 WB count, 36 EB count, 109 corridor delay and eight Plaza WB delay pairs on the full hour. Any support difference invalidates a claimed improvement.
3. Report each half separately and the whole hour. To improve, Plaza WB delay MAE must fall, neither directional count MAE may rise and pooled corridor delay MAE may not rise. Keep the existing 10⁻⁸ comparison tolerance. Show both the physical comparison and the earlier empirical benchmark. Identify individual changes, including effects propagated to other sites. Do not waive the count condition if the status of a small number of intervals changes the conclusion.
4. No parameter choice, additional December run or production promotion follows from this sensitivity test. Actual indications remain uncertain. Independent controller evidence and a genuinely separate recording would be needed before considering a model change.
