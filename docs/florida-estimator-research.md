# Florida adjacent-trajectory estimator research log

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
