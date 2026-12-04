# Florida adjacent-trajectory estimator research log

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
