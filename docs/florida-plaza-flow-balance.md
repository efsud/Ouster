# Why the simulated queue rarely reached the upstream Plaza cell

[Inspect 13:31:39 on the map](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4&cellId=133#overview) · [Observed and modeled time in the three cells](florida-plaza-cells.md)

**The timed CTM places 93.1% of its time above the free-flow transfer reference in the final 20 m.** This is a property of the simulation on November 24. The recording independently shows much more time in the middle cell than the CTM allows, even for the subset of complete paths alone.

## Why one interval matters

From 13:31:39 to 13:36:39 in New York, the final modeled cell held at most 6.058 vehicles across five shared lanes. Its assumed storage was 14.5. Even at maximum occupancy it could still receive **2.468 vehicles per second**. The largest possible offer from the middle cell during the same five minutes was only **1.917 vehicles per second**. Those bounds need not occur simultaneously. The downstream cell always had room for what the middle cell offered. The simulated queue could not constrain the middle cell in this period.

The model therefore spent 106.84 vehicle-seconds in the middle cell, all consistent with free-flow transfer. Observed groups known to fit entirely in those five minutes spent 201.81 vehicle-seconds there. Including the provable portions of groups crossing the start gives a lower bound of 279.14. A delivery correction overlapped this interval. At 13:51:39, with no logged clock flag, the model did impede the middle cell. It still accumulated only 158.97 vehicle-seconds there against at least 325.07 from the recorded sample.

A queue concentrated in one or two actual lanes could behave differently from the five shared lanes assumed by the model. Entry timing, lane use, movement assignments, observation coverage and the location of the gates are still uncertain. This accounting identifies a mechanism in the model. It cannot establish the physical lane allocation at Plaza.

## Where the simulated time goes

For the full hour, all time columns are vehicle-seconds. “Unsent” converts the difference between potential transfer after applying capacity and actual transfer to the same time units. The reference column uses all material leaving a cell, including traffic present at the start.

| Cell upstream | Total time | Free-flow transfer reference | Capacity contribution | Unsent contribution | Total above reference |
| --- | ---: | ---: | ---: | ---: | ---: |
| 70 to 50 m | 1,584.50 | 1,583.94 | 0.00 | 0.56 | 0.56 |
| 50 to 30 m | 1,869.78 | 1,591.26 | 111.23 | 167.29 | 278.52 |
| 30 to 10 m | 5,391.42 | 1,607.46 | 1,347.25 | 2,436.71 | 3,783.96 |

For the two internal transfers, the unsent portion is caused by insufficient modeled receiving supply. At the signal it also includes movement restrictions, unavailable phase indications, any tested service ramp and downstream receiving limits. The capacity contribution is assigned first, following the simulation equations. The columns need not equal the effects of changing those parameters separately. The last two contributions sum to 4,063.04 vehicle-seconds across the three cells.

In the assumed-green case, time above reference in the three cells was 0.56, 278.47 and 3,164.05. Extending the assumed indication barely affected the middle cell. Under the longer release ramp the middle cell rose to 345.19, but the last cell also rose to 4,024.41. The existing model selection and all original observations remain unchanged.

## The identity

Take a one-second update. For each cell let N be the starting stock, F the actual outgoing flow, Q the one-second capacity and a the forward speed divided by cell length. Here a = 17.8816 / 20 = 0.89408. The potential transfer is S = min(aN, Q). Then

    N = F/a + (N − S/a) + (S − F)/a.

Summing over the interval partitions time in the cell exactly. The second term equals max(0, N − Q/a). The third term is zero whenever the entire potential transfer is accepted. The completed-traversal delay KPI uses a different population and different time boundaries. It follows only traffic with recorded entry time in the simulated hour and credits delay to completion intervals. These occupancy contributions never replace it.

## How the three inventories were recovered

The saved one-second balance contains upstream inflow, downstream service and starting stock in the final cell. The five-minute archive gives integrated stock for each cell. No new demand, phase, gate or matched trajectory is required.

1. For n one-second intervals, let e and y denote the boundary inflow and service. Write A for the summed vehicle-seconds in all three cells. The opening stock is `[A − Σ (n − 1 − t)(e[t] − y[t])] / n`, with t starting at zero.
2. Accumulate inflow minus service. Subtract the known final-cell stock at each second to get H, the joint stock of the first two cells.
3. Write U for the upstream stock. The middle cell holds H − U. With storage K and backward-wave speed divided by length b, the first internal transfer is `min(aU, Q, b(K − H + U))`. The next upstream stock equals U plus inflow minus that transfer. For fixed H the update is nondecreasing in U, with slopes 1 − a, 1 and 1 − b. Since the sum includes the opening stock itself, the upstream time integral is strictly increasing in the opening value. The saved upstream time determines that value uniquely by bisection.
4. Starting from the inferred split, independently advance the three local balances using the stored boundary transfers. Require every stock, sending and receiving limit, integrated time and final-cell observation to agree. Repeat separately in each five-minute window. The twelve reconstructions must join at their boundaries and agree with the reconstruction using the full hour.

The two calculations agreed to within 1.3 × 10⁻¹¹ vehicle equivalents for every stock in the five archived cases. Synthetic tests include 125 independently generated examples and rejection of impossible inputs. The calculation uses local simulation summaries only and does not recalibrate the CTM.

```sh
python -B scripts/sr436_plaza_flow_balance.py
python -B -m unittest dashboard.tests.test_plaza_flow_balance
```
