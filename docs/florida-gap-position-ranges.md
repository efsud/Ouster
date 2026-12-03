# Florida peak trajectory position ranges

Open the [morning map](http://127.0.0.1:8773/?region=Florida&peak=am) or [afternoon map](http://127.0.0.1:8773/?region=Florida&peak=pm). Choose a direction and an adjacent block under **Inspect adjacent matches**, then select a link. The speed figure zooms to the link and shades its estimated range of positions. The inspector reports the range halfway through the gap. Ambiguous links are dashed gray and higher-evidence links are dashed teal. Each range assumes the selected fragments belong to one vehicle. A vehicle entering or leaving the corridor could invalidate that assumption.

## Method

The recorded endpoints supply times, projected positions and estimated slopes. The existing matcher limits forward speed to 35 m/s and absolute acceleration to 6 m/s². At each time inside a gap, the upper and lower speed limits reachable from both endpoints define piecewise linear envelopes. Integrating them gives bounds on distance travelled and distance remaining. We intersect those bounds using the observed total distance to obtain an outer range of possible corridor positions. The dashboard shades only the selected hypothesis. Its dashed centerline uses the existing endpoint-constrained model.

Measured positions and estimated endpoint slopes can disagree with the model. For gaps spanning 5–100 m and 1–12 s, a local calibration adds up to 1.6 m per side eastbound and 2.5 m westbound. The allowance increases linearly in the first half-second and decreases in the last half-second to preserve both observed anchors. Other gaps show physical bounds alone. These ranges describe positional uncertainty conditional on the association. They do not give a probability of matching a downstream vehicle or establish a verified CTM count.

## November 13 evaluation

We hid 5, 15, 40 or 80 m of station coverage within continuous single-sensor tracks, anonymized both fragments and replayed the mapped-access matcher among competing fragments. Each of the six adjacent blocks contributed the two endpoint sites under its own policy in each direction. Position evaluation used correct local associations with at least one withheld measurement. For calibration and coverage, each source track contributed its largest required allowance over all eligible hidden samples, mask widths and repeated endpoint-site trials. Eligibility can differ across tests.

Calibration used 07:00–07:20 America/New_York on the morning recording. We took the directional 90th percentile of those track maxima and rounded upward to 0.1 m. An exploratory 20-minute window beginning one hour into each peak was used to inspect the unadjusted model. The separate check below used 08:20–08:40 and 17:20–17:40. The event is one day, and the same intersections occur in all windows. Traffic under a different signal plan, clock offset or mounting angle may yield different results.

| Holdout | Eligible local tracks | All hidden samples inside physical bounds | All hidden samples inside adjusted range | Current centerline MAE | Physical midpoint MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| AM eastbound | 3,716 | 710 | 3,373 (90.8%) | 0.68 m | 0.94 m |
| AM westbound | 1,282 | 295 | 1,264 (98.6%) | 0.59 m | 0.86 m |
| PM eastbound | 4,204 | 1,021 | 3,805 (90.5%) | 0.68 m | 0.96 m |
| PM westbound | 1,439 | 457 | 1,425 (99.0%) | 0.57 m | 0.87 m |

Centerline errors are averaged per gap trial over all correctly linked masks with withheld samples, including trials outside the calibrated size range. The midpoint had larger errors in every comparison, so the deployed dashed line keeps the existing shape. Track-level coverage counts a track only if **every** eligible hidden position was inside the range. Wider shading increases coverage and also lowers positional precision.

Replaying the full stored association ledgers produced physical ranges for 16,370 morning and 21,655 afternoon candidate pairs across six blocks in each direction. Of those, 9,665 morning and 14,619 afternoon pairs met the local calibration criteria. The complete aggregate evidence lists each directed block. Cross-sensor identities remain unverified. [Evaluation metrics](validation/florida-position-ranges.json)

## Reproduction

From the repository root, use a local output directory. Snapshot IDs denote the UTC end of each capture.

```sh
out="$(mktemp -d)"
run_range() {
  node scripts/validate_uncertain_connections.cjs \
    --snapshot "data/frozen/florida/$1/snapshot.json" \
    --baseline v6 --corridor-proxy yes --position-range yes \
    --from "$2" --out "$out/$3.json"
}
run_range 20261113T140000Z 0 calibration
run_range 20261113T140000Z 4800 am
run_range 20261113T230000Z 4800 pm
node scripts/summarize_florida_position_ranges.cjs \
  "$out/calibration.json" "$out/am.json" "$out/pm.json" \
  data/reconstruction/corridor-access-peaks-20261203 "$out/aggregate.json"
```

For the next association experiment, test whether a travel-time ranking based on the two endpoint speeds can distinguish competing vehicles better than the existing preference for shorter elapsed time. Check identity precision and recovery separately in both directions. Reserve additional dates for assessment when available.
