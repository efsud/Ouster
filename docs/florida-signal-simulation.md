# Florida SR-436 signal timing study

Open the fourth item in the Florida sidebar, **Signal timing study**. The opening example delays Boston Avenue’s cycle by 10 seconds and transfers 5 seconds of side-street green to the arterial. Change one or several sites and select **Compare schedules**. **Clear edits** followed by **Compare schedules** compares four identical plans. [Open the local dashboard](http://127.0.0.1:8773/florida-simulation.html)

## Comparing the four scenarios

The fixed baseline repeats one recorded cycle at each site. Offset only rotates that cycle against a common clock, green split only transfers seconds between two green intervals, and both applies the transfer and rotation. The page shows absolute results and differences from the fixed baseline. Percentage differences are percentage points. A separate replay uses the archived sequence throughout the hour and measures the effect of replacing variable cycles with a repeating plan.

The browser runs a deterministic one-second cell transmission model in a Web Worker. Each run first uses the same repeating, unedited schedules and first five-minute demand rates for 600 seconds, starting empty. This produces a common initial stock, including demand still waiting outside. The measured hour starts at second zero. Offset and green split edits take effect then. A change can transiently truncate or extend the first interval when the clock shifts at the start of the experiment. No signal controller is connected.

## Two local recording windows

| Recording, America/New_York | Arterial input | Side-street input |
| --- | --- | --- |
| November 24, 2026, 13:16:39–14:16:39 | Frozen receipt-timed phase polls and matched-trajectory KPI export, all seven sites | Completed tracks classified by origin, destination and turn in the archived snapshot |
| December 8, 2026, 18:12:32–19:12:32 | A separate recording with the same type of KPI export and contemporaneous polls | Same classification, computed for this hour |

The second window checks the simulation on a different date. It has its own measured demand and representative cycles. At Cranes Roost a session change falls inside that hour. The exporter requires non-overlapping sessions and leaves the interval across the change unknown. Both compact inputs are stored locally. The raw BlueCity payloads, trajectory identifiers and session identifiers stay out of the simulation export.

West-to-east order is Cranes Roost, Hattaway Drive, Renaissance Drive, Essex Avenue, Plaza Entrance, Palm Springs Drive and Boston Avenue. The November replay assigns eastbound and westbound through movements provisionally at five sites. At Renaissance and Plaza, phases 6 eastbound and 2 westbound are assumptions. The input table lists the assignment, coverage and poll count for each approach in the selected hour. Sampled indications and inferred movement labels have separate provenance.

## Signals and the editable cycle

The exporter uses initialized polls. It requires a recognized state with a phase timestamp no more than 180 seconds old. It bridges at most ten seconds within a session. When a state changes it requires the reported change time to locate the transition within the poll interval. Unknown, yellow and red states admit no vehicles. The replay keeps unknown seconds visible in the timing data. Treating these as closed can bias modeled delay upward.

A candidate cycle spans successive observed green onsets of the same arterial reference phase. Candidate length is 40–360 s. Selection favors representation of active phases, a usable transfer interval, known through states, cycle length near the median, and green fractions near their hourly values. The model retains the chosen cycle’s original clock anchor, eight-channel state order, and phase overlap. Repetition yields different cycle lengths by site. The [phase budget comparison](florida-phase-budget.md) identifies every channel gaining or losing green and each change in the duration of missing indications.

A positive displayed offset starts the plan later. A positive transfer adds seconds to one arterial green interval and removes the same number from one side-street interval. An edit preserves every reported yellow and fully observed all-red duration. Missing phase indications prevent confirmation of all clearances. The selected donor interval retains at least 15 seconds when shortened. This floor is an explicit planning assumption for pedestrian and minimum service. The input has no verified pedestrian calls, walk/clearance timings or controller minimums. Controller timing sheets are needed to evaluate an implementable plan.

Modeled through phases default to 6, 2, 8 and 4 from the west, east, north and south respectively where mapping is missing. Left turns use assumed phases 1, 5, 3 and 7 respectively when active. Otherwise a left turn shares its approach through phase, an uncalibrated service approximation. Right turns use the through phase. Timing assumptions, turn routing and demand stay fixed across paired experiments.

## Network and demand

Each directed arterial block supplies its downstream intersection. The model uses distances between the recorded corridor stations, OSM directional lane counts, and mapped approach speed limits. Lanes marked exclusively left or right get finite pockets over the final 60 m. Mapped mixed-turn lanes share capacity. Actual pocket lengths, stop bars, start-up loss and permissive gap acceptance still need calibration. Side-street arms use a 60 m approach, an assumed 25 mph, and one inbound lane unless a directional one-way count is available. An arm lacking classified movements is unavailable. The November recording supports 13 side-street arms. The south arm at Renaissance has no classified demand.

Sections are divided into cells at least as long as one second of free-flow travel and the backward-wave distance. The tab lists each cell’s approach, lane group, length, station interval, storage and downstream connections. The last 60 m lies between the virtual entry at −70 m and the stop gate at −10 m. Midblock driveways are listed by OSM way, node, direction and approximate cell. Independent driveway counts are unavailable, so the model assumes zero midblock exchange. Traffic can enter or leave the arterial at each supported signal through classified turns.

Boundary arrivals at the outer eastbound and westbound entries use the inclusive five-minute gate counts. Internal arterial entry counts are comparison observations. Injecting them again as demand would double count traffic entering from the upstream signal. Through, left and right shares use the classified hourly entries, normalized over known turns. Missing turn classifications can bias these shares. Side-street demand spreads the classified movement totals evenly over the hour. It cannot reproduce within-hour side-street platoons. The model distributes demand continuously in fractional vehicles.

Each cell of length L and lane count l holds at most 0.145 × L × l vehicles. For stock n, free speed v and assumed backward-wave speed w = 4.5 m/s, capacity Q = v × w × 0.145 × l / (v + w). Sending is min(v × n / L, Q) and receiving is min(w × (storage − n) / L, Q), in vehicles per second. At a merge, all requests share the receiving cell’s available space proportionally. Turns share sending capacity by movement stock, subject to their green. Rejected source demand waits outside. At each step the engine checks storage bounds and the balance of initial stock, demand, exits and final stock.

The dashboard engine uses the same triangular fundamental diagram as the repository’s movement-group CTM and a browser implementation of proportional receiving allocation. Its partial FIFO lane service allows eligible traffic in a shared lane group to pass waiting movements. This differs from the strict shared-lane FIFO rule in the Python engine. LightSim informed cell sizing and the signal-controlled CTM. This model uses deterministic flow and a recorded schedule, with no fitted start-up curve. [LightSim paper](https://arxiv.org/abs/2602.21852)

## What the KPI values mean

| Measure | Simulation denominator or footprint |
| --- | --- |
| Approach volume | Entries to each approach’s 60 m measurement area per hour. Summing gates counts a vehicle again if it reaches another intersection. |
| Control delay | Only mass that both enters and exits the 60 m section during the hour. Accumulated travel time per completed vehicle minus 60 m divided by that approach’s free speed. Travel-time totals move with vehicle mass at every cell boundary. |
| Stopped delay | Accumulated seconds in cells with a modeled speed at or below 2.5 m/s, per completed vehicle from the same cohort. A cell-speed proxy for individual stops. |
| 95th-percentile queue | Pool one value per approach per second, then take the 95th percentile. Queue length is contiguous above-critical through-lane density backwards from the stop gate, capped at 60 m. When the value reaches 60 m, the queue can extend farther. |
| Upstream arrivals on green | Through entries projected to the stop gate at free-flow speed. Sum the green arrivals and divide by projected arrivals with a known indication inside the hour. The recorded reference additionally requires a near-line paired crossing. |
| Split failure | Residual through queue immediately after a green end, divided by eligible complete cycles. Unknown indications break a cycle. |
| Queue discharge | Through volume released in queued green seconds divided by total green lane-hours. The trajectory dashboard counts individual stopped-to-moving releases, so the values can differ substantially. |

SR-436 results pool eligible vehicle mass, approach-seconds, signal cycles or lane-hours before division. Use the direction selector to inspect each direction. Side-street delay, queues and unadmitted demand remain separate. Ending backlog counts vehicles outside the modeled approach. These vehicles have yet to contribute to completed-traversal delay. The observed KPI methods and their gates are documented separately. [Trajectory KPI methods](florida-hour-kpis.md)

## Recorded-hour checks

| Corridor result | Nov 24 trajectory reference | Nov 24 phase replay | Nov 24 fixed baseline | Dec 8 trajectory reference | Dec 8 phase replay | Dec 8 fixed baseline |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Approach entries per hour | 19,461 | 15,213 | 14,368 | 19,405 | 14,826 | 14,837 |
| Control delay, s/vehicle | 9.17 | 28.76 | 26.80 | 11.38 | 21.23 | 25.48 |
| 95th-percentile queue, m | 11.60 | 60 | 60 | 12.23 | 60 | 60 |

The replay undercounts arterial entries and overpredicts approach delay on both dates. Geometry, unmeasured driveway exchange, demand derived from completed side-street tracks, estimated phase assignments and uncalibrated turn capacities can all contribute. These comparisons do not isolate a single cause. The reliable conclusions at this stage concern schedule arithmetic, conservation and model sensitivity. Neither hour establishes field accuracy for the predicted benefit of a timing change.

## Reproduce the inputs and checks

From the Ouster checkout, build the November input from its sealed snapshot, local hourly KPI export and archived phase database.

```sh
python3 scripts/build_florida_simulation.py
node dashboard/tests/test_florida_simulation.js dashboard/static/florida-simulation-hour.local.json dashboard/static/florida-simulation-check.local.json
python3 -m unittest dashboard.tests.test_florida_simulation_inputs
```

The input builder uses the local directed OSM extract under `data/mgctm/osm`. It checks the time window, site IDs and recording sessions and replaces the output atomically. For another recording, supply matching `--snapshot`, `--kpis` and `--database` arguments plus a separate `--output` path. The second-hour selector reads `dashboard/static/florida-simulation-check.local.json`. A rolling source can expire. The materialized December 8 aggregate preserves the selected hour. The four synthetic regression tests also run without either local recording.

## Calibration sources and DeepCTM readiness

- The BlueCity SDK archive supplies synchronized-by-receipt phase polls and local tracks. Historical turning-movement counts and phase details are candidate comparisons through the existing read-only adapter. Vendor counts may share sensor errors with the trajectories. [BlueCity adapter](../dashboard/bluecity.py)
- FDOT’s signal locations API can check station identity and location. Florida Traffic Online and its count-station data can provide external counts where a station, direction and date match. Availability at these seven virtual gates remains unverified. [FDOT signal layer](https://services1.arcgis.com/O1JpcwDW8sjYuddV/ArcGIS/rest/services/Traffic_Signal_Locations_TDA/FeatureServer/0) · [FDOT traffic monitoring data](https://www.fdot.gov/statistics/trafficinfo/default.shtm)
- The local OpenStreetMap extract supplies lane and road tags and directional access mapping. Field plans or surveys are needed for stop bars, bay lengths and pedestrian intervals. [Mapped access inventory](../dashboard/static/sr436-access.json) · [OpenStreetMap attribution](https://www.openstreetmap.org/copyright)
- The attached DeepCTM method learns aggregate flow, density and speed on a graph of observed and virtual cells. The two hours here support a physical baseline and a separate-date comparison with separate demand profiles. They do not demonstrate training, validation and an independent test of a seven-site learned model or signal counterfactuals. Preserve explicit observation masks, use disjoint dates and compare against persistence and pure CTM before evaluating a learned extension or optimizing coordination with RL.
