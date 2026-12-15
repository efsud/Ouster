# Could changing the order of simulated traffic fix Plaza westbound delay?

**No.** On the eight scored November 24 intervals, the timed CTM has a mean absolute delay error of 3.122 s/vehicle. Even giving the model every advantage in assigning travel durations to its existing completed flow leaves at least **2.947 s/vehicle**. At most 5.61% of this error can be removed by changing that accounting alone. This limit holds for these fixed one-second gate flows, completion times and eligibility criteria.

[Inspect the arrival timing on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&site=4&metric=delay&bin=4#plazaTiming) · [When the signal reports stopped](florida-plaza-recovery.md) · [Effect of excluded intervals](florida-plaza-missing-delay.md)

## A deliberately favorable test

The model moves fractions of a vehicle through each of three 20 m cells between the 70 m and 10 m gates. When some traffic advances, it carries the same fraction of the time accumulated by that movement. This proportional accounting allows earlier and later arrivals to mix. Could that explain the disagreement with the recording?

Keep the one-second entry flow and the one-second completed flow that carries measured time in the simulation. Traffic already in the segment when measurement began has no entry time in this hour and stays outside those completions. Also keep every actual phase, cell, transfer, count, density and queue from the timed replay. For this diagnostic only, redistribute **time accounting** among the fixed amounts of modeled traffic. No individual observed vehicle or identity is assigned.

- **First in, first out** (FIFO) credits each completion to the earliest remaining entry, pooling the movements. It is a sensitivity check. Separate turn phases can allow real vehicles to leave out of order.
- **Independent interval limit** gives each interval its most favorable allocation separately. These allocations may be incompatible with each other.
- **Joint limit** requires one allocation across the entire hour. We allow any order, even across movements, as long as no completion predates its entry plus the three model updates needed to cross the cells. This freedom can only make the best possible result more favorable than enforcing all turning and queue rules. The calculation uses recorded outcomes to establish a limit. It cannot be used for prediction.

| Period · America/New_York | Scored intervals | Timed CTM | FIFO check | Independent limit | Joint minimum | Joint maximum |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 13:16:39–13:46:39 | 4 | 3.4003 | 3.3985 | 3.3234 | 3.3864 | 3.4043 |
| 13:46:39–14:16:39 | 4 | 2.8444 | 2.7468 | 2.3342 | 2.5077 | 2.9167 |
| Whole hour | 8 | 3.1223 | 3.0726 | 2.8288 | 2.9472 | 3.1605 |

All entries are MAE in seconds per vehicle. The half-hour limits separately optimize the specified half while preserving all flows for the full hour. The recorded timing was already reviewed. This is an exploratory calculation on November alone. The existing empirical correction achieved 1.585 on the eight intervals used to fit it. That adjustment changes the predicted mean directly. It falls outside what redistributing the same simulated travel time can explain.

## Where timing alone falls short

Each row below uses the completion interval and reports **mean delay**, in seconds per vehicle. The range applies when optimizing that interval alone. Rounding is for display.

| Five minutes starting | Measured | Timed CTM | Possible range | Interpretation |
| --- | ---: | ---: | ---: | --- |
| 13:31:39 | 6.189 | 2.220 | 2.199 to 2.480 | Even the slowest allocation still misses at least 3.709 seconds. |
| 13:41:39 | 3.862 | 9.770 | 9.762 to 9.780 | The overestimate overlaps the missing Plaza phase reports. |
| 13:51:39 | 7.798 | 4.399 | 4.133 to 4.606 | FIFO gives 4.201 here and worsens the discrepancy. |
| 14:06:39 | 3.507 | 0.967 | 0.961 to 2.328 | Even the widest interval misses the measured mean. |

Seven scored intervals are below the recorded mean in every allocation. One is above in every allocation. The other four intervals remain excluded for visibility. The discrepancy could arise from arrival timing, service, turning flows, signal gaps or which trajectories were observable. The test cannot single out a cause. No model or score was replaced.

## How the bound works

For an entry at second s and a completion at t, credit the assigned amount with t − s seconds per vehicle. At the chosen step size, the first permissible completion is t = s + 3. The free travel reference remains 60 / 17.8816 seconds. Keep fractional units. The archived hour contains 1,416.920 entries with measured time, 1,415.759 completions carrying that time and 1.161 units still inside at the end. Unfinished traffic has a separate destination and contributes no completed delay.

For any set of weights on the twelve completion intervals, the weighted sum of exit timestamps is fixed. To minimize weighted elapsed time, maximize the weighted entry timestamps. Process entries from latest to earliest. Offer each entry to the highest-weight remaining completion it can reach, allowing unfinished traffic a weight of zero. If a lower-weight assignment were preferred, swap it with an earlier entry occupying that higher-weight slot. The earlier entry can reach every slot the later one can reach. Repeating this exchange gives an optimum. Negating all weights gives the opposite limit.

First find the minimum and maximum for each interval. For this recording the measured delay is strictly outside every scored interval's limits. The sign of each residual is therefore fixed. For the joint minimum, weight each interval by that sign divided by its completed volume. Give unscored intervals zero weight while still satisfying their timed flows. This minimizes the sum of absolute errors. If a measured value falls within the limits, that reduction to a linear objective would require additional work and the script stops.

## Independent checks

The [tests](../dashboard/tests/test_plaza_tag_bounds.py) use a separate upper bound on entry timestamps at each priority level. Count how much flow could have entered at or after each second and still reached the required exits. This can never exceed the remaining qualifying exit capacity or the amount available from later entries plus that second's inflow. Summing these upper bounds gives a certificate independent of the assignment algorithm. It matched the attained values for all 24 interval endpoints and six joint limits. The tests also check 500 random examples, a small linear program, fractional units, minimum traversal time, actual cell lengths and conservation of time including unfinished traffic.

With the existing private November aggregates, run the following checks.

```sh
python -B scripts/sr436_plaza_tag_bounds.py
python -B -m unittest dashboard.tests.test_plaza_tag_bounds
```

The script verifies the source hashes, reads the archived timed replay and saves the aggregate limits locally. It does not advance the traffic simulator, read frames, modify signal phases or generate reconstructed trajectories.
