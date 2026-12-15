# A five-minute tour of the SR-436 model

**Keep the 217-cell physical CTM.** The shared-lane and graph trials reduced delay error on November 24, 2026. Both increased eastbound count error. We required counts to hold or improve in each direction separately. Neither trial qualified for a December comparison.

The [right-turn speed trial](florida-right-phase-results.md) reduced both full-hour count errors slightly. Delay error rose and the last half hour also lost westbound count accuracy. The linked report includes both maps and the missing-phase check.

The links open on the computer running the Florida dashboard with the saved study files. All times use America/New_York.

## 1. Compare the same traffic

Open the [shared-lane map](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=delay&site=5&bin=0#overview) or the [graph CTM map](http://127.0.0.1:8773/florida-westbound.html?mode=graph&date=nov&dir=westbound&metric=delay&site=4&bin=0#overview). **Westbound CTM** covers both directions. Pick a marker, direction, metric and interval. A positive signed error means the model predicted too much. A blank has no eligible comparison.

| Mean absolute error on November 24 | Timed CTM | [Shared lanes](florida-shared-turn-results.md) | [Graph CTM](florida-graph-ctm-results.md) |
|---|---:|---:|---:|
| Delay over the last 60 m, seconds per vehicle · 109 intervals | 11.346 | 10.711 | 11.051 |
| Eastbound entries per five minutes · 36 intervals | 20.045 | 21.358 | 20.261 |
| Westbound entries per five minutes · 52 intervals | 24.379443 | 24.379443 | 24.379476 |

Each eligible approach interval has equal weight. The shared-lane westbound increase was just 0.000000046 vehicles, too small to see here. Boston westbound and Cranes Roost eastbound supply demand, so their counts cannot test the model.

Open [Palm Springs eastbound at 13:46:39](http://127.0.0.1:8773/florida-westbound.html?mode=shared&date=nov&dir=eastbound&metric=count&site=5&bin=7#errorLedger). The recording shows 125 entries. The trial moved the prediction from 137 to 146 while bringing delay closer to the observed 10.1 seconds. Entries and completed trips can fall in different intervals. **Download 168 comparisons** includes skipped intervals and reasons. [Follow the calculation](florida-delay-count-accounting.md).

## 2. Check the turns and signals

- [Inspect all turns at Renaissance](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=2&bin=0#movements). All seven sites include through, left and right traffic. The fixed November shares give positive flow to 75 of 84 possible movements. Six have zero share. The approach from the south at Renaissance lacks classified movements, leaving three more unknown.
- Compare P2 with P4 at [Plaza](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=0&targetPhase=2&sourcePhase=4#jointSignals) and [Renaissance](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=2&bin=0&targetPhase=2&sourcePhase=4#jointSignals). The phases disagree at both sites. [No replacement qualified](florida-joint-phases.md). Withholding service during gaps can inflate delay.
- [Check observed right turns](http://127.0.0.1:8773/florida-sandbox.html?case=learned&site=1&arm=N&turn=2&event=departure#observed). The model uses the through green for right turns. [70 of 150 qualifying restarts](florida-movement-timing-results.md) coincided with a red through indication. A vehicle can restart before reaching the line. No westbound right turn qualified.

## 3. Keep the timing experiment separate

[Signal coordination](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=W&site=6&metric=delay&period=full#network) compares offline simulations against repeating cycles. The learned plan reduced simulated delay by 0.026 seconds per completed approach but served 2.97 fewer eastbound through vehicles at Boston. [Boston’s side streets](http://127.0.0.1:8773/florida-sandbox.html?case=learned&arm=N&site=6&metric=delay&period=full#service) received no P4 or P8 green in the repeating cycle. Missing delay there does not mean zero waiting. [No plan qualified for use](florida-sandbox-results.md).

## What would make a stronger test?

The existing [recording inventory](florida-ctm-decision.md) identifies no unused full hour with verified signal, demand and gate data. The November 13 peaks lack confirmed synchronized signal coverage. November 24 informed calibration. December 8 and 10 have already been examined.

First confirm the lane and phase diagrams at Plaza and Renaissance, including permitted turns and the south approach. Then reserve a new synchronized hour across all seven sites with controller events, gate locations, independent directional counts, timed 60 m traversals and side-street queues. Freeze the model and scoring rules before opening those observations.
