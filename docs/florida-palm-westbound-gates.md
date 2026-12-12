# Why Palm Springs showed 23 westbound entries

[Live gate map](http://127.0.0.1:8773/florida-palm-gates.html) · [December 8 replay](http://127.0.0.1:8773/florida-palm-gates.html?source=archive&gate=30) · [Seven-intersection CTM](http://127.0.0.1:8773/florida-simulation.html?model=fit-check#ctm-map)

The 23 entries measure a specific line crossing on the eastern approach to Palm Springs Drive from 20:01 to 21:01 EST on December 8, 2026. Four of those vehicles were classified as through and 19 as turning south. Of 326 classified westbound through fragments, 322 first appeared downstream of the original entry line. Of those 322 late starts, **319** had their first measured lateral position within 1 m of the northern edge of the original strip. The median was **17.91 m** north against an 18 m cutoff. No late start lay within 2 m of the southern edge. This evidence comes directly from the retained December positions. Those fragments could not register an entry upstream. On the map, hollow rust circles mark the first measured positions for the selected interval.

## What the recording shows

The sensor contributed 35,876 saved frames. The trajectory processor selected 6,615 frames and recorded observations during 3,564 of 3,600 seconds. Four observation gaps exceeded 1.5 seconds. The longest lasted 18.6 seconds. The through phase had 3,589 known seconds. Frame and signal coverage help explain individual intervals. A spatial selection in the processing pipeline explains the systematic loss of through traffic.

The original gate spans a strip extending 18 m north and south of the projected sensor axis. At the 70 m gate the cached westbound road center is 23.4 m north of that axis. The western direction of travel decreases the along-road coordinate. A westbound entry crosses from east of +70 m toward +10 m. The sensor origin is user supplied. Its rotation, the mapped road center and the width used to select the carriageway remain approximate.

### Independent check using November raw frames

Two runs read the same 35,995 raw Palm frames from the frozen November 24 hour, 13:16:39–14:16:39 EST. They used the same 6,616 processed frames, direction convention, clock handling, time and distance gates, and vehicle classes. One applied the original strip. The other selected points within 12 m of the cached westbound carriageway. At 70 m, retained entries increased from **85 to 1,294**, including an increase from **2 to 961** classified through entries. The mapped total includes 283 entries with unknown movement. Counts refer to deduplicated local sensor identities. Fragmentation or ID changes can still affect totals.

A separate crossing scan first admitted points within 60 m of the sensor axis. It located each crossing between consecutive measured positions, then compared its lateral coordinate with each strip. The median position of the 961 classified through crossings was **21.8 m north**. Only **3** crossings lay inside the original strip and **all 961** lay inside the mapped strip. Of 50 classified turning crossings, 49 lay inside the original strip. Their median position was 14.6 m north. Filtering an entire track before testing its duration and continuity can exclude a vehicle whose crossing point alone passes the strip test. This explains why the point test and the fully processed original through count differ by one. Independent field counts and surveyed lane edges would be needed to measure detection accuracy.

### Did the same pattern appear during the peaks?

The independent November 13 raw captures cover two morning and two afternoon hours. Both filters used the current gate positions, spatial transform, motion filters and processing clock. For each hour the two runs received identical frames. A separate 60 m lateral search located the actual crossings of classified westbound through tracks.

| November 13 hour (EST) | Raw Palm frames | Original entries | Mapped entries | Median through crossing north of axis | Through crossings inside original / mapped / broad search |
|---|---:|---:|---:|---:|---:|
| 07:00–08:00 | 35,701 | 24 | 1,261 | 21.76 m | 6 / 1,022 / 1,022 |
| 08:00–09:00 | 35,990 | 34 | 1,282 | 21.76 m | 11 / 1,011 / 1,011 |
| 16:00–17:00 | 35,818 | 61 | 1,493 | 21.74 m | 10 / 1,142 / 1,142 |
| 17:00–18:00 | 35,871 | 63 | 1,611 | 21.82 m | 13 / 1,206 / 1,206 |

The median lateral position varied by only 0.08 m across these hours. Entries include turning and unknown movements. The final column looks only at through vehicles as classified by the project. These November measurements give independent evidence of the selection problem. They cannot supply a corrected December volume.

### What can be recovered on December 8

The retained December trajectory snapshot has already been spatially filtered. The raw December 8 frames for this hour were unavailable in the local archives. The dashboard therefore displays the original and shorter gates on the retained tracks. The corrected lateral strip remains unavailable for this historical hour.

| Entry → downstream gate | Recorded entries | CTM entries | Continuous recorded trips | Pooled recorded delay (s/veh) | Pooled CTM delay (s/veh) |
|---|---:|---:|---:|---:|---:|
| 70 → 10 m | 23 | 298.6 | 17 | 81.9 | 17.3 |
| 50 → 10 m | 56 | 298.5 | 34 | 48.3 | 17.3 |
| 30 → 10 m | 91 | 298.5 | 66 | 16.9 | 16.8 |

For the five minutes beginning at **20:41 EST**, the original gate yielded 3 entries against 30.3 modeled, with 66.4 s of observed delay from one completed trip against 12.0 s modeled. The shorter 30 → 10 m segment gave 9 entries against 30.2 and 1.2 s of observed delay from six completed trips against 12.0 s modeled. The shorter segment samples more vehicles and omits the upstream 40 m of possible queueing. Its pooled agreement across the hour conceals substantial five-minute errors. No December Palm interval met the 15-trip delay scoring threshold at any gate. With the project's frame, phase and two-gate visibility criteria, the count MAE was 26.4 vehicles in one eligible bin at 70 m and 17.9 in eight eligible bins at 30 m. These scores cover different intervals.

### The same clock hour on the following evening

December 9 supplied an independent raw-frame check from **20:01 to 21:01 EST**, exactly one day after the December 8 study. The two filters used the same 35,881 raw Palm frames, 6,593 processed frames and November CTM calibration. Frames were present in 3,559 of 3,600 seconds. The westbound through phase was known for 3,596 seconds. Both five-minute series use minute 01 as their start.

| December 9 at the 70 → 10 m gates | Entries | Completed trips | Mean delay (s/veh) |
|---|---:|---:|---:|
| Original strip | 31 | 16 | 57.6 |
| Mapped westbound strip | 962 | 724 | 9.5 |
| Frozen CTM | 316.1 | 315.0 | 23.8 |

The broad search located 781 classified through crossings. Their median was 21.8 m north of the sensor axis. Six crossing positions fell inside the original strip and all 781 inside the mapped strip. These 962 entries belong to December 9. The raw evidence needed for a December 8 count at the corrected 70 m gate remains unavailable.

At **20:41–20:46** on December 9, the original strip registered one entry and zero complete trips. The mapped strip registered 57 entries and 53 complete trips, with 13.3 seconds of mean delay. The CTM gave 24.5 entries and 15.7 seconds. Select either filter for the same saved interval. [Original strip](http://127.0.0.1:8773/florida-palm-gates.html?source=evening&bin=8&gate=70&strip=observed#gate-map) · [Mapped strip](http://127.0.0.1:8773/florida-palm-gates.html?source=evening&bin=8&gate=70&strip=mapped#gate-map)

## How to read the map

- Select **Live** for the trailing hour through the most recent completed five-minute interval. The default is the 70 m gate. Select **December 8** for the fixed replay. All times use America/New_York.
- Compare the two lateral filters at the **same gate** to isolate the effect of the strip on raw frames. Change the entry distance to compare a different road segment. The map shows both transects and measured trajectory endpoint samples. The time–distance plot shows short uninterrupted portions of up to twelve tracks per interval.
- Read each five-minute entry in the bin where the track crossed the upstream gate. Delay is assigned when that same continuous track crosses the 10 m gate. For upstream distance g and free speed 17.8816 m/s, delay equals elapsed crossing time minus (g − 10) / 17.8816. The code estimates the crossing instant within adjacent samples at most three seconds apart. It never estimates a missing upstream crossing or pairs two fragments to increase the count.
- The model measures the same segments at existing CTM cell boundaries. It integrates tagged vehicle mass and travel time from that boundary to the downstream gate. Moving the measurement boundary changes the measurement cohort and reference travel time. Physical densities, sending and receiving flows, lane capacities and signal inputs are identical across the three gate runs.
- The charts and table show observed and modeled values with their original denominators. Unavailable delay appears blank. For the network context, expand the table showing all seven intersections and both directions at their original gates. The westbound Boston and eastbound Cranes Roost entry counts supply external demand. Those two counts cannot independently test the model.
- Live replay uses observed external demand, dated side-street arrivals, available session-matched phase reports and frozen November geometry, capacity and turn proportions. The Boston and Plaza partial-phase handling is inherited from the historical CTM. Boundary coverage below 240 seconds interrupts a replay. Each subsequent supported block has a ten-minute template warm-up. When a usable live cycle cannot be extracted, the warm-up can use the November template. Unknown replay phases provide no discharge for the affected movement. The raw comparison checks the Palm road filter separately from the model, which can still have demand or service error.

## The 24-hour audit

The December 9 audit runs from **00:08:57 EST to December 10 at 00:08:57 EST**. Its 287 complete clock-aligned bins begin at 00:10 on December 9 and end at 00:05 on December 10. The two partial edge bins are excluded. The tab can show earlier observations in its rolling one-hour view.

| Period (local time) | Work performed as data arrives |
|---|---|
| Overnight | Check the source clock and frame freshness, reconstruct the same raw Palm frame stream with both filters, independently recount crossings, compare the frozen physical CTM at all three gates and check vehicle conservation. |
| 07:00–09:00 | Accumulate morning-peak entries and complete traversals at 70 m. Report coverage and count and delay errors using eligible five-minute intervals. |
| 09:00–16:00 | Continue paired processing across the corridor, preserving unsupported phase or demand intervals. Overlapping rolling hours contribute each interval once. |
| 16:00–18:00 | Apply the same comparison to the afternoon peak with identical filter widths and frozen physics. |
| 18:00–00:08:57 | Continue the same checks, then seal observed totals, score denominators, missing intervals, both peak comparisons and the original-gate results for all 14 arterial approaches. The live map can keep publishing afterward. |

Each live hour also runs the broad lateral-position check on the same raw transaction as the two track filters. The live map places a white marker at the median measured 70 m crossing position of classified through traffic in the selected bin. The ledger and CSV retain the broad-search count, counts spatially inside each strip and the measured median offset for every available bin. The older December replay has no such raw lateral measurement.

A scored interval needs at least 240 seconds each of frame coverage and known through phase. At least half the observed downstream crossings must have a continuous upstream crossing. Entry error also requires a positive observed count and an internal network approach. Delay error needs at least 15 completed recorded trips and one modeled vehicle. Results quantify disagreement with observed trajectories conditional on visibility. They cannot certify vehicle identity or field accuracy.

The recorder and map publisher are separate processes. The writer checks for fresh frames every 30 seconds. The page polls for new products every 20 seconds and shows stale periods. The ledger retains the earliest available paired measurement for each complete bin. Totals across the audit count recorded gate-crossing events by bin. Continuous local identity is established within each contributing rolling hour. A change in the local track ID can duplicate or lose a vehicle.

The original 70 m calculation reproduced all 168 published December five-minute approach counts and all 153 available five-minute mean delays across the seven intersections. A separate scanner reproduced all 36 Palm entry bins at 70, 50 and 30 m. The CTM regression checks compare every modeled cell density when the measurement boundary moves. These checks establish consistency of the calculation. Physical lane coverage remains provisional.

Select **24-hour audit · saved intervals** in the Recording selector to revisit an hour on the same gate map. Pick the saved hour and a five-minute interval. The time series, CTM comparison, gate transects and empirical through-crossing median all come from the retained audit. The live and December trajectory views additionally provide individual measured endpoint samples.

Use **Download the audited Palm five-minute intervals** on the map to inspect original and mapped counts, traversals, downstream crossings, modeled results and signal and frame coverage for each accumulated interval.

### Completed December 9 audit

The publisher saved **287 of 287** whole five-minute intervals. It recorded 0 missing intervals and 4 intervals with fewer than 240 seconds of Palm reception. The CSV has 1,722 unique interval, gate and strip records. The two partial clock intervals at the 24-hour audit boundaries are excluded.

Palm had measurable reception in 285 intervals. From **23:49:05.716 EST on December 9 to 00:01:05.029 on December 10**, its raw stream had a 719.3-second gap. All seven streams had a gap spanning midnight. Their last receipts before the gap were within the same second, and their first subsequent receipts occurred between 00:01:01 and 00:01:19. The acquisition Mac logged lid-close sleep at 23:49:04 and woke at 00:00:48. The timing supports a recorder-side interruption. A second lid-close sleep began at 00:07:47, after the last complete interval. The publisher sealed the report on wake at 00:24:49. Live data resumes while the host is awake. At Palm, the intervals beginning 23:45, 23:50, 23:55 and 00:00 had 229, 0, 0 and 235 frame-seconds respectively. Both peaks retained all 24 intervals. [Inspect the 23:50 gap](http://127.0.0.1:8773/florida-palm-gates.html?source=audit&hour=1796875200&bin=10&gate=70&strip=mapped#gate-map)

Across all intervals with any Palm reception, the mapped gate counted 23,072 entries. The shared comparison below includes 23,060 of them. Twelve were in an interval without a supported CTM result.

| Time (EST) | Shared bins | Entries, original | Entries, mapped | Entries, CTM | Original delay (s/veh) | Mapped delay (s/veh) | CTM delay (s/veh) |
|---|---:|---:|---:|---:|---:|---:|---:|
| All saved intervals | 284 | 854 | 23,060 | 7,345.5 | 87.2 | 8.4 | 33.6 |
| 07:00–09:00 | 24 | 51 | 2,927 | 1,030.6 | 102.3 | 5.5 | 25.8 |
| 16:00–18:00 | 24 | 129 | 3,437 | 1,063.8 | 121.1 | 14.4 | 25.9 |

The same 70 m entry and 10 m downstream lines apply throughout. Each mean weights the completed traversals from its own source. The original strip supplied 18 morning and 75 afternoon traversals. The mapped strip supplied 2,309 and 2,550. The original filter strongly favored turns. Its delay describes a small, different sample.

| Time (EST), mapped strip | Scored count bins | Count MAE (veh per 5 min) | Scored delay bins | Delay MAE (s/veh) |
|---|---:|---:|---:|---:|
| All saved intervals | 231 | 61.7 | 208 | 13.9 |
| 07:00–09:00 | 23 | 79.6 | 23 | 20.5 |
| 16:00–18:00 | 24 | 98.9 | 24 | 12.9 |

The broad search located 17,013 classified through crossings across 287 intervals. It placed 87 crossing positions inside the original strip and 17,013 inside the mapped strip. During the morning peak, the two strips contained 6 and 2,267 of 2,267 positions. During the afternoon peak they contained 19 and 2,400 of 2,400. Tracks outside the broad search are unobserved. Physical lane geometry and detection accuracy still require independent field measurements.

To test how much an interval changes as tracks finish, we compared the first publication of all 24 afternoon intervals with each interval's next publication, five minutes later. Mapped counts stayed equal in 13 intervals. Changes ranged from -1 to +3 vehicles per interval and summed to +14 for the peak. The largest absolute revision of mean delay was 0.54 s/veh. The dashboard retains the first published totals for reproducibility. This tests sensitivity to the rolling window.

The model used Boston westbound gate counts of 953 vehicles in the morning and 1,003 in the afternoon as boundary demand. Mapped Palm counts were much larger than the CTM predictions in both peaks. The available counts alone cannot separate upstream underdetection, turning and midblock access, and other model errors. The November calibration stayed frozen throughout.

[Open the live map](http://127.0.0.1:8773/florida-palm-gates.html?source=live&gate=70#gate-map) · [Compare the period totals](http://127.0.0.1:8773/florida-palm-gates.html?source=live&gate=70#peak-totals) · [Download the five-minute data](http://127.0.0.1:8773/florida-simulation-palm-day.local.csv)

### Local reproduction

With the same Florida configuration, installed Node runtime and project's Python environment:

```sh
.venv-deepctm/bin/python scripts/palm_gate_geometry.py data/frozen/florida/20261124T194525Z
.venv-deepctm/bin/python scripts/palm_gate_geometry.py --peak data/sr436/20261113T115900Z-89fb0f
.venv-deepctm/bin/python scripts/palm_gate_geometry.py --peak data/sr436/20261113T205900Z-7f94bd
.venv-deepctm/bin/python scripts/publish_palm_gate_audit.py --archive --output /tmp/palm-dec8-check.json
.venv-deepctm/bin/python scripts/watch_palm_gates.py --start 1796792937 --until 1796879337 --keep-live --background
```

The following-evening replay can be regenerated with `scripts/publish_palm_gate_audit.py --following-evening --output /tmp/palm-following-evening.json` while those raw frames are retained. The saved map product contains aggregate results and local trajectory samples.

Use a new output filename for a one-time comparison. The watcher holds an exclusive local lock. It reads the running collector and stores the audit ledger and final JSON/Markdown report under `data/mgctm/palm-gate-watch/`. The local dashboard serves the aggregates. Git contains the implementation, tests and research notes.
