# SR-436 graph CTM pilot · protocol

## Can sorting inside a lane group reduce delay error?

The timed CTM moves all classes on a shared approach in proportion to their current stocks. During a green through phase some drivers may pass a queue for a different movement. The pilot tests limited redistribution of **already accepted flow** among vehicles sharing the same upstream and downstream cells. It cannot increase the total accepted flux across the link at that step. It leaves the entry gate, stop line, signal, routing weights, supply and capacity rules unchanged. Sorting changes composition. That may affect later discharge, queues and counts, which still need to pass all checks.

This is a small experimental graph neural network (GNN) coupled to the existing cell transmission model. It has its own architecture and masks. It does not implement the DeepCTM paper or recover individual vehicle identities. The hypothesis about lane use has no field verification.

## Graph and inputs

The timed network has 217 physical cells in both directions and on side approaches. The graph has 220 directed cell-to-cell neighbor pairs after combining positive routes with the same endpoints. Ignore reservoir and exit stubs in message passing. Retain the original per-movement edges for the CTM transfers. There are 16 adjustable internal links on eight approaches, two per approach. The other links provide context or carry the original flows.

| Approach direction | Eligible internal links by site |
|---|---|
| Eastbound | Cranes Roost, Hattaway Dr, Renaissance Dr, Plaza Entrance, Palm Springs Dr |
| Westbound | Hattaway Dr, Essex Ave, Plaza Entrance |

Both endpoints must be consecutive cells of the same multi-lane shared group inside the 60 m measurement zone. Exclude external transfers, diverges, merges, separate turn pockets, gate crossings and signal-controlled edges. At each second require both green and red among the modeled movements with positive shares. Missing, yellow, all-green and all-red conditions leave the allocation unchanged. The 600-second warm-up uses no learned change. All cell lengths, capacities, speed and wave bounds, destination fractions, supplied demands and the one-second clock are fixed. No treatment from the [shared-lane discharge experiment](florida-shared-turn-results.md) is applied.

For each endpoint i, compute four features before any vehicle moves.

- Centered occupancy $z_i = 2 n_i / K_i - 1$, where $K_i$ is physical storage.
- Mean $z$ of distinct incoming neighbors, using own $z_i$ when there are none.
- Mean $z$ of distinct outgoing neighbors, with the same fallback.
- Balance $g_i = (n_{green}-n_{red})/n_i$ using only the group's own classes. Use zero at empty cells.

Storage gives the feature scale. No per-site weights, fitted normalization, observed evaluation errors, future measurements or sensor identifiers enter the graph. An incoming occupancy message and an outgoing occupancy message have different shared coefficients. Each endpoint’s hidden state uses the same weights.

$$
h_i = \tanh(w_0 z_i + w_1 \bar z_{in,i} + w_2 \bar z_{out,i} + w_3 g_i)
$$

$$
\rho_{ij} = 0.25\,\mathrm{clip}\left(w_4 + w_5 (h_i+h_j)/2,0,1\right)
$$

For accepted class flow $f_m$, define its available room $a_m = \max(0, v_i n_{im} / \Delta x_i - f_m)$ over one second. From the red classes take a total of

$$
\delta = \rho_{ij}\min\left(\sum_{m \in R} f_m,\sum_{m \in G} a_m\right).
$$

Decrease red flows in proportion to their original accepted flow and increase green flows in proportion to their available room. If either total is zero, keep the original allocation. The model can shift at most one quarter of the smaller total. This bound is an experimental assumption. The movements designated red may still progress **within** their approach. No vehicle can cross the stop on a red, yellow or unknown indication. Transfer the adjusted class mass, tagged stock and its first time moment together. Six zero weights must reproduce the timed baseline.

## Fitting and locked checks

Use only November 24, 2026 in America/New_York. A bin is five minutes measured from 13:16:39.120. Carry state continuously across the three blocks. The original physical calibration and side demands used information from the full hour. These are chronological diagnostics conditional on the archived exogenous inputs. The last block cannot be claimed as an independent test of the originally calibrated CTM.

| Bins | Purpose | Permitted action |
|---|---|---|
| 1–4 | Training | Fit six shared weights using the eligible 35 delay pairs, 12 eastbound counts and 15 westbound counts |
| 5–6 | Development validation | Check the single fixed choice using 17 delay pairs, six eastbound counts and nine westbound counts |
| 7–12 | Final diagnostic | Continue the unchanged fitted rule once, even after a rejection, to measure the tradeoff |

Use the same eligible gate pairs as the timed CTM for all model comparisons. For training only, let $d,e,b$ be the pooled delay, eastbound count and westbound count mean absolute errors (MAEs). Divide each by its timed CTM training MAE, then subtract one. Call the resulting dimensionless changes $D,E,B$. Require finite positive reference errors. Minimize the fixed objective

$$
J = D + 4\max(0,E)+4\max(0,B)+0.001\sum_k w_k^2.
$$

Use deterministic central differences in each coordinate. Start with weights [0.20, 0.25, −0.25, −0.25, 0.25, 0.40]. At each of eight iterations take two training evaluations per coordinate with offsets ±0.02, using the actual difference of the clipped coordinates as denominator. Keep each weight in [−1.5, 1.5]. Step opposite the gradient, dividing it by its Euclidean norm, with step size $0.15 / \sqrt{j}$ for iteration $j=1,\ldots,8$. Stop early only for gradient norm below 10⁻¹⁰. Abort fitting on support change, conservation failure or invalid values. At most 105 training evaluations, comprising 96 probes and nine centers. Only centers may be selected.

Choose the training center with lowest pooled delay MAE among those passing all accuracy and support rules. If none qualifies, retain the physical CTM and show only the lowest-objective training center as a rejected diagnostic. Break exact ties by earlier iteration. Freeze the choice and the entire training state fingerprint before evaluating later bins. Do not reselect or refit using validation or later results.

## What qualifies

- Lower pooled delay MAE by more than 10⁻⁸ and no increase above 10⁻⁸ in either directional count MAE. Use the same numerical tolerance and original scoring policy in every block and the whole hour. No extra or lost pairs. Never give prediction credit to the two arterial demand inputs.
- Equal initial stocks, arrival totals, clocks and movement weights. Verify stock bounds, capacity, supply, green-only service, separately conserved movement transfer, and conserved mass including exterior demand reservoirs within 10⁻⁶ vehicle. Verify tag counts and time moments, side queues, pending demand and movement exposure. Changing future imposed inputs must not change earlier state.
- Separately compare against last-observation persistence. Use the immediately preceding eligible observation on the same direction, site and metric. Never bridge a gap. Report the common sample size and all three MAEs for that subset, preserving the main score on its original support.
- The short and correlated training window can show software feasibility. It cannot establish generalization. No December evaluation, controller changes or model promotion from this hour. Retain private observations, parameters and run packets locally.
