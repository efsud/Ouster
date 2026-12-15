# Hattaway westbound · Missing travel time check

## Question and scope

Could the missing travel time upstream of a short track bring the **mean** over a specified sample into agreement with the timed physical CTM on the final 60 m? This is a necessary condition for agreement on a hypothetical sample. The original full-length observations at Hattaway westbound are ineligible for scoring in every interval. We will keep them that way.

Use November 24 for development. Its preliminary results already informed this diagnostic. Freeze this procedure, the implementation, and the November results before applying it to the separate December 10 recording. December has been examined previously. There is no blind test and no new parameter, simulation, trajectory association or gate selection. Keep the earlier local Plaza adjustment outside this analysis.

## Common sample definition

Use the existing unestimated fragments that crossed the downstream gate 10 m before the signal. Keep the same fragment, clock, and five-minute completion interval across all earlier gates. Distances below refer to **length traveled**, so a 50 m gate supplies a 40 m observation. Use every interval on both dates. The three samples are nested. Report them separately.

1. **At least 40 m** includes full observations and the additional fragments visible from 50 m upstream.
2. **At least 20 m** includes the preceding sample and the additional fragments visible only from 30 m upstream.
3. **All downstream detections** also includes detections with no observed traversal of even the final 20 m. Assign zero measured time to their missing sections only when computing a conservative mathematical lower bound.

The comparison assumes one 60 m crossing per selected downstream detection. Entries from a driveway, changes of identity, different turning patterns, crossing a clock boundary or selective visibility can break that assumption. No deduction establishes that an incomplete fragment actually traveled from the 70 m gate.

## Arithmetic

Take the original free speed v = 17.8816 m/s. Convert each summed delay to total elapsed time by adding the number of observations times the measured length divided by v. Keep negative delays. All masses in this diagnostic are sample counts. The CTM supplies only its five-minute mean D, in seconds per vehicle.

For a shorter length L, the mean missing time needed among its added tracks is

    [N × (D + 60/v) − time on complete 60 m tracks − time on added L m tracks] / number added.

For context, subtract those complete tracks' measured L m time from their measured 60 m time and divide by the number of complete tracks. This gives the actual mean time on the same upstream stretch for the complete group. Neither quantity is a value assigned to an individual.

### Using both observations of a nested group

Write X for elapsed times on the final 40 m among added tracks and Y for the final 20 m among added tracks. Each member of X has a Y time on the very same fragment, no larger than X. Adding their totals counts the overlapping portion twice. Taking the greater sum is a valid lower bound for the union's measured elapsed time. Strengthen this by calculating the bound separately for through, turn and unclassified fragments, using the single movement label already stored per fragment.

We can also use the existing split at ten seconds of delay. Let C be summed delay capped at 10 s **plus free time**. Let E be summed positive delay beyond 10 s, and H the count beyond 10 s. The elapsed-time cutoffs are u = 10 + 20/v and w = 10 + 40/v. Define d = w − u. Within each movement group take the largest of

    sum(X)
    sum(Y)
    C_Y + E_X + d × H_X
    C_X + E_Y − d × H_Y.

For the third expression, keep the time up to u measured on Y. Each X above w supplies at least its excess above w plus d more seconds beyond u. For the fourth, keep the time up to w on X. Y supplies at least its excess above u minus d for every Y above u as a combined lower bound on time beyond w. The terms on either side of each cutoff are disjoint. Sum the maxima across movement groups. This bound need not be sharp. Show the unstratified and movement-only bounds alongside it.

### Tests to report

For each sample, combine its lower bound with the complete 60 m observations, divide by sample size and subtract 60/v to get a delay floor. If the predicted mean falls more than 10⁻⁸ s below the floor, no nonnegative upstream times can reconcile that sample with the CTM. Otherwise report only **not ruled out**. For the larger samples the mean missing time from a single shorter gate may be positive but still too small to include other measured portions.

As a separate sensitivity, compute the total length still missing after taking the longest available stretch on each fragment. If the remaining time budget is positive, divide the missing length by that budget. This is a necessary lower bound on the maximum speed that an assumed common speed limit would have to allow. It is not a speed measurement. Compare the delay floor if those missing metres require at least their free travel time. The reference speed is a modeling convention. Do not use it to disqualify observed faster crossings or to claim a physical contradiction.

Report the first six intervals, the last six and the hour. Preserve every missing or excluded comparison. Verify archive hashes, nested counts, elapsed-time consistency, original direction and time alignment. Use synthetic cases with known partial durations and independent arithmetic on the archived summaries. Keep all inputs and per-interval outputs local.
