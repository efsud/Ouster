# Florida adjacent-trajectory estimator research log

## December 12, 2026 · Which overlap matches can an independent observer check?

The previous experiment identified 187 long overlaps, but the same sensor tracks helped select them. To measure identity accuracy we need an independent observer who can establish which car crossed both views. We prepared **87 blinded cases** from four recordings, including 23 in the November 13 morning peak and 26 in the afternoon peak. They include **37 long overlaps and 50 pairs accepted only by the current rule**. No independent identity labels or synchronized field reference were available in the project for these cases. Precision is therefore unestimated for both rules.

| Recording (America/New_York) | Direction | Longer rule, eligible / sampled | Current rule only, eligible / sampled |
| --- | --- | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 10 / 5 | 142 / 8 |
| Nov 13, 07:00–09:00 | Westbound | 40 / 5 | 140 / 5 |
| Nov 13, 16:00–18:00 | Eastbound | 19 / 5 | 225 / 9 |
| Nov 13, 16:00–18:00 | Westbound | 60 / 5 | 184 / 7 |
| Nov 24, 13:16–14:16 | Eastbound | 6 / 5 | 60 / 6 |
| Nov 24, 13:16–14:16 | Westbound | 22 / 5 | 45 / 5 |
| Dec 10, 14:39–15:39 | Eastbound | 2 / 2 | 86 / 5 |
| Dec 10, 14:39–15:39 | Westbound | 28 / 5 | 81 / 5 |

**How cases were chosen.** The frame is the 1,150 concurrent overlap pairs reproduced both in the uncut production replay and in the complete five-minute comparison windows. This excludes the three pairs accepted only after cutting a window. Every one of the 187 longer overlaps is eligible. Keep separate groups for recording, directed block and whether the pair meets the existing two-second, 20 m requirement. Use a fixed hash of the source snapshot and reconstruction digests, sites and fragment indices to draw up to five pairs per group without replacement. We took every pair in small groups. Seven of the twelve directed blocks had eligible cases. All twelve are represented in the aggregate coverage plan. This draw covers accepted overlap proposals and cannot measure missed vehicles or the accuracy of bridges across blind roadway.

**What the reviewer sees.** The private local index lists a time window in Eastern time and UTC, the upstream sensor-local fragment, and downstream fragments recorded around that time. The window covers the focal fragment on both the plotted and original receipt clocks, with two seconds on either side. Downstream options include all measured road-vehicle fragments in the snapshot intersecting that window on either clock, including other classes, turns and directions. There are 13–196 options per case. Many represent other traffic and some may represent the same vehicle. The reviewer sees neutral option codes and source references. The predicted option, rule membership and sampling weights are kept with the analyst.

**What counts as an independent label.** Use synchronized external footage or instrumented vehicle passages that can resolve both sensor views. Record the source timecode and the clock and spatial registration used. Mark only fragments established to be the same or different vehicle. The scorer leaves the predicted fragment unresolved when the review labels only another fragment. A blank form never counts as a failure or success. Approximate map alignment, agreement of two plotted traces and time-shift controls cannot supply the missing identity label.

**How precision will be reported.** Within each group, a reviewed case represents the eligible group size divided by its sample size. Pool the weighted counts of confirmed and contradicted predictions, keeping unresolved weight visible. Report precision among resolved cases and the resolved fraction. Also show the two design-weighted estimates obtained if every unresolved sampled prediction were wrong or every one were correct. These endpoints describe sensitivity to missing labels. Sampling uncertainty and correlated traffic remain. Report the current rule over all eligible cases and the longer rule over its subset, by recording and direction. Keep the live evidence tiers until independent labels support a change.

Run the following commands from the repository root. The prepared packet is in the ignored local directory shown below. Open its reviewer/index.html to locate cases. Independent annotations go in reviewer/labels.json. An existing packet is protected from replacement. Only the aggregate sampling plan and code belong in Git. [Aggregate coverage and sample sizes for all blocks](validation/florida-overlap-review-plan.json)

~~~sh
packet=data/reconstruction/overlap-independent-review-v1
# To reproduce the draw, prepare a new directory.
out=$(mktemp -d)
node --max-old-space-size=4096 scripts/florida_overlap_review.cjs prepare "$out/packet"
cmp "$out/packet/aggregate-plan.json" docs/validation/florida-overlap-review-plan.json
node scripts/florida_overlap_review.cjs score "$packet" "$out/aggregate-scores.json"
node --test dashboard/tests/test_florida_overlap_review.js
~~~

## December 12, 2026 · Can two cars from different times look like one car in overlapping sensor views?

Yes. The current overlap matcher accepted **53 pairs** when the downstream observations were deliberately taken from five minutes earlier. These pairs could not have been simultaneous observations of the same passage. With the original timestamps, the matcher accepted **1,153 pairs** on the same 29,656 upstream fragment opportunities. The comparison measures how readily ordinary traffic produces a coincidental alignment. It cannot determine how many of the 1,153 concurrent pairs actually depict the same vehicle.

We tested one additional requirement after the usual position, speed and competing-car checks. Require the common samples to span at least **two seconds and 20 metres** of projected travel, doubling the existing minimums. No shifted-time pair survived. Only **187 of 1,153** concurrent pairs survived (16.2%), all between Cranes Roost and Hattaway. This makes a small set suitable for independent review. The time-shift experiment alone cannot verify those 187 identities or establish that the discarded pairs are wrong.

| Recording (Florida local time) | Direction | Eligible upstream fragments | Current rule, concurrent / shifted | Longer rule, concurrent / shifted |
| --- | --- | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 7,296 | 153 / 4 | 10 / 0 |
| Nov 13, 07:00–09:00 | Westbound | 3,425 | 180 / 3 | 40 / 0 |
| Nov 13, 16:00–18:00 | Eastbound | 6,852 | 245 / 13 | 19 / 0 |
| Nov 13, 16:00–18:00 | Westbound | 3,126 | 244 / 13 | 60 / 0 |
| Nov 24, 13:16–14:16 | Eastbound | 2,600 | 66 / 4 | 6 / 0 |
| Nov 24, 13:16–14:16 | Westbound | 1,489 | 67 / 1 | 22 / 0 |
| Dec 10, 14:39–15:39 | Eastbound | 3,237 | 88 / 6 | 2 / 0 |
| Dec 10, 14:39–15:39 | Westbound | 1,631 | 110 / 9 | 28 / 0 |

**Where the evidence is strongest.** Cranes Roost → Hattaway supplied 544 concurrent eastbound pairs and 27 shifted pairs under the current rule. The longer rule retained 37 concurrent pairs. Hattaway → Cranes Roost supplied 599 concurrent westbound pairs and 22 shifted pairs, with 150 concurrent pairs retained. On Renaissance → Hattaway westbound, the current rule found one concurrent pair and four shifted pairs. The longer rule retained none there. The Palm Springs–Boston blocks had no accepted overlap pairs in these windows. Cars can still traverse those blocks during a gap between the sensors’ views.

**How the control works.** Replay the checksummed snapshot and matching layers for each of the four recordings in chronological order. At each of the twelve directed blocks, take the actual candidate endpoints immediately before the overlap matcher runs. Keep the matched layer reservations, ordinary forward assignments, mapped-access and movement exclusions already in place. Replaying the uncut pools reproduced every original overlap pair by both source fragment indices. The December 10 ten-minute observation-only sample used in the preceding study has no matching-layer archive for those minutes, so it contributes no paired comparison here.

Split each recording into consecutive ten-minute intervals. Keep upstream fragments wholly inside the second five minutes. Compare them first to downstream tracks from those same five minutes, then to tracks from the first five minutes, translated forward exactly 300 seconds for the matcher. Keep both the recorded and plotted clocks inside each original source window. Exclude fragments spanning a recorded site gap over 1.5 seconds. Retain each car’s measured positions, speeds, class, inter-frame times and its competitors within the selected pool. Both replays use the same upstream fragments. There were 33,078 concurrent downstream opportunities and 31,665 earlier ones, so downstream traffic supply differed. The shift is a single negative control conditional on the original reservations. Counts are fragment pairs, traffic is correlated by signal phase, and the shifted-to-concurrent count ratio is not a field false-match rate.

**Check on the window boundaries.** Cutting a recording can remove a competing candidate. Of the 1,153 concurrent acceptances, 1,150 were also selected in the uncut replay. All 1,150 original pairs whose two fragments met the window criteria were recovered. Of the 187 longer concurrent pairs, 187 also belonged to the uncut replay. Individual source keys remained local. [Five-minute comparison counts for all directed blocks](validation/florida-overlap-controls.json)

**Map decision.** Keep the current evidence labels and gray ambiguous links. A longer simultaneous view is a useful way to select examples for review. To estimate field precision, independently label synchronized examples from both the retained and rejected groups, include plausible competing cars, and verify the two sensors’ relative timing and geometry. A further shifted-time replay cannot supply those labels.

~~~sh
out=$(mktemp -d)
node --test dashboard/tests/test_florida_overlap_controls.js
node --max-old-space-size=4096 scripts/audit_florida_overlap_controls.cjs "$out/overlap-control.json"
cmp "$out/overlap-control.json" docs/validation/florida-overlap-controls.json
~~~

## December 12, 2026 · Can the gap curve time a known vehicle at Hattaway in both directions?

A ten-minute recording immediately after the previous December reference supplied **57 eastbound and 22 westbound trips at Hattaway Dr** with observations on both sides of the two approach gates. We hid the approach from each recorded track and compared the ordinary cubic curve used by the dashboard with a constant-speed line between the same visible endpoints. This tests the shape of a gap for a known local vehicle. The choice of vehicle at the neighboring intersection is a separate question.

On December 10, the cubic put the 60 m travel time inside the measured interval for **57 of 57 eastbound trips** and **20 of 22 westbound trips**. Constant speed did so for 56 and 16 respectively. Eastbound, only one trip distinguished the methods. Westbound, the cubic was closer for six trips, with 16 ties. The measured travel-time intervals averaged 1.12 seconds wide eastbound and 1.14 seconds westbound. A prediction anywhere within that interval earns zero error. These results cannot justify finer timing precision.

| Recording (America/New_York) | Direction | Scored trips | Mean travel-time error, cubic | Mean travel-time error, constant speed | Cubic / constant speed inside measured interval |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 813 | 0.027 s | 0.044 s | 788 / 781 |
| Nov 13, 07:00–09:00 | Westbound | 163 | 0.311 s | 0.466 s | 134 / 109 |
| Nov 13, 16:00–18:00 | Eastbound | 997 | 0.024 s | 0.019 s | 977 / 971 |
| Nov 13, 16:00–18:00 | Westbound | 343 | 0.869 s | 1.176 s | 260 / 229 |
| Dec 10, 15:40–15:50 | Eastbound | 57 | 0.000 s | 0.028 s | 57 / 56 |
| Dec 10, 15:40–15:50 | Westbound | 22 | 0.509 s | 0.841 s | 20 / 16 |

The westbound cubic had lower mean error in both November peaks and in the later December window. Eastbound, constant speed had the lower mean error in the November afternoon peak. Most eastbound trips in every window were ties at this measurement resolution. The comparison uses a common set of trips where the cubic is physically feasible. It gives no estimate of performance on trips lost to occlusion, turns or infeasible motion.

**Which approaches contributed.** We screened the downstream approach of every adjacent pair in each direction. The qualifying tracks were all at Hattaway, on the approaches from Cranes Roost eastbound and Renaissance westbound. The entire hidden segment had to clear the mapped access intervals. For example, at Boston eastbound in December, 181 otherwise eligible straight fragments lacked a unique gate pair, 42 lacked the surrounding measurements and the remaining 17 overlapped a mapped access interval. At Renaissance westbound none of the 253 eligible straight fragments supplied both crossings under these plotting rules. This experiment uses the visible strip, whereas the earlier 74 Renaissance references came from retained positions outside it.

**How the measurements stayed out of the prediction.** Work in the direction of travel. Entry is 70 m upstream of the sensor and the virtual stop line is 10 m upstream. Select a recorded, nonstationary road-vehicle fragment classified as straight by the existing geometry, with both incoming and outgoing movement in the expected direction. Retain the last point below −85 m and the first point at or beyond +5 m. Hide every position between those outer anchors, including both frames bracketing each gate. Require unique forward passages of all four lines, no reverse crossings, and no sampled interval longer than 1.5 seconds inside the mask. Exclude a fragment that spans a site receipt gap longer than 1.5 seconds. Check the full masked station interval against the directed access inventory and its 18 m allowance. Withhold repeated gate-pair fragments sharing a sensor-local session and object ID. The route classification selects reference tracks and never supplies a slope or a gate time.

Use only visible positions on the two flanks to estimate the endpoint speeds. The ordinary production cubic enforces forward speed up to 35 m/s and acceleration magnitude up to 6 m/s². Both methods use exactly the same endpoints, gap duration of at most 180 seconds and feasible set. The constant-speed control takes total projected distance divided by elapsed time. For each method, find gate crossings by interpolation on its path. For the reference, retain the time interval between the two recorded samples bracketing each crossing, widened by 0.005 s on each side for plot rounding. The possible travel time runs from earliest stop minus latest entry to latest stop minus earliest entry. The reported error is the distance from the prediction to this interval, a lower bound on its absolute timing error. Subtracting the same free-flow time from each gives the same discrepancy for signed approach delay.

**Recording and map decision.** The historical comparison uses the two checksummed November 13 snapshots. The new interval consists of the first two complete five-minute bins after the December 10 reference ended at 15:39:20 EST. One read transaction retained 41,842 original frames across all seven sites. A separate rebuild reproduced the stored observation snapshot byte for byte. The longest raw receipt gaps were 15.73 seconds at Cranes Roost and 15.46 seconds at Hattaway. The aggregate gives coverage and exclusions for every directed block. No thresholds were fitted to the December window. The results support keeping the current cubic for feasible local gaps and preserving gray for ambiguous links. Independently reviewed cross-sensor vehicle pairs and surveyed gates on additional approaches are still needed to extend this finding to real handoffs and corridor-wide delay.

[Aggregate errors, frame counts, gaps and exclusions](validation/florida-masked-approaches.json). Raw frames and local object trajectories stay in the ignored recording directory.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B scripts/retain_florida_approach_window.py
node --test dashboard/tests/test_florida_masked_approaches.js
node scripts/audit_florida_masked_approaches.cjs "$out/masked-approaches.json"
cmp "$out/masked-approaches.json" docs/validation/florida-masked-approaches.json
~~~

## December 11, 2026 · Can a complete KPI trajectory reproduce the measured 60 m approach time?

The full KPI replay provided an entry and stop-line prediction for all **74 directly measured approaches** at Renaissance Dr westbound. The earlier test of the half of each gap nearest Renaissance could score only 13. For the additional 61 trips, the full path crossed the entry gate earlier, on the same proposed connection from Essex. **All 148 gate times** credited to the 74 trips came from estimated portions of that connection in both replays. The source frames used for comparison were withheld from the fit.

**The five-minute bins agreed even where the delay was wrong.** For every trip, both estimated gate crossings fell in the same five-minute bins as their respective measured crossings. The entry estimate was early for 71 of 74 trips in each replay. Moving the estimated curve to one more second of measured positions improved mean stop-line timing error from 1.79 to 1.64 seconds. Entry timing error barely changed, from 6.35 to 6.34 seconds. Moving the stop time closer while leaving an early entry in place lengthened the estimated time between the gates.

The measured mean travel time over the 60 m lies between 4.37 and 4.56 seconds. The existing KPI paths averaged 8.96 seconds and the adjusted paths averaged 9.10 seconds. Mean absolute error relative to the observed travel-time intervals increased from **4.50 to 4.64 seconds**. Of the 74 trips, 62 worsened, 11 improved and one was unchanged within numerical tolerance. Subtracting the same free-flow time from each measured and estimated traversal gives the same error for signed approach delay.

| Recording (Florida local time) | Directly measured trips | Previously scorable near Renaissance | Scorable on the complete KPI chain | Mean absolute delay error, existing → adjusted |
| --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | 19 | 0 | 19 | 4.92 → 5.12 s |
| Nov 13, 16:00–18:00 | 41 | 13 | 41 | 4.68 → 4.76 s |
| Nov 24, 13:16–14:16 | 7 | 0 | 7 | 2.06 → 2.31 s |
| Dec 10, 14:39–15:39 | 7 | 0 | 7 | 4.81 → 4.96 s |

Among the 61 newly scorable approaches, the mean absolute error went from 4.16 to 4.33 seconds. All seven December 10 traversals worsened. This cohort is limited to local tracks that remained continuous outside the original plotting strip long enough to cross both gates. Screening covered all six adjacent blocks in both directions and both November 13 peaks. The other eleven directed blocks contributed zero comparable traversals. These results give no estimate of eastbound accuracy or of average corridor-wide delay.

**How we verified attribution.** The reference requires consecutive full-rate frames of one sensor, SDK session and object crossing both the 70 m entry and the 10 m virtual stop line in order. Both bracketing frame times at each gate must be beyond the one-second fitting period. We verified the earlier reference counts and timing errors before looking up each trip in the production KPI graph. The lookup uses the downstream sensor, direction, session and object ID, and requires the exact measured source fragment to be in the selected chain. Duplicate reference identities, disconnected traversals or a reused ID on a different selected chain would be reported separately. All 74 lookups passed. Optional tracing records which segment supplied each crossing after the KPI evaluator chooses a continuous traversal. The two replays keep their original access screens, conflict resolution, gate positions and clocks. The comparison precedes dashboard coverage filters.

For each gate, zero error means the predicted time falls between the last frame before the line and the first at or beyond it. For a traversal, the lower bound is the earliest possible stop time minus the latest possible entry time. The upper bound uses the opposite endpoints. Error is the distance in seconds to that interval. Early and late predictions are counted separately in the aggregate. Five-minute bins are relative to the original recording start.

**Map decision.** The adjustment worsened approach-delay error in each recording. Keep the current live paths and evidence labels, including gray for ambiguous connections. A continuous local passage can test gate timing at Renaissance. It cannot identify the car that left Essex. The next useful evidence for delay is a disjoint recording with independent entry and stop passages at additional surveyed approaches, especially eastbound. Grading identity also requires synchronized vehicle correspondence across a real boundary with intervening turns covered. Keep these 74 trips as a documented check and reserve new observations for evaluating another estimator.

[Aggregate coverage, crossing sources, five-minute agreement and timing errors by recording and directed block](validation/florida-chain-delay.json).

~~~sh
out=$(mktemp -d)
node --test dashboard/tests/test_florida_chain_delay.js dashboard/tests/test_florida_hour_kpis.js dashboard/tests/test_florida_edge_ownership.js
.venv-deepctm/bin/python -B scripts/audit_florida_chain_delay.py "$out/chain.json"
cmp "$out/chain.json" docs/validation/florida-chain-delay.json
~~~

## December 11, 2026 · Do held-out frames support the estimated stop-line time and approach delay?

The one-second adjustment improved the estimated time at the **westbound virtual stop line at Renaissance Dr**. For the December 10 hour, 52 of 423 observed passages had an estimated time between the two recorded frames bracketing the crossing, up from 38. The same method did little for the 60 m approach travel time. Most observed traversals could not be scored on the corresponding half of the gap. We found no qualifying eastbound gate passages in the four recordings.

The previous ownership check found 23 upstream crossings among the measurements used to draw the extensions. This test excludes that entire fitting period. Both curves used the same proposed vehicle pairs. The test searched all six adjacent blocks in both directions. Of 30,968 eligible ends, 4,515 qualified for the one-second adjustment and 4,461 of those had two or more continuous frames beyond the fitting period. At the adjusted ends, 2,406 held-out stop-line passages qualified. All were westbound arrivals, with 2,405 at Renaissance on the link from Essex and one at Palm Springs on the link from Boston. Results describe these specific approaches on the provisional geometry.

| Westbound recording (Florida time) | Observed stop-line passages at adjusted ends | Predicted in test window, original → adjusted | Within recorded time bracket, original → adjusted | Mean bracket error on the same passages, original → adjusted |
| --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | 626 | 617 → 621 | 36 → 66 | 0.326 → 0.283 s (615 paired) |
| Nov 13, 16:00–18:00 | 998 | 964 → 982 | 79 → 127 | 0.531 → 0.477 s (960 paired) |
| Nov 24, 13:16–14:16 | 359 | 354 → 359 | 41 → 51 | 0.327 → 0.288 s (354 paired) |
| Dec 10, 14:39–15:39 | 423 | 413 → 421 | 38 → 52 | 0.430 → 0.383 s (413 paired) |

Across the four recordings, both curves predicted a stop-line passage within the scoring window in 2,342 cases. The adjusted time was closer to the recorded bracket in 1,866, farther in 315 and equally close in 161. In December, 64 of 413 paired cases worsened. All 423 December stop-line references at adjusted ends came from Renaissance westbound. For ends where the adjustment was rejected, the same screening found 44 more stop-line brackets and one entry bracket. Both curves used the original prediction there.

**Why this falls short for delay.** At the 70 m entry gate, the held-out frames bracketed 199 passages on adjusted ends, all at Renaissance westbound. Each method predicted 60 within the test window. The raw positions spanned both entry and stop gates on 74 approaches. Only 13 had predictions for the completed traversal from both methods, all in the November 13 afternoon peak. Their mean error relative to the measured travel-time interval went from **6.09 to 6.10 seconds**. Six improved and seven worsened. The December recording had seven measured traversals and neither method predicted both crossings within the scored part of the curve.

All 139 original entry predictions outside the test window fell earlier on the same link. This points to a timing discrepancy even when the estimated path crosses the correct gate. The dashboard can also credit entries on other portions of a connected track. This local timing test does not count five-minute KPI entries.

**Map decision and next test.** Keep the current map classifications, including gray for ambiguous connections. No corridor-wide delay or vehicle identity claim follows from these measurements. The next distinct test is to compare the 74 directly timed traversals with the full production KPI chain for the same downstream sensor, session and object, checking how many missing predictions are recovered on neighboring observed or estimated segments and reporting their provenance. Independent cross-sensor correspondence and observations at intervening turns are still needed to measure identity accuracy. Eastbound timing needs a recording with measurable gate passages beyond the fitted samples.

**How the test works.** Use the original access-screened links for all six adjacent blocks. At each end of a gap longer than 7.01 seconds, follow the sensor-local object from its exact recorded endpoint toward the time midpoint. A missing frame, a clock discontinuity or an implausible displacement ends the search. The candidate uses at most the first second of those positions to move its anchor, then reduces the adjustment linearly to zero at the midpoint. Where the previously frozen acceptance rule rejects the change, both methods use the displayed curve. Replay verifies the published source checksums, candidate decisions and ownership counts for each recording.

To test a passage, both reference frames must lie **more than one second from the anchor** and strictly before the midpoint when walking into the gap. Both must be outside the original ±18 m plot strip on the same side and within the original 120 m longitudinal and 60 m lateral search area. Exclude brackets touching a mapped access interval, and reject repeated or reverse crossings of the same gate within the withheld run. The 70 m entry and 10 m virtual stop line use the same provisional projected sensor axis as the dashboard. We look for forward movement in chronological order, including when walking backward from an arrival. A scored passage is an endpoint test and need not represent a distinct traveler.

**Reading the timing error.** Suppose two consecutive frames show a car before and after a gate at 12.0 and 12.1 seconds. A prediction at 12.4 seconds misses that interval by at least 0.3 seconds. Any prediction inside the interval has zero bracket error. The exact crossing time between the frames is unknown. Both methods search the same portion of the gap, from the one-second cutoff to the midpoint. A missing or nonunique model crossing is reported separately from the error on predicted crossings. To check a traversal, the same continuous raw run must bracket the entry and then the stop line. Its travel-time interval is [earliest stop − latest entry, latest stop − earliest entry]. Subtracting the same free-flow time from observation and prediction leaves the timing discrepancy unchanged for signed approach delay.

[Aggregate results by recording, period, direction, block, endpoint and gate](validation/florida-withheld-gates.json). The two November 13 periods within each peak are hours. The periods for November 24 and December 10 are half-hours. Source digests trace back to the local original frames. Per-object traces stay local.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_florida_withheld_gates dashboard.tests.test_florida_observed_edges
.venv-deepctm/bin/python -B scripts/audit_florida_withheld_gates.py "$out/gates.json"
cmp "$out/gates.json" docs/validation/florida-withheld-gates.json
~~~

## December 11, 2026 · Would showing the recovered observations count any entries twice?

Across the two November 13 peaks, the November 24 hour and the December 10 hour, 4,515 accepted ends contributed 43,443 additional measured positions. None of these measurements was already drawn in another observed fragment. No two proposed extensions claimed the same sensor/session/object/receipt key or overlapped in time for that same local ID. Using the guarded geometry in a separate KPI replay changed **zero of 1,008 five-minute approach counts**. All 23 extensions that spanned a local upstream entry gate belonged to IDs the baseline had already credited. [Aggregate ownership checks, timing and five-minute counts by approach](validation/florida-edge-ownership.json)

Entries below are summed across the seven intersections. A vehicle can enter several approaches. The table includes the higher-evidence and ambiguous paths admitted by the existing KPI graph. Times are local to Florida.

| Recording | Direction | Accepted ends | Additional measured positions | Approach entries in both runs | Entry times shifted by more than 0.01 s |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 0 | 0 | 26,276 | 0 |
| Nov 13, 07:00–09:00 | Westbound | 1,069 | 10,273 | 13,634 | 83 |
| Nov 13, 16:00–18:00 | Eastbound | 5 | 49 | 27,559 | 0 |
| Nov 13, 16:00–18:00 | Westbound | 2,094 | 20,252 | 16,574 | 110 |
| Nov 24, 13:16–14:16 | Eastbound | 1 | 8 | 12,172 | 0 |
| Nov 24, 13:16–14:16 | Westbound | 564 | 5,354 | 7,289 | 18 |
| Dec 10, 14:39–15:39 | Eastbound | 1 | 9 | 12,922 | 0 |
| Dec 10, 14:39–15:39 | Westbound | 781 | 7,498 | 8,111 | 49 |

**What changed at Hattaway.** All 23 observed gate passages were westbound at Hattaway Dr, on proposed links arriving from Renaissance Dr. Each extension had exactly one pair of consecutive raw positions straddling the 70 m gate. The original entry time lay between the two measured frame times for 15 of the 23. After the raw positions were incorporated it lay inside the measured interval for all 23. On December 10 this changed from zero of two to two of two. The candidate uses those same raw positions to draw the crossing, so the check demonstrates consistency with the source observations. It supplies no independent test of the link to Renaissance.

**Where the KPI was sensitive.** The replay changed geometry on 4,507 unique links. Both ends qualified on eight links. Across all approaches, 260 westbound entry times shifted by more than 0.01 s. The largest shift was 0.668 s at Renaissance Dr in the November 13 afternoon peak. No credited ID was gained or lost, and none moved across a five-minute boundary. The eastbound evidence consisted of only seven accepted ends. A zero change in the entry counts gives no estimate of the error in eastbound vehicle matching or in stop delay.

**How we attributed a measurement.** For every accepted extension, reconstruct the original sensor, SDK session, object ID and unrounded frame receipt. On November 13, replay the per-session 0.49-second sampling rule and verify its frame count against each sensor manifest. On November 24 and December 10, reproduce the original de-bursted plotting clock and sampling. Within one session, the minimum sampled-frame spacing is at least 0.49 seconds. The plotted time rounded to a centisecond therefore identifies at most one sampled frame. When that frame also occurs in another original fragment of the same local ID, check its station and, where present, its saved original receipt offset. Original fragment start and end receipts are exact. The replay also reproduces the previously published acceptance decisions and position-error report.

The visible anchor joins the original track to the added positions. Exclude it when counting new measurements. For the rest of the extension, check all original fragments at that sensor, including other classes and travel directions for the same session and local object. Withhold an entire extension if it shares a plotted receipt, overlaps another original fragment's time interval, or competes with another extension for a receipt or interval. Both competing extensions would be withheld. Also check that each new plotted time lies strictly on the gap side of the rounded original anchor. The source geometry, access-turn exclusions and one-second speed and heading checks are the same as in the previous experiment.

**How we checked the entry KPI.** Use the production corridor KPI graph, including its original conflict resolution and attribution of one upstream entry per local identity at each approach. Replace the geometry of a link in memory only if the guarded extension has the same two source fragments and the same displayed curve as an admitted adjacent link. Retain the original graph, both outer anchors and the midpoint. Use the raw portion up to the new anchor and the previously tested taper beyond it. Run the production entry-gate evaluator twice and compare the actual credited identities, crossing times and five-minute bins at all 14 approaches. Counts here precede the dashboard's coverage filter. Bins are relative to each recording's start. Timing shifts above 0.01 s and movements across bin boundaries are reported separately. This is a sensitivity check on the project's approximate 70 m gate. It cannot establish field volume accuracy, prove a physical vehicle's identity across a blind block, or estimate all seven KPI changes.

**Map decision.** The sample-ownership check passed for these four recordings. The live map and KPI feed continue using their published paths. A measured extension can be displayed as observations of its local track while the remaining cross-intersection connection retains its estimated status. The next independent timing check needs a stop-line passage or traversal measured beyond the samples used to position the curve. Verified matches across sensors still require independent vehicle correspondence and coverage of intervening turns.

~~~sh
out=$(mktemp -d)
node --test dashboard/tests/test_florida_edge_ownership.js dashboard/tests/test_florida_hour_kpis.js
.venv-deepctm/bin/python -B scripts/audit_florida_edge_ownership.py "$out/ownership.json"
cmp "$out/ownership.json" docs/validation/florida-edge-ownership.json
~~~

The raw recordings and intermediate per-track keys stay local. Only the aggregate results, source hashes and replay code are published.

## December 10, 2026 · Does one more second of measured trajectory improve the next estimate?

Using an additional measured position at the edge of a gap reduced **three-second westbound position error** in both November 13 peaks, on November 24 and on a newly retained December 10 hour. In the December replay, error fell from **5.74 to 5.26 m** across 815 westbound checks. Only five eastbound checks qualified that day, and the rule changed none of their predictions. [Results by block, direction, time period and end of gap](validation/florida-observed-edges.json)

The table includes every qualifying three-second position outside the original plotting strip. A fallback contributes the same error to both columns. Historical values refer to the archived peak-study replay. December uses the rolling dashboard's access-screened matching settings.

| Recording, Florida local time | Direction | Three-second measurements | Used new anchor | Current curve MAE (m) | New anchor MAE (m) |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 3 | 0 | 4.28 | 4.28 |
| Nov 13, 07:00–09:00 | Westbound | 1,129 | 993 | 6.15 | 5.68 |
| Nov 13, 16:00–18:00 | Eastbound | 19 | 3 | 5.11 | 4.97 |
| Nov 13, 16:00–18:00 | Westbound | 2,228 | 1,980 | 5.99 | 5.48 |
| Nov 24, 13:16–14:16 | Eastbound | 5 | 1 | 4.73 | 4.73 |
| Nov 24, 13:16–14:16 | Westbound | 589 | 527 | 5.46 | 5.08 |
| Dec 10, 14:39–15:39 | Eastbound | 5 | 0 | 2.04 | 2.04 |
| Dec 10, 14:39–15:39 | Westbound | 815 | 724 | 5.74 | 5.26 |

**Where the December result came from.** We retained an afternoon hour that had not been used in the November experiments. The original recording still contained all 251,009 published frames from seven sensors. We copied only the frame rows through each site's original cutoff in a single SQLite transaction. The frozen snapshot, matching layer and raw database have SHA-256 digests. Replaying the raw frames reproduced the published clock audits, sampled frame counts and original unrounded endpoint times. The rolling settings yielded 6,744 proposed links across all twelve directed blocks. A second replay reproduced the December results exactly. This compares recorded local positions. It does not establish absolute cross-sensor clock alignment or vehicle identity.

**Where the method helped and where it failed.** In December the rule extended 781 of 2,422 duration-eligible westbound ends. The additional raw positions covered an average of 11.95 m of longitudinal displacement at these ends. Of the 815 westbound ends with a primary test measurement, 724 used the new anchor, and 604 of those had smaller errors. From Essex to Renaissance westbound, the rule changed 665 of 673 predictions and mean error fell from 5.78 to 5.26 m. From Boston to Palm Springs westbound, it changed 39 of 114 and mean error fell from 5.56 to 5.28 m. The only December westbound Palm Springs to Plaza check worsened from 2.85 to 3.16 m. In the reverse direction from Palm Springs to Boston there were no primary December checks. Across all four recordings, only four eastbound primary predictions used a new anchor. That is too little evidence for corridor-wide eastbound use.

**Which measured positions qualify.** Start with the same proposed pair and recorded anchors as the baseline. From the departure, walk forward on consecutive raw frames of the same sensor, session and object ID. From the arrival, walk backward. SDK and plotted clocks must advance, each step must be no more than 0.5 s, and displacement must pass the existing continuity check. The de-bursted recordings also require continuity on the original receipt clock. Take the last observed position up to one second into the gap, requiring at least 0.75 s of continuous measurements. Its lateral position must fall outside the original ±18 m plotting strip. All positions in that part of the track must stay within the 60 m lateral and 120 m longitudinal search limits.

Keep the production turn exclusions. Also reject the proposed change when any of those measured stations overlaps a mapped access interval, including its existing 18 m allowance. Require at least 1 m of net travel in the expected direction, average longitudinal speed no more than 35 m/s, and net heading within 25° of the corridor axis. These checks reduce exposure to side access. They cannot establish a vehicle's intended movement.

**What changes in the curve.** At the new anchor, take the difference between the raw station and the displayed curve. Add that difference to the displayed station, tapering it linearly to zero at the original time midpoint. For a raw anchor at time A, a midpoint M and a test time T on the same half, the adjustment is (raw station at A − displayed station at A) × (M − T) / (M − A). This works in either temporal direction. Reject the adjustment if any resulting plotted segment between A and M requires backward travel or more than 35 m/s forward. The other half is independent, and a rejected change keeps its original prediction. This check constrains speed. The code does not constrain acceleration at the join.

**What is held out.** The first continuous raw measurement 3–3.5 seconds inside the original plotted gap supplies the test position. The prefix decision uses only the first second of raw observations from that end. Both estimators can use the original paired anchors because this is a retrospective reconstruction. A gap must exceed 7.01 s to keep both searches on opposite sides of the midpoint, including the 0.01 s plot rounding. The primary score uses the same spatial bounds and an outside-strip test position. Inside-strip measurements are reported separately. Each eligible end is counted once per recording. Mean absolute error uses the position difference along the same provisional local road axis and weights every scored end equally.

**Map decision.** Keep this as an offline position result. The next map-readiness check is to compare exact sensor/session/object/receipt keys against neighboring displayed fragments. This determines whether drawing an added observation would duplicate a measurement already shown elsewhere or counted in a KPI. Independent synchronized observations across a blind section, including intervening turns, are still needed to grade cross-intersection identity. Ambiguous links retain their gray styling.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_florida_observed_edges dashboard.tests.test_retain_florida_flank_hour
.venv-deepctm/bin/python -B scripts/audit_florida_observed_edges.py "$out/observed-edges.json"
cmp "$out/observed-edges.json" docs/validation/florida-observed-edges.json
~~~

The replay requires the local December reference under `data/reconstruction/flank-reference/20261210T203920Z`. Git contains the code, aggregate statistics and input digests.

## December 10, 2026 · How far into a gap does the vehicle's last observed speed help?

**At two seconds, the speed observed at the edge of the gap reduced mean position error in both directions of both November 13 peaks and in the November 24 replay. At ten seconds it increased westbound error in all three recordings.** The eastbound raw data supplied just one ten-second check across the three recordings. This evidence supports using local speed for short-range analysis. Extending that speed across an entire block would be especially misleading for Boston to Palm Springs westbound. [Aggregate errors, coverage and measured displacement](validation/florida-flank-horizons.json)

Each cell gives the mean absolute along-road position error in metres for the displayed curve → local speed. The number in parentheses is the count of measured gap ends outside the original plotting strip. An empty result means no qualifying measurements.

| Recording (Florida local time) | Direction | 2 seconds | 5 seconds | 10 seconds |
| --- | --- | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 5.50 → 2.44 (25) | 7.70 → 4.37 (2) | 6.06 → 0.43 (1) |
| Nov 13, 07:00–09:00 | Westbound | 3.72 → 2.63 (2,064) | 10.75 → 12.97 (293) | 32.18 → 53.66 (62) |
| Nov 13, 16:00–18:00 | Eastbound | 4.85 → 3.25 (95) | 10.30 → 13.61 (4) | — (0) |
| Nov 13, 16:00–18:00 | Westbound | 3.54 → 3.06 (2,645) | 11.54 → 11.09 (951) | 22.49 → 37.50 (104) |
| Nov 24, 13:16–14:16 | Eastbound | 5.09 → 2.99 (21) | — (0) | — (0) |
| Nov 24, 13:16–14:16 | Westbound | 3.38 → 2.67 (869) | 11.80 → 13.34 (115) | 24.48 → 49.34 (22) |

**How far the sensors saw.** Across the three windows, 5,719 of 38,594 duration-eligible ends had a qualifying two-second position, 1,365 of 9,528 had a five-second position, and 189 of 2,136 had a ten-second position. Westbound ten-second positions were on average 46.4 m from their anchors in the morning peak, 53.4 m in the afternoon peak and 54.7 m on November 24. Those distances describe the observed subset. The same six adjacent blocks were checked in each direction, but the usable measurements were concentrated. Boston to Palm Springs and Essex to Renaissance supplied all 62 morning westbound ten-second checks and 93 of 104 in the afternoon.

**Why the two-second result cannot be carried forward.** From **Boston to Palm Springs westbound**, ten-second error rose from 35.85 to 62.51 m in the morning (43 ends), from 40.30 to 62.38 m in the afternoon (22), and from 42.92 to 61.84 m on November 24 (9). In the reverse direction there were zero ten-second measurements. At five seconds westbound, results varied even when the comparison used exactly the same ends at both two and five seconds. On 269 such morning ends local speed improved two-second error from 3.02 to 2.95 m, then worsened five-second error from 10.94 to 13.09 m. On 929 afternoon ends it improved both (3.13 to 2.86 m and 11.45 to 11.04 m). On 111 November 24 ends it again improved two-second error (3.29 to 3.07 m) and worsened five-second error (11.72 to 13.33 m).

**What counted as a measurement.** We started with the published, access-screened links and followed the same local tracker ID on consecutive full-rate frames from either end of the plotted gap. We required increasing SDK and plotted clocks, each advancing by at most 0.5 s per frame, and the existing displacement check. The November 24 replay also checks original receipt continuity. For a target horizon of H seconds, we used the first sample between H and H + 0.5 seconds. A gap had to exceed 2 × (H + 0.5) seconds so the departure and arrival searches could not overlap. Each row counts gap ends. The same end may appear at several horizons.

The primary reference is a raw position outside the original ±18 m plotting strip, at most 60 m from the axis laterally and 120 m longitudinally from the sensor. The aggregate includes a separate count of observations inside the strip and of continuous measurements before the spatial filters. Coverage also depends on gap duration, local ID continuity and these limits. It is not a measure of a sensor's maximum detection range.

**How the paths were scored.** At the measured time we compared two positions along the corridor. The first is the position on the displayed model curve. The second starts at the recorded anchor and uses the signed speed calculated from its visible one-to-two-second flank. At an arrival we work backward. A flank must meet the existing speed and spacing checks, otherwise it keeps the displayed estimate. The local-speed calculation has no information about subsequent turns, queues or speed changes. Mean absolute error weights each measured end equally. The reported distance moved is the absolute change in longitudinal position since the anchor, which can be small when a vehicle is waiting or turning.

The morning and afternoon peak analyses used original receipt time and the later recording used its reproduced display clock. The original one-second aggregate results and source hashes had to match their saved values before any longer-horizon results could be written. No model parameter was fitted on these recordings. The JSON separates consecutive hours for the peaks and half-hours for November 24, and records departure and arrival ends separately.

**Map decision.** Keep the current displayed curves and gray ambiguous links. The longer-range check supplies no basis for a uniform speed extension or for promoting a cross-intersection identity. For the next position test, use a separately retained hour to compare where estimation starts when a contiguous, source-traceable raw track is available beyond its plotted endpoint. Keep those measured positions distinct from the proposed connection and apply the existing turn screens. To check the identity through a blind block, the needed reference is independently reviewed, synchronized vehicle observations that also cover intervening turns.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_florida_flank_horizons dashboard.tests.test_florida_raw_flanks dashboard.tests.test_florida_flank_transfer
.venv-deepctm/bin/python -B scripts/audit_florida_flank_horizons.py "$out/horizons.json"
cmp "$out/horizons.json" docs/validation/florida-flank-horizons.json
~~~

## December 10, 2026 · Does the one-second speed estimate work on a different recording?

On November 24, a vehicle's speed measured just before it left view (or just after it came into view downstream) estimated its position one second inside the plotted gap more closely on average than the displayed curve. The test recovered 1,243 measured positions outside the original plotting strip. The average error fell in each direction in each half of the hour. The second-half westbound improvement was only 0.03 m. [November 24 results by half-hour, block, direction and endpoint](validation/florida-flank-transfer.json)

| Recording in Florida local time | Direction | Measured ends outside strip / eligible ends | Displayed path MAE (m) | Local speed MAE (m) |
| --- | --- | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 288 / 10,878 | 1.61 | 1.09 |
| Nov 13, 07:00–09:00 | Westbound | 2,426 / 7,200 | 1.66 | 1.36 |
| Nov 13, 16:00–18:00 | Eastbound | 655 / 14,320 | 1.63 | 1.31 |
| Nov 13, 16:00–18:00 | Westbound | 3,073 / 11,162 | 1.76 | 1.55 |
| **Nov 24, 13:16–14:16** | **Eastbound** | **225 / 6,346** | **1.64** | **1.18** |
| **Nov 24, 13:16–14:16** | **Westbound** | **1,018 / 4,196** | **1.55** | **1.34** |

**Same test, different clock.** We carried forward the November 13 rule without fitting any parameters on November 24. At each observed end of a gap longer than three seconds, estimate signed speed from one to two seconds of visible motion and compare the predicted corridor station with the first qualifying raw measurement 1–1.5 seconds inside the gap. The comparator reads the displayed curve at the same instant. Each eligible end contributes at most one measurement. Both methods use the same proposed pairs and the same access-turn exclusions. The November 13 rows are the published peak results. The November 24 hour is separate from both peaks and has also been used in other estimator studies. [Original experiment and eligibility rules](validation/florida-raw-flanks.json)

For November 24 we reopened the checksum-verified raw recording and reproduced the seven sensor clocks used to draw the archived map. For each sensor we stopped at its own last published receipt. This gave 242,815 frames, excluding 197 additional frames beyond the published sensor cutoffs. The replay reproduced all seven original clock audits and all 46,225 sampled frames by count. Bounded delivery corrections changed the displayed time of 5,164 frames. The largest shift at a proposed endpoint was 12.28 s at Hattaway. Joining by session and original receipt reproduced the exact archived display clock within one microsecond at all 15,730 ends of the 7,865 proposals. All 10,542 ends of eligible gaps also matched the raw projected station within 0.011 m. We broke a run at a missing local frame or a discontinuity in receipt, corrected or SDK time. This establishes reproducibility on each local clock. Absolute time offsets between sensors still need an independent reference.

**How much could we check?** Of 2,227 eligible ends with a continuous one-second measurement, 1,243 passed the outside-strip test (18–60 m laterally and at most 120 m longitudinally). Of these, 735 had a smaller absolute error with local speed. One lacked a qualifying visible speed and used the displayed curve. A further 446 measurements lay inside the original strip. There the eastbound errors were 2.81 m for the displayed curve and 2.57 m for local speed, and westbound they were 2.42 and 2.04 m. The other measurements were outside the scoring bounds. Here distance error is conditional on local tracker continuity and the provisional corridor projection.

**Where the gain did and did not carry over.** All twelve directed blocks were checked. Eastbound Essex to Plaza supplied 214 of 225 outside-strip eastbound measurements. Cranes Roost to Hattaway, Hattaway to Renaissance and Palm Springs to Boston supplied zero eastbound measurements of this kind. Westbound Essex to Renaissance supplied 714 of 1,018. From Boston to Palm Springs westbound, error fell from 1.63 to 1.51 m over 94 measurements. From Palm Springs to Plaza westbound, error increased from 0.79 to 1.05 m over three measurements. At clock-adjusted anchors it increased from 0.61 to 0.85 m on eight eastbound measurements and fell from 1.87 to 0.88 m on 21 westbound measurements. These small groups cannot establish a direction-wide effect of delivery corrections.

**What this means for the map.** The new result supports local speed near measurable gap edges. It provides no reference at the block midpoint or for the identity seen by the next sensor. The comparison was offline and the map continues to distinguish observed trajectories from uncertain connections, with ambiguous ones in gray. A useful next measurement is how far those same sensors can follow continuous tracks beyond the first second before their fields of view end. Checking longer distances requires actual raw positions there. Checking identity between intersections requires synchronized, independently reviewed observations of the vehicle and intervening turns.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_florida_flank_transfer dashboard.tests.test_florida_raw_flanks
.venv-deepctm/bin/python -B scripts/audit_florida_flank_transfer.py "$out/aggregate.json"
cmp "$out/aggregate.json" docs/validation/florida-flank-transfer.json
~~~

## December 10, 2026 · Can a sensor still see the car after its plotted track ends?

At 6,442 ends of proposed connections, the November 13 raw frames contained a continuous measurement about one second inside the displayed gap, outside the lateral strip used for plotting. Following the speed measured just before the gap reduced mean absolute along-road position error in all four peak and direction groups. These measurements test roughly the first or last second. Whether the same vehicle reached the other intersection remains uncertain. [Aggregate results by hour, block, direction and endpoint](validation/florida-raw-flanks.json)

| Peak in Florida local time | Direction | Ends of gaps over 3 s | Measured ends outside strip | Displayed path MAE (m) | Local speed MAE (m) |
| --- | --- | ---: | ---: | ---: | ---: |
| 07:00–09:00 | Eastbound | 10,878 | 288 | 1.61 | 1.09 |
| 07:00–09:00 | Westbound | 7,200 | 2,426 | 1.66 | 1.36 |
| 16:00–18:00 | Eastbound | 14,320 | 655 | 1.63 | 1.31 |
| 16:00–18:00 | Westbound | 11,162 | 3,073 | 1.76 | 1.55 |

**Where the reference came from.** The December 9 replay at Palm Springs found 781 classified through crossings in a wider search. Only six crossing positions lay within the original strip. This suggested searching the original November peak frames for observed positions beyond the visible ends of proposed links. We used the deployed pairs, including their mapped access exclusions, and checked all six adjacent blocks in both directions. The replay read 499,139 raw frames in the morning and 496,126 in the afternoon. Counts at every sensor matched the recording manifests. Both frozen plots use the receipt clock. [December 9 gate study](florida-palm-westbound-gates.md#the-same-clock-hour-on-the-following-evening)

**What we measured.** We joined each visible end to its original local track by sensor, session, object identifier, exact receipt time and projected position (within 0.011 m). All 43,560 eligible ends matched the raw anchor. Moving from each anchor into the gap, we accepted the first sample 1.0–1.5 receipt seconds away on consecutive raw frames of the same object. Both sensor and receipt clocks had to advance by at most 0.5 s per frame. Displacement had to stay within 45 m/s times the sensor time step plus 0.1 m. We required a gap longer than three seconds so that the two searches could not overlap. Of the 8,300 ends with such a raw measurement, the primary group retained positions within 120 m longitudinally and between 18 and 60 m laterally from the sensor axis. These positions were excluded when the displayed tracks were built. The error is the absolute station difference in the same provisional projection, averaged equally over measurements. Each measurement is one end of a proposal. One vehicle can contribute more than once.

**What changed in the comparison.** At the raw receipt time we read the position along the displayed model polyline. For the candidate we took the displacement over the longest available visible span within two seconds of the anchor and divided it by elapsed time. We required at least one second of visible motion, no step longer than 1.5 seconds and a speed of 0–35 m/s in the proposed travel direction. We advanced the recorded departure position at that speed, or worked backward from the recorded arrival. Six of the 6,442 measurements had no qualifying speed and kept the displayed estimate. The raw target position was used for scoring only. We used the same rules for the morning and afternoon and retained separate results for the first and second hours by downstream arrival time. This was a retrospective comparison, with no fitted coefficients.

**Where the result travels poorly.** Westbound Essex to Renaissance supplied 4,066 of the 6,442 primary checks. Eastbound Cranes Roost to Hattaway and Hattaway to Renaissance supplied zero in both peaks. Eastbound Palm Springs to Boston supplied only one in the afternoon and zero in the morning. In the reverse direction, Boston to Palm Springs supplied 256 morning and 284 afternoon checks, with MAE falling from 1.24 to 1.01 m and from 1.54 to 1.19 m respectively. Westbound Palm Springs to Plaza worsened from 1.06 to 1.19 m on nine afternoon measurements. A separate group of 516 measured ends lay inside the original strip and within the longitudinal bounds. Its morning and afternoon eastbound errors were much larger (displayed 12.25 and 10.37 m, candidate 12.07 and 10.24 m). Pooling those cases with the outside-strip group would obscure this difference.

**Map decision.** Keep existing estimated paths and evidence labels, including gray for ambiguous pairs. These measurements support a short local speed estimate on some observable approaches. A continuous end-to-end path or a matching accuracy percentage requires additional evidence. The next test is to align the raw November 24 de-bursted clock with that day's plotted clock and evaluate an endpoint adjustment on that separate date. Position accuracy in the middle of a blind block needs synchronized interior observations. Identity accuracy needs independently reviewed vehicle correspondences and coverage of intervening entries and exits.

~~~sh
out=$(mktemp -d)
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_florida_raw_flanks dashboard.tests.test_palm_boston_access
.venv-deepctm/bin/python -B scripts/audit_florida_raw_flanks.py "$out/aggregate.json"
cmp "$out/aggregate.json" docs/validation/florida-raw-flanks.json
~~~

## December 8, 2026 · Which five-second passage times can the position measurements support?

Across both November 13 peaks, the plotted curve placed 40,969 of 41,016 measurable, correctly paired single-sensor passages in the observed five-second clock bin. We tested issuing that same bin only when the model's position bounds at the two clock boundaries also supported it. The rule withheld all 47 known timing errors, along with 2,702 known correct bins. It issued a time for 38,267 of the 41,016 measurable passages. On the actual cross-sensor map it could support a bin for **25,133 of 38,025 links (66.1%)**, conditional on the proposed identity and motion assumptions. For the other 12,892 links the bounds could not resolve a single bin. [Aggregate results by block, direction and hour](validation/florida-passage-bins.json)

| Recording (America/New_York) | Direction | Plotted bin correct / measurable | Bound-supported bins correct / issued | Coverage of measurable passages | Actual gap times supported / proposed |
|---|---|---:|---:|---:|---:|
| November 13, 07:00–09:00 | Eastbound | 15,097 / 15,114 | 14,357 / 14,357 | 95.0% | 7,492 / 10,521 |
| November 13, 07:00–09:00 | Westbound | 4,003 / 4,005 | 3,776 / 3,776 | 94.3% | 3,853 / 5,849 |
| November 13, 16:00–18:00 | Eastbound | 17,441 / 17,461 | 16,296 / 16,296 | 93.3% | 9,764 / 13,588 |
| November 13, 16:00–18:00 | Westbound | 4,428 / 4,436 | 3,838 / 3,838 | 86.5% | 4,024 / 8,067 |
| December 8, 20:01–21:01 | Eastbound | 4,833 / 4,845 | 4,558 / 4,558 | 94.1% | — |
| December 8, 20:01–21:01 | Westbound | 1,580 / 1,582 | 1,445 / 1,445 | 91.3% | — |

**What was measured.** Place a virtual gate halfway in *distance* between the measured endpoints of each gap. The current dashboard gives a passage time by interpolating its displayed positions. The candidate issues the same five-second clock bin when the outer position bounds guarantee a forward crossing inside it, including the case where both anchors are already inside that bin. A bound touching the gate at an internal clock edge is inconclusive. Bin edges fall on multiples of five Unix seconds. Across peak map links, 11,802 issued bins follow from anchor timing alone and 13,331 more from the motion bounds. The method reuses the deployed speed and acceleration limits and previously calibrated positional padding. It introduces no fitted parameter. [Position bounds and padding](florida-gap-position-ranges.md)

**Reference and chronology.** Run the existing 40 m single-sensor masking protocol in consecutive 20-minute batches under the corresponding directed block's access policy. Keep only correct pairings with hidden measured positions. Two successive hidden measurements must bracket the midpoint and establish the same five-second bin. A visible return back across the gate makes the reference ambiguous. No measured passage time is interpolated. Omit the first 20 minutes of the November morning mask comparison because those observations informed the existing position padding. The actual map availability counts include the full two hours of each peak. We checked all twelve directed blocks against both peak source digests and both ready reconstructions, verifying the observed anchors and the one-to-one and access exclusions. The separate December evening snapshot used in the physical CTM check contributed 250,877 raw frames across seven sensors. Only the recorded-track masking test uses that later snapshot. The table makes no claim about actual December map coverage. November masks have been reused in earlier development.

**How much timing remains unknown.** After the calibration exclusion, the hidden measurements themselves straddled a clock edge in another 4,963 peak passages. The rule issued a bin for 818 of those. Every issued bin was compatible with the bracketing observations, but either of two bins could have contained the crossing. Including these cases bounds the correct fraction among issued peak mask predictions between 38,267 / 39,085 (97.9%) and 100%. The December bounds are 6,003 / 6,144 (97.7%) and 100%. These are logical bounds for correctly paired local trajectories, not confidence intervals or field identity accuracy.

**Where the rule loses information.** From Palm Springs to Boston eastbound, 17:00–18:00, it withheld 160 of 2,195 measurable local passages. Four had the wrong plotted bin and 156 already had the correct bin. In the actual westbound Boston-to-Palm-Springs gaps, only 30 of 216 afternoon first-hour passages and 38 of 235 morning second-hour passages could be assigned one bin. The primary Renaissance-to-Hattaway westbound mask supplied no measurable peak passages. A supplementary receiver-side test issued 765 / 827 measurable morning bins and 975 / 1,162 afternoon bins, all agreeing with the hidden samples. This separate sample reuses tracks from a neighboring policy and is excluded from the table totals.

**Decision.** Use this result to distinguish timing uncertainty from identity uncertainty. A five-second result offers no independent evidence for promoting a gray connection or assigning a green phase. The deployed links, paths and evidence tiers retain their prior status. Field timing accuracy at the block midpoint needs a synchronized passage observation at a surveyed interior station. Field identity accuracy also needs independent correspondence at the ends and coverage of access turns. Repeating these masks cannot supply either reference.

~~~sh
out=$(mktemp -d)
node --test dashboard/tests/test_florida_passage_bins.js dashboard/tests/test_florida_gate_bins.js
node --max-old-space-size=4096 scripts/audit_florida_passage_bins.cjs . "$out/passage-bins.json"
cmp "$out/passage-bins.json" docs/validation/florida-passage-bins.json
~~~

## December 8, 2026 · Can a connection predict the last second of visible motion at each end?

**A poor fit helps prioritize pairs for review. Automatically dropping every flagged pair costs more correct links than it removes incorrect ones across the two peaks.** On recorded tracks with known local identities, the filter raised pooled precision from **76.9% to 79.8%** and reduced recall from **85.1% to 79.4%**. It flagged 6,549 proposed pairs, including 3,217 incorrect pairs and 3,332 correct pairs. Among pairs we could test, 49.1% of flagged pairs were wrong versus 21.1% of pairs that passed. [Aggregate counts by block, hour and direction](validation/florida-flank-holdback.json)

| November 13 peak (EST) | Direction | Masked precision, current → filter | Masked recall, current → filter | Actual map pairs flagged / checked |
| --- | --- | ---: | ---: | ---: |
| 07:00–09:00 | Eastbound | 83.9% → 86.4% | 87.3% → 81.0% | 1,338 / 10,521 |
| 07:00–09:00 | Westbound | 72.8% → 75.6% | 90.2% → 84.2% | 1,025 / 5,849 |
| 16:00–18:00 | Eastbound | 78.8% → 82.0% | 83.9% → 78.5% | 1,862 / 13,588 |
| 16:00–18:00 | Westbound | 56.0% → 59.4% | 76.7% → 72.9% | 1,363 / 8,067 |

**The candidate.** Begin with the production access-screened one-to-one pairs. At the departure end, hide the final second of observed positions. At the arrival end, hide the first second. Fit one cubic across the wider gap using the first outward sample at least 1.0 s and at most 1.5 s from each original end. Estimate the two outer slopes from the remaining observations with the production endpoint estimator. Require at least two hidden samples per side and retain the production cubic limits of 0–35 m/s forward speed and 6 m/s² acceleration magnitude. Compare its predicted corridor station to each withheld observation at that observation’s time. Flag the pair if **either side’s mean absolute position error exceeds 2 m**. The one-second and two-metre thresholds were fixed before the comparison. The original matcher saw the edge samples when it selected the pair, but the wider curve was fitted without them.

Only a scored disagreement removes a pair in the candidate comparison. A fragment with too few measurements or an infeasible wider cubic keeps its original assignment. The filter never reroutes a departure to a new arrival. In the report, candidate precision equals (correct − vetoedCorrect) / (proposed − vetoed), and recall uses the same numerator divided by all eligible true pairs. A zero denominator leaves a metric unavailable.

**Recorded-track check.** Hide the 40 m stop-line band from the established [masked-track test](florida-hour-kpis.md) and select pairs without source IDs. The one-second check uses only the remaining visible fragments. Of 65,001 peak proposals, 51,079 had a scoreable refit. Among those, 6,549 were flagged and 44,530 passed. Precision increased in all 44 peak block-direction-hours with primary proposals. The largest recall loss was eastbound Essex → Plaza Entrance, 17:00–18:00. The filter discarded 219 correct pairs among 1,477 eligible reference tracks, a decline of 14.8 percentage points. On afternoon westbound links it discarded 672 wrong pairs and 248 correct pairs. On morning eastbound links it discarded 931 wrong pairs and 1,464 correct pairs.

Renaissance → Hattaway westbound again lacked scorable primary mask proposals across the four peak hours. A supplementary replay used recorded Hattaway tracks with that same block policy. Precision rose from 75.3% to 79.2% in the morning and from 62.2% to 65.6% in the afternoon. Recall fell from 81.4% to 69.6% and from 70.3% to 66.4%, respectively. These cases stay outside the pooled totals because Hattaway provides primary reference tracks for another block.

**What the check says about real connections.** Across all six adjacent blocks in both travel directions, 5,588 of 38,025 proposed map links (14.7%) exceeded the threshold. Another 32,005 passed, 90 lacked usable flanks and 342 had an infeasible outer cubic. All original proposals were replayed against checksum-pinned recordings with their observed endpoints and access exclusions. An incorrect identity, real speed changes and tracking or alignment error can produce similar residuals. The field counts measure disagreement with the fitted curve. The recordings do not independently identify the vehicles through these gaps.

**Later recordings.** We evaluated each dated window in chronological order with the same rule. It increased precision and reduced recall in both directions on November 24, December 3, December 7 evening and December 8 morning. The December 7 morning archive had no eligible pairs. In a new **December 8, 14:12:31–15:12:31 America/New_York** replay, eastbound precision rose from 76.5% to 80.4% and recall fell from 84.6% to 77.8%. Westbound precision rose from 56.4% to 58.9% and recall fell from 79.3% to 72.1%. This window had 245,570 frame receipts across seven sensors. Its retained snapshot and ready reconstruction agreed on generation and window and used the same geometry manifest as the morning replay. The new hour contains 1,420 flagged actual pairs out of 7,565. The November peaks have also been used in earlier development.

**Decision.** Keep the current assignments, evidence tiers and gray ambiguous links. The residual can guide independent review, especially of afternoon westbound matches. To decide whether the flag should change map assignments, sample both flagged and passing pairs on the same blocks and verify them against synchronized observations across the gap, including turns and through vehicles. This replay measures the trade-off on single-sensor identities. It cannot measure identity accuracy across physical sensors.

~~~sh
node --test dashboard/tests/test_florida_flank_holdback.js dashboard/tests/test_florida_kpi_matches.js
node --max-old-space-size=4096 scripts/audit_florida_flank_holdback.cjs . /tmp/florida-flank-holdback.json
cmp /tmp/florida-flank-holdback.json docs/validation/florida-flank-holdback.json
~~~

## December 8, 2026 · Do matches that survive a clock shift deserve more confidence?

**A half-second stability rule selected a less accurate subset.** Across both November 13 peaks, precision on the 40 m masked tracks fell from 76.9% to 54.0% and recall from 85.1% to 6.4%. The filter kept only 3,771 of 49,989 correct proposals (7.5%), while retaining 3,213 of 15,012 incorrect proposals (21.4%). On the actual map, 9,155 of 38,025 pairs (24.1%) survived both time shifts. Those 9,155 have no independently verified vehicle identity. [Aggregate results by recording, hour, block and direction](validation/florida-clock-stability.json)

| November 13 peak (EST) | Direction | Masked precision, current → filtered | Masked recall, current → filtered | Actual pairs retained / proposed |
| --- | --- | ---: | ---: | ---: |
| 07:00–09:00 | Eastbound | 83.9% → 67.3% | 87.3% → 4.9% | 2,215 / 10,521 |
| 07:00–09:00 | Westbound | 72.8% → 43.0% | 90.2% → 7.8% | 1,549 / 5,849 |
| 16:00–18:00 | Eastbound | 78.8% → 63.3% | 83.9% → 5.8% | 2,855 / 13,588 |
| 16:00–18:00 | Westbound | 56.0% → 39.4% | 76.7% → 12.7% | 2,536 / 8,067 |

**How the clock test works.** Take the existing access-screened, one-to-one assignment as the baseline. In a disposable copy, shift every recorded track sample at alternating sensors by +0.25 or −0.25 s. Reverse those shifts in a second copy. Each adjacent pair therefore sees relative offsets of +0.5 and −0.5 s. This was a fixed sensitivity test. The actual relative clock errors are unknown. Keep the track cohort, measured positions, speeds, geometry, observed turn exclusions and previously reserved endpoints fixed. For each copy rebuild feasible edges, competition, coincident-track checks and bounded-acceleration recovery. Retain an original pair only if both replays select the exact same two source fragments. Substitute no new pair. A zero-offset replay reproduces the original identities on every recording. The earlier [endpoint-speed study](florida-endpoint-speed-review.md) tested speed-score rankings on eligible rivals. Here the time change can also remove or create feasible rivals and alter the full assignment.

**What was scored.** For the same recorded tracks and the same 20-minute cohorts as the [dashboard verification](florida-hour-kpis.md), hide 40 m and withhold local IDs. Precision counts correct retained pairs over retained proposals. Recall uses the same eligible two-ended references in both methods. On actual blind blocks the reported measure is retention of the original proposed pairs. The three field counts distinguish a pair retained under both clock scenarios, under just one, or under neither. The last two can include loss of feasibility, a different competitor, or a change to overlap handling. The test cannot assign a unique cause to each lost pair.

**Where the rule failed.** Precision fell in 42 of 44 peak block-direction-hours with scorable primary proposals. In the other two it rose by less than one percentage point. Recall fell in all 44. The largest precision loss was westbound Essex → Renaissance, 07:00–08:00, from 949/1,424 (66.6%) to 30/104 (28.8%). The four Renaissance → Hattaway westbound hours had real field proposals but no scorable primary masks at the normally assigned source. A separate test using Hattaway's measured tracks and that same westbound block policy gave 1,149/1,525 (75.3%) to 160/267 (59.9%) in the morning and 1,296/2,084 (62.2%) to 219/448 (48.9%) in the afternoon. These receiver cases stay outside the pooled counts because Hattaway observations also enter another block's primary cohort.

**Later recordings.** With the rule fixed, masked precision fell from 71.1% to 49.9% on November 24, from 83.2% to 64.5% on December 3, and from 79.2% to 56.6% on December 7 in the evening. The December 7 morning archive supplied no eligible pairs. A new December 8 replay, **08:12:27–09:12:27 America/New_York**, had 249,174 frame receipts across all seven sites in a read-only window query. The snapshot and ready reconstruction agreed on their window and generation, with the same geometry manifest as December 7 evening. Eastbound precision fell from 82.7% to 65.9%, westbound from 70.0% to 42.5%. Corresponding recalls fell from 88.2% to 4.7% and from 88.1% to 8.3%. Only 1,483 of the 5,722 actual December 8 pairs survived both shifts. All input file digests and aggregate denominators are in the report. The November peaks have been used in earlier method development.

**Decision.** Retain the current estimator and its gray ambiguous links. Clock-shift survival does not qualify a pair for promotion on these data. To estimate actual clock offsets, collect a common timed event or synchronized reference visible to adjacent sensors. To measure field identity precision and recall, independently identify vehicles at both ends, including turns and through traffic. Repeating this perturbation on the same endpoints cannot supply those labels.

From the Ouster repository, reproduce the aggregate with the private pinned recordings in their original locations.

~~~sh
node --test dashboard/tests/test_florida_clock_stability.js dashboard/tests/test_florida_kpi_matches.js
node --max-old-space-size=4096 scripts/audit_florida_clock_stability.cjs . /tmp/florida-clock-stability.json
cmp /tmp/florida-clock-stability.json docs/validation/florida-clock-stability.json
~~~

## December 7, 2026 · Can a moving gap conceal a two-second stop?

Keep the current paths on the map. Across both November 13 peaks, 19,722 proposed gaps crossed part of the receiving approach without any time at or below 2.5 m/s there on the plotted path. For **1,867 of them (9.5%)**, another forward path fits the same endpoint times, positions and fitted speeds while standing still for at least two seconds in that footprint. This is conditional on the proposed pairing and geometry. It gives a count of possible alternative paths. Actual stops inside these gaps remain unknown. [Results by recording, hour, block and direction](validation/florida-hidden-stops.json)

| November 13 peak, local time | Direction | Gaps with no plotted crawl in the footprint | Two-second stop possible | Possible with both ends moving | Also possible under the stricter interior test | Mean masked position error, current → alternative |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 07:00–09:00 | Eastbound | 4,952 | 302 | 273 | 40 | 1.90 → 7.40 m (15 cases) |
| 07:00–09:00 | Westbound | 3,762 | 337 | 306 | 107 | 2.71 → 7.81 m (9 cases) |
| 16:00–18:00 | Eastbound | 6,769 | 244 | 212 | 28 | 1.63 → 6.98 m (12 cases) |
| 16:00–18:00 | Westbound | 4,239 | 984 | 854 | 234 | 2.21 → 10.37 m (26 cases) |

**Where the tracks allow more than one interpretation.** We replayed all 38,025 access-screened links across six blocks in both directions, verifying source checksums, exclusive endpoint use and exact anchor positions and times. Of 20,670 gaps with positive spatial overlap with the receiver’s virtual 70 m entry-to-exit section, 948 already showed some crawl. The alternative allows a full stop in 2,650 gaps overall, including those 1,867 with no plotted crawl. Westbound Essex to Renaissance accounted for 672 of the 984 afternoon westbound cases. The stricter test requires both endpoint speeds above 2.5 m/s, a stop at least 5 m inside both footprint edges and acceleration magnitude at most 3 m/s². Even under those conditions, 409 cases admit a stop. The wider test includes the entry and exit boundaries. Waiting exactly at the exit can fall outside a completed KPI traversal.

**Candidate and comparison.** Keep the current path unless it shows zero crawl time within the footprint and a stationary dwell of at least two seconds is feasible there. In those cases choose the admissible path with the *longest* dwell. Hold the longitudinal speed between 0 and 35 m/s and acceleration magnitude at or below 6 m/s². For a candidate stopping station, use the fastest possible motion from the first anchor to rest and from rest to the second anchor. The spare time is available for waiting. The stopping station must leave enough distance to brake and then accelerate to the required end speed. The two-second threshold is a study choice. The dashboard’s stopped-time KPI counts motion at or below 2.5 m/s and can also include creeping.

For a leg of distance *d* beginning at rest and ending at speed *v*, accelerate to peak speed *p* = min(35, √(a d + v²/2)), cruise if speed reaches the cap, and brake to *v*. Reverse time for the first leg. Minimum leg time has slope 1/*p* with respect to distance, which decreases until it reaches 1/35. The combined travel time is therefore concave in the stopping station and takes a minimum at an endpoint of the admissible station interval. The implementation checks both endpoints, reconstructs the winning motion and integrates every candidate to verify its time, distance, stop location, continuous velocity and acceleration bounds. The primary alternative may brake or accelerate at the model limit.

**Comparison with withheld positions.** The last column uses recorded single-sensor reference tracks. We reused the fixed 40 m masking test in consecutive 20-minute windows, evaluated only correct local pairs with hidden positions and kept all parameters fixed across dates. Of 49,989 correct peak pairs, only 62 triggered a different curve. Their mean absolute position error rose from **2.09 to 8.62 m** when the longest dwell was imposed. Only three of the 62 improved. Error increased in 23 of the 24 peak block-policy, direction and hour groups with changed cases. These masks test position conditional on identity. Some of these observations were used in earlier research. The single-sensor mask and an actual two-sensor blind gap have different lengths, access exposures and clocks.

**Later recordings.** On November 24, the alternative increased mean error from 3.19 to 7.28 m on 13 changed cases. The single westbound case improved. On December 3, error increased from 2.24 to 6.19 m on seven cases. The December 7 morning archive supplied no eligible gap. A new December 7 **20:09:50–21:09:50 EST** snapshot and ready reconstruction agreed on window and generation. A read-only frame query found 248,481 received frames across all seven sites during that hour. The evening data supplied 144 possible hidden stops among 1,454 actual gap hypotheses without plotted crawl and four changed masked cases, whose mean error rose from 2.75 to 5.57 m. All times are America/New_York.

**Decision.** A physically possible stop deserves uncertainty in interpreting stopped delay. Inserting the longest such stop worsened position estimates. We left the published paths, evidence tiers, colors and KPIs unchanged. The results do not identify a missed stop, queue size or cross-sensor vehicle identity. To learn *when* a vehicle actually waits, the next comparison needs an independently timed observation of the interior, including slow, stopped and continuously moving vehicles on the same blocks. Another replay of these endpoints alone cannot supply that evidence.

Reproduce with the checksum-pinned archives. Only aggregates and input digests are published.

~~~sh
node --test dashboard/tests/test_florida_hidden_stops.js dashboard/tests/test_florida_kpi_matches.js
node scripts/audit_florida_hidden_stops.cjs data/frozen/florida \
  data/reconstruction/shape-controls/20261204T043551Z \
  data/reconstruction/fifo-order/20261207T135539Z \
  data/reconstruction/hidden-stops/20261208T020950Z /tmp/florida-hidden-stops.json
~~~

## December 7, 2026 · Can arrival order identify the next car?

A rule that requires cars to arrive in their departure order would discard **at least 6,049 of the 38,025 existing gap matches (15.9%)** across the November 13 peaks. Even on westbound Renaissance Drive to Hattaway Drive, which has no mapped mid-block entrance or exit, the rule would discard at least **106 of 885 morning links** and **395 of 1,615 afternoon links**. The evidence favors keeping order as a diagnostic. Using it to force the next arrival onto a departure would assign identities the sensors cannot establish. [Results by directed block and recording hour](validation/florida-fifo-order.json)

| Recording, Florida local time | Direction | Existing matches | Maximum retained in order | Minimum lost | Local reversals / time-resolved neighboring pairs |
| --- | --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 10,521 | 8,798 | 1,723 (16.4%) | 221 / 5,603 |
| Nov 13, 07:00–09:00 | Westbound | 5,849 | 5,151 | 698 (11.9%) | 78 / 3,581 |
| Nov 13, 16:00–18:00 | Eastbound | 13,588 | 11,481 | 2,107 (15.5%) | 316 / 6,397 |
| Nov 13, 16:00–18:00 | Westbound | 8,067 | 6,546 | 1,521 (18.9%) | 183 / 4,088 |
| Nov 24, 13:16–14:16 | Eastbound | 5,018 | 4,207 | 811 (16.2%) | 159 / 2,994 |
| Nov 24, 13:16–14:16 | Westbound | 2,847 | 2,480 | 367 (12.9%) | 69 / 1,871 |
| Dec 3, 22:35–23:35 | Eastbound | 536 | 514 | 22 (4.1%) | 47 / 883 |
| Dec 3, 22:35–23:35 | Westbound | 500 | 460 | 40 (8.0%) | 31 / 575 |
| Dec 7, 07:55–08:55 | Eastbound | 0 | 0 | — | No resolved pair |
| Dec 7, 07:55–08:55 | Westbound | 0 | 0 | — | No resolved pair |

**Comparison.** Replay the deployed access-screened assignments on each of the six adjacent blocks in each direction. Verify both source hashes, matching time windows, recorded endpoints, one-to-one endpoint use and turn exclusions. The baseline keeps those pairs. The candidate keeps the largest subset whose downstream first-seen times do not reverse the order of upstream last-seen times. Equal times at either sensor are ties. The calculation allows the most favorable ordering of ties. It sorts by departure time and, within a tie, arrival time, then finds the longest nondecreasing subsequence of arrivals. This gives an exact minimum number of deletions from the existing assignments. It does not select replacement cars. Each recording hour is evaluated separately by arrival time, allowing the rule to restart at hourly boundaries. A single ordering across both hours could lose additional pairs.

**Is order preserved even where both vehicles are visible?** At each receiving intersection, follow measured passenger-car tracks in the same direction across two common longitudinal stations, 50 and 20 m upstream of its sensor origin. Require one forward crossing of each station in the same continuous fragment, a consistent passenger-car classification, and a unique qualifying traversal per session and object. Every crossing has a recorded sample on either side. Gaps exceeding 1.5 s on the plotted or receipt clock interrupt a passage. Compare consecutive qualifying cars from the same sensor session whose upstream bracket midpoints are within five seconds. Require the two receipt-time brackets to be separated by at least 0.5 s at **each** station to call a direction of order. Tied upstream midpoints and overlapping or closely spaced brackets remain unresolved.

Across the peaks, the sensors supplied 59,389 qualifying passages and 55,145 nearby comparisons. In 19,669 comparisons the time brackets established order at both stations. Of those, **798 (4.1%) reversed order** over the 30 m section. The other 35,476 nearby comparisons were unresolved. All lanes are pooled, neighboring comparisons can share a vehicle, and the two virtual stations are approximate. These are recorded order reversals within sensor coverage. Their cause, including lane-specific motion and tracking errors, cannot be determined from these observations. The rate does not estimate cross-sensor identity accuracy.

**Where an order constraint costs most.** All 48 peak block-direction-hours lost existing matches. The largest proportional loss was eastbound Palm Springs to Boston from 08:00–09:00, with 576 of 2,017 assignments excluded (28.6%). Westbound Renaissance to Hattaway lost 230 of 840 from 16:00–17:00 (27.4%). A car can be last seen earlier at one position and first seen later at a different position. Side traffic, lane changes, detection coverage, incorrect pairings and clock uncertainty can also affect the order at fragment ends. The comparison identifies conflicts with a proposed constraint, not which particular pairing is wrong.

**Later recordings.** The same rules were used unchanged on November 24, December 3 and a newly pinned December 7 window. The December 7 snapshot and ready reconstruction cover 07:55:39–08:55:39 EST and agree on generation and window. A read-only check of the rolling frame store found actual receipts at all seven sites within that window. The snapshot was sparse. It supplied six qualifying local passages, one temporally unresolved neighboring pair, and zero eligible adjacent gap assignments. That hour provides no estimate of the order rule's performance. The aggregate identifies both archived inputs by SHA-256.

**Decision.** Retain the existing map assignments and evidence tiers. Order alone neither resolves the ambiguous Boston cars nor justifies forcing every departure to match on a continuous curb. A lane-specific ordering study would need synchronized observations of both ends, independently matched vehicles, lane assignments, and a count of missed or turning vehicles. The current recordings cannot yield field precision or recall for this rule.

Reproduce with the pinned local inputs. Only aggregate counts and file digests are published.

```sh
node --test dashboard/tests/test_florida_fifo.js dashboard/tests/test_florida_gate_bins.js
node scripts/audit_florida_fifo.cjs data/frozen/florida \
  data/reconstruction/shape-controls/20261204T043551Z \
  data/reconstruction/fifo-order/20261207T135539Z /tmp/florida-fifo-order.json
```

## December 7, 2026 · How precisely can a proposed handoff time an entry?

Across the two November 13 peaks, **20,501 of 20,670 estimated downstream entries (99.2%) stayed in the same five-minute interval under the existing motion limits. Only 7,848 (38.0%) could be placed in a particular second.** This answers a timing question conditional on pairing the correct vehicle, the plotted clock and the approximate gate position. It gives no field-verified entries or movement counts. [Results for every directed block and recording hour](validation/florida-gate-bins.json)

| Recording (Florida local time) | Direction | Estimated entries inside a gap | Five-minute interval retained | Individual second retained |
| --- | --- | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 5,113 | 5,083 (99.4%) | 2,648 (51.8%) |
| Nov 13, 07:00–09:00 | Westbound | 3,885 | 3,859 (99.3%) | 797 (20.5%) |
| Nov 13, 16:00–18:00 | Eastbound | 7,159 | 7,126 (99.5%) | 3,790 (52.9%) |
| Nov 13, 16:00–18:00 | Westbound | 4,513 | 4,433 (98.2%) | 613 (13.6%) |
| Nov 24, 13:16–14:16 | Eastbound | 3,244 | 3,215 (99.1%) | 1,183 (36.5%) |
| Nov 24, 13:16–14:16 | Westbound | 1,976 | 1,955 (98.9%) | 300 (15.2%) |
| Dec 3, 22:35–23:35 | Eastbound | 306 | 304 (99.3%) | 135 (44.1%) |
| Dec 3, 22:35–23:35 | Westbound | 372 | 371 (99.7%) | 62 (16.7%) |

**Comparison.** The deployed path assigns a timestamp by interpolating between its stored positions. The candidate reports the same time bin only when the recorded anchors and published position bounds support that bin. For an internal bin boundary before the estimated crossing, even the furthest downstream position must still be upstream of the gate. For a boundary after the crossing, even the furthest upstream position must already be past it. A bound that touches the gate leaves the bin unresolved, since a vehicle could dwell there. When the recorded anchors already lie within a bin, all forward paths between them cross in that bin. This alone explains 20,143 of the five-minute results. The motion envelope resolves another 358. An inconclusive outer bound does not prove that a particular alternative time is attainable. [Position range assumptions and directional allowances](florida-gap-position-ranges.md)

**Population and timing.** Replay the original access-screened assignments. Check both input file hashes, both endpoint times and positions against their recorded fragments, one-to-one use, direction and turn exclusions. Include the virtual entry gate 70 m upstream of the receiving sensor only when it lies strictly between the projected anchors. The baseline assigns every such candidate crossing to one wall-clock bin. All six blocks contributed in both directions in each peak hour. Use the same rule without fitting across successive hours and the two later dated samples. Assign each comparison to the recording hour of its downstream anchor. Align bins to clock seconds and five-minute marks, including for recordings starting mid-minute. These are events on proposed gap paths. Observed crossings and KPI network deduplication have different denominators.

**Where uncertainty matters.** On westbound Essex to Renaissance, the rule retained a particular second for just 8 of 1,119 estimated entries from 16:00–17:00 and 9 of 1,081 from 17:00–18:00. Even on that block it retained five-minute placement for 2,156 of the 2,200 afternoon entries. The difference matters for evaluating an indication near a phase change. A signal that stays the same across several possible crossing times can still yield a stable classification. These results alone do not establish arrivals on green.

**Numerical check.** For the peak paths, linear interpolation between stored model samples put 243 crossings just outside the position envelope at the interpolated instant (largest excess 0.452 m). We recovered the continuous model segment from its endpoint positions and derivatives and solved for the gate by bisection. All continuous-curve crossings lay inside the envelope to numerical tolerance. The maximum timestamp shift was below 0.207 s. It changed 52 one-second bins and zero five-minute bins. All 52 bins were already unresolved under the candidate rule. This identifies a sampling effect in the modeled time. It does not measure the vehicle's true crossing time.

**Decision and next evidence.** Keep the timing rule as a research diagnostic. The aggregate supports reporting sensitivity at the time scale used for a KPI. It supplies no new evidence for promoting map identities. Validating field timing now needs an independently timed entry detector or synchronized video at a surveyed gate; validating signal classification also needs a synchronized phase record. Include turning and missed vehicles when collecting identity labels. Repeating this audit on the same paths cannot resolve those questions.

Reproduce the comparison from the Ouster checkout using the locally retained Florida snapshots.

```sh
node --test dashboard/tests/test_florida_gate_bins.js dashboard/tests/test_gap_position_range.js
node scripts/audit_florida_gate_bins.cjs data/frozen/florida \
  data/reconstruction/shape-controls/20261204T043551Z /tmp/florida-gate-bins.json
```

## December 4, 2026 · Can vehicle dimensions corroborate a cross-sensor match?

A tight length-and-width check passed **10,036 of 11,324 proposed peak handoffs (88.6%)**. It also passed **8,790 of 11,324 deliberately impossible handoffs (77.6%)**. In 8,235 comparisons both downstream candidates passed for the same upstream vehicle. Vehicle size has some discrimination in aggregate. Passing this check alone offers little reason to upgrade an individual gray connection. The map keeps the current evidence tiers. [Results for every directed block and hour](validation/florida-shape-controls.json)

| Recording, local time | Direction | Comparisons | Broad size agreement, original / decoy | Tight size agreement, original / decoy |
| --- | --- | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 | Eastbound | 3,099 | 94.3% / 85.7% | 87.1% / 74.6% |
| Nov 13, 07:00–09:00 | Westbound | 1,639 | 93.2% / 81.9% | 87.2% / 72.3% |
| Nov 13, 16:00–18:00 | Eastbound | 4,136 | 97.2% / 91.2% | 91.8% / 82.2% |
| Nov 13, 16:00–18:00 | Westbound | 2,450 | 93.0% / 88.0% | 86.1% / 77.3% |
| Nov 24, 13:16–14:16 | Eastbound | 1,673 | 93.7% / 88.5% | 86.9% / 80.2% |
| Nov 24, 13:16–14:16 | Westbound | 910 | 91.4% / 84.0% | 82.1% / 71.1% |
| Dec 3, 22:35–23:35 | Eastbound | 165 | 99.4% / 97.6% | 95.2% / 89.7% |
| Dec 3, 22:35–23:35 | Westbound | 143 | 97.2% / 90.9% | 95.8% / 85.3% |

**How the control works.** Replay the access-screened production assignments on each retained recording. Use only adjacent gap proposals with both anchors confirmed against the measured track fragments. Exclude co-observations and preserve the deployed turn exclusions and endpoint reservations. Keep each original downstream assignment, then compare it to a second downstream vehicle from the same directed block, upstream/downstream SDK class combination and original pair's mapped-access exposure category. An earlier arrival may be similar in size but cannot follow the later departure.

Each recording hour is evaluated separately. Both ends of the original target gap must lie within minutes 30–50. Both ends of the earlier donor gap must lie within minutes 0–20. Pair by chronological rank within each stratum, sampling equal-sized subsets across each window without replacement or reference to vehicle dimensions. The donor has already arrived at least ten minutes before the target departure on the plotting clock. Require at least five minutes of reversal on the receipt clock as well. These are checks on fixed proposals. The matcher never receives the decoys.

The broad benchmark uses the 1.0 m length and 0.4 m width tolerances already used by one recovery pass. The candidate halves both limits to 0.5 m and 0.2 m. Compare the measured endpoint medians and require at least three samples with positive, finite length and width for each of the three fragments. Both rules use the same denominator. We applied one fixed rule to the successive recording hours and later dates without fitting or tuning.

**Coverage and regressions.** All six blocks contributed in both directions in every hour. Of 13,131 target proposals across the four November 13 windows, 11,324 (86.2%) had a stratum-matched donor. All had sufficient dimensions and receipt ordering. Tightening the check improved the original-minus-decoy pass-rate difference in 42 of 48 peak block-direction-hours, tied in three, and worsened it in three. On westbound Boston Ave → Palm Springs Dr in the second morning hour, the difference fell from 11/65 to 7/65. On eastbound Renaissance Dr → Essex Ave that hour, the broad rule passed 119/137 in each group. The tight rule passed 101 original pairs and **106 decoys**. The later December eastbound aggregate still accepted 148 of 165 impossible controls.

**Interpretation and next evidence.** The original assignments have unknown identities and their existing matching cost can already favor similar lengths. Earlier donors are explicitly wrong as continuations and have no travel-time competition with the target. The table measures how often a dimension check passes under those two conditions. Field precision, recall and the probability that a particular original match is correct remain unknown. To reassess map tiers, the next comparison needs independently reviewed, synchronized upstream and downstream observations spanning actual sensor boundaries, including side entrances, exits and difficult westbound links. Use those labels once on disjoint dated examples, with a denominator that includes missed vehicles for recall. More unlabeled positions or another replay of the same controls cannot supply those identities.

Reproduce the aggregate from the repository root. The last two arguments add the later local recording. The report records both input SHA-256 digests for every replay. Only aggregate results are tracked in Git.

```sh
node --test dashboard/tests/test_florida_shape_controls.js
node scripts/audit_florida_shape_controls.cjs data/frozen/florida /tmp/florida-shape-controls.json \
  data/reconstruction/shape-controls/20261204T043551Z/snapshot.json \
  data/reconstruction/shape-controls/20261204T043551Z/reconstruction.json
```

## December 3, 2026 · Acceleration at the two visible ends of a gap

Giving a gap curve the acceleration measured on each visible flank increased mean position error in every directed block in both November 13 peak samples. The result repeated in a later December 3 evening recording. The live map keeps its deployed curves and evidence tiers. Ambiguous links remain gray. [Aggregate results for all blocks, directions and mask widths](validation/florida-flank-acceleration.json)

The earlier experiments evaluated a physical position range and endpoint speeds as evidence for association. This experiment held the association fixed and asked whether acceleration improves estimates of **where a vehicle was during a gap**, conditional on pairing the correct fragments. [Position ranges](florida-gap-position-ranges.md) · [Endpoint-speed association review](florida-endpoint-speed-review.md)

### Paired errors on measured positions

Times are local to Florida. The November 13 rows use the same 20-minute offset within each two-hour peak recording. December 3 is a later evening transfer check. It is a different date and traffic period. Each count is a distinct sensor, session and local object-ID combination with at least one correctly associated mask containing a hidden measured position.

| Recording window, America/New_York | Direction | Local objects scored | Objects with an eligible alternative | Deployed MAE (m) | Candidate with fallback MAE (m) | 95th percentile of object MAE, deployed → candidate (m) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Nov 13, 07:20–07:40 | Eastbound | 4,165 | 3,067 | 0.707 | 0.733 | 1.457 → 1.519 |
| Nov 13, 07:20–07:40 | Westbound | 1,137 | 716 | 0.666 | 0.686 | 1.474 → 1.496 |
| Nov 13, 16:20–16:40 | Eastbound | 4,109 | 2,857 | 0.641 | 0.663 | 1.412 → 1.436 |
| Nov 13, 16:20–16:40 | Westbound | 1,426 | 893 | 0.541 | 0.565 | 1.111 → 1.191 |
| Dec 3, 20:02–20:22 | Eastbound | 2,246 | 1,691 | 0.732 | 0.766 | 1.555 → 1.621 |
| Dec 3, 20:02–20:22 | Westbound | 1,016 | 690 | 0.624 | 0.648 | 1.402 → 1.473 |

Mean error increased in **36 of 36 block-direction-window comparisons**. The 80 m masks incurred the largest penalty in all six direction-window groups, an additional 0.064–0.081 m on average. In the December evening window the largest block regression was eastbound Plaza Entrance → Palm Springs Dr (+0.047 m). Taking second differences of short, projected position records is sensitive to measurement noise. These results quantify the prediction error and do not separately identify its causes.

### Evaluation design

- The existing replay hid 5, 15, 40 and 80 m from continuous measured tracks at both endpoint sensors of each adjacent directed block. It retained the existing access inventory, direction rules, rival fragments and one-to-one assignment. Neither method received the hidden measurements. Only correct associations with an interior measurement entered the position comparison. The mask uses two views from one sensor, so real cross-sensor identity accuracy remains unknown.
- The baseline used the deployed endpoint-constrained curve, including the existing bounded-acceleration recovery where applicable. The candidate used a fifth-degree Bézier curve anchored to the same two positions and speeds. Each endpoint acceleration was the median slope between pairs of nearby interval speeds. Only positions and times on the visible side entered that estimate.
- The candidate required gaps of 1–12 s and 5–100 m. Flanks used at most 8 intervals within 3 s of the boundary. Each interval had to be at most 1.5 s. At least three interval midpoints were required over a span of at least 1 s, with three pairwise slopes separated by at least 0.5 s. Each endpoint acceleration had to be within ±3 m/s². The derivative control points had to guarantee forward speeds of 0–35 m/s and acceleration within ±6 m/s² throughout the gap. Other trials used the baseline. Both curves used the deployed output timestamps for interpolation to hidden measurement times. The same fixed rules were used in chronological order with no fit to any window.
- We first averaged absolute station error within each gap, then averaged repeated block views of the same fragment and mask. Fragment-mask means contributed equally within a sensor-local object. The table averages these object means and reports their nearest-rank 95th percentile. Directed-block and width results use the same procedure within each stratum. Samples from an intersection or platoon are correlated.
- Checks matched each local report to its source snapshot SHA-256 and checked the November archives against their frozen manifests. The later snapshot contained recorded tracks and plotted frames from all seven sensors. Its immutable local copy and the three per-object replay files stay off GitHub. This comparison uses the existing provisional geometry and recording time basis.

### Reproduction

From the repository root, select a local output directory and replay the three fixed windows.

```sh
out="$(mktemp -d)"
replay() {
  node scripts/validate_uncertain_connections.cjs \
    --snapshot "$1" --from "$2" --baseline v6 --corridor-proxy yes \
    --flank-shape yes --out "$out/$3.json"
}
replay data/frozen/florida/20261113T140000Z/snapshot.json 1200 am
replay data/frozen/florida/20261113T230000Z/snapshot.json 1200 pm
replay data/reconstruction/flank-acceleration/20261204T012228Z-snapshot.json 2400 later
node scripts/summarize_florida_flank_shape.cjs \
  "$out/am.json" "$out/pm.json" "$out/later.json" > "$out/aggregate.json"
node --test dashboard/tests/test_florida_flank_shape.js
```

For the next association study, seek a synchronized, independently reviewed set of same-vehicle and different-vehicle pairs spanning a real boundary, including side-access traffic and the westbound blocks. It would directly test whether the current evidence tiers separate correct and incorrect identities. Another replay of these position masks cannot answer that question. For field position errors inside a blind block, a measured trajectory crossing the blind region is also required.
