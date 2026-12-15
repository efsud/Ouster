# Can through traffic pass a queue of left turns on SR-436?

**Keep the timed physical CTM.** In the November 24 calibration replay, the trial reduced average delay error by 0.635 seconds per vehicle. Eastbound five-minute count error increased by 1.313 vehicles. The same observation pairs qualified in both runs. The counts failed the [predeclared test](florida-shared-turn-protocol.md), so the trial stopped before December.

[Eastbound delay map](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=delay&site=5&bin=0#overview) · [Westbound delay map](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=westbound&metric=delay&site=4&bin=0#overview) · [Eastbound count map](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=count&site=4&bin=0#overview)

## A five-minute error hidden by the hourly total

Plaza Entrance eastbound changed by only +0.516 modeled entries over the hour. More traffic crossed the entry gate during the first five minutes after the midpoint and less during the next five minutes. That changed how closely the CTM followed the recording.

| Interval start in New York | Recorded entries | Timed CTM | Shared-lane trial | Signed error before → trial |
|---|---:|---:|---:|---:|
| [13:46:39](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=count&site=4&bin=7#overview) | 151 | 149.294 | 166.444 | −1.706 → +15.444 |
| [13:51:39](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=count&site=4&bin=8#overview) | 126 | 129.741 | 113.320 | +3.741 → −12.680 |

These are aggregate fluxes. A fractional CTM entry represents modeled vehicle mass. This calculation cannot identify which individual vehicles arrived earlier.

## What changed in the solver

The timed model divides sending capacity in proportion to the through, left and right stock in each stop cell. A red left turn can leave much of the sending capacity idle when several lanes share a cell. The trial lets green traffic use some of this capacity while reserving one lane for the waiting left turn. It requires positive through and left stock in that same multilane stop cell, a known green through signal and a distinct known red left signal. No phase was added, shifted or inferred. Downstream receiving capacity still limits actual transfers. A higher sending offer need not result in more served traffic.

The trial changed offers on 5,826 approach-seconds across the arterial and zero side-street approach-seconds. The amount of unused capacity depends on the model’s lane assignments and signal mapping. Lane use, yielding and permitted turns need independent evidence. See [movement and phase coverage](florida-movement-coverage.md). No treatment applied during the 600-second warm-up.

## Which checks passed?

Each number is the mean absolute error for paired five-minute observations, timed CTM → trial. Counts use vehicles per five minutes. Delay uses seconds per vehicle for the final 60 m. Each eligible direction, intersection and interval contributes one observation. The pooled delay error describes local approach delays across the corridor. It does not measure an end-to-end journey.

| Window | Pooled delay | Eastbound count | Westbound count | Outcome |
|---|---:|---:|---:|---|
| First 30 min | 11.060 → 10.771 | 24.725 → 24.541 | 26.887 → 26.887 | Passed |
| Last 30 min | 11.606 → 10.656 | 15.366 → 18.175 | 22.230 → 22.230 | Failed |
| Full hour | 11.346 → 10.711 | 20.045 → 21.358 | 24.379 → 24.379 | Failed |

The westbound count change is negligible on a traffic scale. Its full-hour increase of 4.59 × 10⁻⁸ vehicles exceeds the fixed 10⁻⁸ numerical tolerance. The eastbound increase alone would have rejected the trial. Eligible counts remained at 36 eastbound and 52 westbound observations. Delay retained all 109 pairs. Eastbound delay error fell from 13.618 to 12.173 over 48 pairs. Westbound delay error rose from 9.558 to 9.561 over 61 pairs.

## All seven intersections

An em dash means the original observation and simulation checks left no paired score. Boston westbound and Cranes Roost eastbound supply demand. Their count data cannot earn prediction credit. The map provides exclusion reasons for every interval, including low track visibility at Hattaway westbound.

| Intersection | EB count | WB count | EB delay | WB delay |
|---|---:|---:|---:|---:|
| Cranes Roost | Input | 38.28 → 38.28 | 26.89 → 24.49 | 10.36 → 10.36 |
| Hattaway Dr | 24.44 → 24.23 | — | 7.31 → 6.36 | — |
| Renaissance Dr | — | 17.43 → 17.43 | — | 1.76 → 1.76 |
| Essex Ave | — | 19.57 → 19.57 | — | 5.91 → 5.92 |
| Plaza Entrance | 16.77 → 19.71 | 31.55 → 31.55 | 5.85 → 6.36 | 3.12 → 3.12 |
| Palm Springs Dr | 18.92 → 20.14 | 15.13 → 15.13 | 14.42 → 11.48 | 17.40 → 17.40 |
| Boston Ave | — | Input | — | 16.57 → 16.57 |

## Side streets and limits

Both simulations produced **170.27 s/vehicle** for completed side-street trips and **52.97 m** of mean congested through-path length over the last 60 m on 13 modeled approaches. The completed-trip delay omits substantial unmet demand. Modeled side-street traffic still waiting outside rose from 93.65 vehicles at the start of the hour to 876.04 at the end in both runs. The model spreads classified side-street arrivals evenly and withholds service on unknown phases. These large simulated backlogs need investigation before optimizing signal timing. They are not measured queues. Renaissance south is omitted for lack of a usable split.

The baseline matched the previously archived timed model across all 217 cell densities and eligible gate observations. The largest mass imbalance including external queues was below 3.1 × 10⁻⁹ vehicles in either run. Controls and treatment used the same arrivals and signal history. Software checks do not validate the geometry or signal plans in the field. November was used for the existing calibration. The second half was a chronological check of this fixed rule with no model reset. Independent validation still requires fresh data.

## Reproduce the map locally

After the [three sealed stages](florida-shared-turn-protocol.md), run the following in the repository with the local inputs.

```sh
node scripts/sr436_shared_export.cjs
node --test dashboard/tests/test_shared_turn*.js
python -m unittest dashboard.tests.test_shared_turn dashboard.tests.test_shared_turn_map
```

Select **Westbound CTM → What changed → Shared lanes**. Choose the direction, site and interval. The cell density selector switches between timed and trial states. The top CSV has 168 site-direction-interval records, including masked observations and signed errors for eligible pairs. The turns export under **Trial turns and side streets** contains 972 modeled movement records across 27 approaches. Repeated offers can include the same waiting mass at consecutive seconds. External waiting, queue extent, movement service and missing-phase exposure are separate quantities. Keep both exports local.
