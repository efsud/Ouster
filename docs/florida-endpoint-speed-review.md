# Florida peak endpoint-speed review

Three previously ambiguous links qualified for higher evidence on November 13. All three are eastbound from Cranes Roost to Hattaway Dr in the morning. Select **Promoted by endpoint speeds** under **Inspect adjacent matches** to isolate these links. Click the teal block count and choose a recorded link to see its observed endpoint speeds, elapsed and speed-implied travel times, and margins over competing fragments. The two peaks and both directions retain their other review filters. [Morning promotions](http://127.0.0.1:8773/?region=Florida&peak=am&review=speed) · [Afternoon promotions](http://127.0.0.1:8773/?region=Florida&peak=pm&review=speed)

## What changed

The experiment evaluated 33,776 previously ambiguous pairs across twelve directed blocks and two full peak windows. It tested two uses of endpoint speed. First we reranked feasible pairs with the new score and re-solved the one-to-one assignment on withheld tracks. This increased wrong associations in each peak and direction. The dashboard therefore uses the established assignment. Second, we tested whether the speed score can corroborate an already selected pair.

Each speed is a median of adjacent recorded along-corridor position differences divided by elapsed time, oriented in the travel direction. The flanks span at most three seconds and eight continuous intervals with each interval at most 1.5 seconds. A promotion requires at least three intervals spanning 1.2 seconds on each flank, a median absolute speed deviation of at most 1.5 m/s, and endpoint speeds of at least 3 m/s. Using position and time alone avoids using an SDK speed of uncertain convention. It also means this check shares measurements with the existing matcher.

The predicted travel time is distance divided by the mean of the endpoint speeds (a 0.1 m/s floor defines scores for nearly stationary competitors). The speed score sums absolute travel-time disagreement divided by a time scale and absolute endpoint speed difference divided by 3 m/s. The time scale is 12% of predicted travel time, bounded to 0.5–2 seconds. Lower scores indicate better agreement.

An existing ambiguous link must pass all of the following checks.

- Both ends have the same object class and compatible available dimensions (differences at most 1 m in length and 0.4 m in width). The existing fit cost is at most 2, with a nonnegative original rival margin wherever a rival exists.
- The projected gap is clear of mapped openings under the existing 18 m allowance. The Palm Springs–Boston eastbound raw-access review retains its veto. Screened possible turns stay excluded.
- The gap lasts 1.5–12 seconds. The endpoint speeds differ by at most 2.5 m/s and the travel-time discrepancy is at most the larger of 0.6 seconds and 12% of elapsed time.
- Compare against every originally feasible candidate sharing either endpoint, including candidates claimed by another pair or admitted by the bounded-acceleration pass. At least one rival must exist. Every competing edge must score at least one unit worse at each of three common downstream time shifts of −0.5, 0 and +0.5 seconds. These probes use the original candidate graph. They do not measure or calibrate sensor clocks.
- Require empirical support for this recording, direction and adjacent block. The directional masked test needs at least 30 distinct qualifying departures, at least 95% correct and a lower 95% Wilson bound of at least 90%. The directed block also needs at least 12 distinct qualifying departures and at least 90% correct. These are operational thresholds chosen for this review. The capture-specific policy checks the snapshot checksum before applying a promotion.

## Evaluation

The primary test used 08:00–09:00 and 17:00–18:00 America/New_York on November 13. An early-morning 20-minute run exercised the pipeline separately. None of the primary test windows was used to fit a weight for this experiment. The publications from earlier iterations used some of these same windows. A new date and independent cross-sensor identities would provide a stronger test.

We hid intervals of 5, 15, 40 and 80 m inside continuous tracks at both endpoint sites for each directed block, anonymized the fragments and tested the matcher among competing objects. A directional speed-test case counts each original departure once across masks and adjacent-block replays. A departure counts as wrong if any qualifying assignment for it was wrong. Reranking totals below count repeated mask trials. Traffic is correlated and the Wilson bound is a screening statistic.

| Peak and direction | Correct distinct speed-test departures | Lower bound | Wrong pairs, original → speed rerank | Ambiguous field pairs reviewed | New higher-evidence pairs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Morning eastbound | 87 / 89 | 92.2% | 12,150 → 12,690 | 9,918 | 3 |
| Morning westbound | 10 / 12 | 55.2% | 5,662 → 5,910 | 4,683 | 0 |
| Afternoon eastbound | 98 / 103 | 89.1% | 16,633 → 16,822 | 12,495 | 0 |
| Afternoon westbound | 5 / 11 | 21.3% | 11,290 → 11,628 | 6,680 | 0 |

For Cranes Roost → Hattaway Dr, 30 of 30 qualifying morning proxy departures matched their recorded continuation. All three field promotions had a competing departure for the same arrival. Palm Springs → Boston remained ambiguous for all 3,977 morning and 3,855 afternoon pairs. Nine morning westbound, ten afternoon eastbound and six afternoon westbound field pairs passed the individual speed checks but lacked the required holdout support. The speed bands, competitor margins and provisional geometry cannot verify identity in the unobserved gap. These pairs remain excluded from verified CTM counts. [Aggregate results by block](validation/florida-endpoint-speed-review.json)

## Reproduce locally

From the repository root, run the three disjoint proxy windows for each peak. The audit checks both frozen file hashes, the original pair ledger, the co-observed pairs and the Palm Springs raw-access review. A final optional path on the audit command writes the individual promoted timestamps and speeds locally.

```sh
out="$(mktemp -d)"
for peak in am pm; do
  case "$peak" in am) capture=20261113T140000Z ;; pm) capture=20261113T230000Z ;; esac
  for start in 3600 4800 6000; do
    node scripts/validate_uncertain_connections.cjs \
      --snapshot "data/frozen/florida/$capture/snapshot.json" \
      --baseline v6 --corridor-proxy yes --endpoint-speed yes \
      --from "$start" --out "$out/$peak-$start.json"
  done
done
node scripts/audit_florida_endpoint_speeds.cjs data/frozen/florida data/reconstruction \
  "$out" "$out/aggregate.json" "$out/support.json" "$out/individual.json"
```
