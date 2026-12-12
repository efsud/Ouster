# Florida SR-436 side access and trajectory matching

Open the [November 13 morning peak](http://127.0.0.1:8773/florida_rolling.html?frozen=20261113T140000Z&access=1), [afternoon peak](http://127.0.0.1:8773/florida_rolling.html?frozen=20261113T230000Z&access=1) or [November 24 study hour](http://127.0.0.1:8773/florida_rolling.html?frozen=20261124T194525Z&access=1). In **Side access and trajectory matching by block**, expand a mapped-mouth count to see its allowed directions and open its OSM node. Click a co-observed count to inspect an example in the figure. Dashed gray paths show uncertain associations. Solid lines show the measurements. The recording selector also works in the [Florida live dashboard](http://127.0.0.1:8773/?region=Florida).

## Access between neighboring intersections

Counts are distinct mapped contacts with a carriageway between the endpoints of successive signalized junctions. They include channelized turns that physically diverge or merge between those junctions. One customer access way connects to eastbound SR-436 at two locations. A two-way mouth contributes to both the in and out columns. Private or customer access can carry traffic. The inventory does not measure how frequently it does.

| Block, west to east | EB mouths | EB in / out | WB mouths | WB in / out |
| --- | ---: | ---: | ---: | ---: |
| Cranes Roost–Hattaway | 1 | 1 / 1 | 1 | 1 / 1 |
| Hattaway–Renaissance | 3 | 2 / 2 | 0 | 0 / 0 |
| Renaissance–Essex | 2 | 2 / 2 | 3 | 2 / 2 |
| Essex–Plaza / Altamonte Mall Entrance | 2 | 2 / 2 | 2 | 1 / 1 |
| Plaza–Palm Springs | 2 | 1 / 2 | 2 | 1 / 1 |
| Palm Springs–Boston | 4 | 4 / 3 | 3 | 3 / 3 |

The extractor follows both one-way carriageways by the SR 436 route tag, including unnamed eastbound sections. It requires a shared road node with a motor-vehicle way, uses the arm’s direction and direct node-based turn restrictions, and excludes the seven signal centres. The 25 derived gate records retain way and node IDs, latitude, longitude, access mode and outward tangent. The latest edit to the included OSM ways was January 7, 2026. Map omissions and temporary closures remain possible. [OpenStreetMap corridor](https://www.openstreetmap.org/#map=18/28.66322/-81.37776) · [OSM attribution and ODbL terms](https://www.openstreetmap.org/copyright) · [Inventory with source checksum](../dashboard/static/sr436-access.json)

On westbound SR-436 from Renaissance to Hattaway, the independent aerial view shows a continuous curb between the signalized approaches. This supports an expectation of through-flow within that block. The aerial acquisition date and conditions on the recording dates were not independently confirmed. FDOT's corridor plan documents seven signals and proposed changes at turning lanes and mall accesses. [Aerial view of this block](https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=-81.38235,28.66195,-81.37994,28.66355&bboxSR=4326&imageSR=3857&size=1250,930&format=jpg&f=image) · [FDOT corridor plan and aerial sheets](https://www.cflroads.com/project-files/242/2022-02-03%20%20Virtual%20Public%20Meeting%20Presentation.pdf)

## How the two matching tasks were run

1. **Within a sensor.** Pair compatible consecutive fragments of the same session and object using the existing same-ID method. Screen candidate bridges for motion into a side road immediately before the gap or from one immediately after it. Preserve the same-ID provenance and timing uncertainty. Internal gaps can lack an attributable two-dimensional flank. Those existing estimates remain labelled as estimates and the table reports how many lack that access check.
2. **Between sensors.** Screen stored higher-priority local, inter-sensor and group estimates, reserve their surviving endpoints, then match the remaining directional vehicle fragments. The published peak runs start with the rebuilt local same-ID layer. The frozen and rolling dashboard runs also have previously computed primary inter-sensor proposals. A classified intersection turn excludes only the incompatible end of a track. Unknown movement can compete. The hidden residual color/slope extensions have no endpoint reservation in this revision.
3. **Possible driveway turns.** Project each candidate access into the recorded site's own provisional road-relative basis. Require at least three time-aligned samples spanning 0.7–4 seconds with no interval above 1.5 seconds, displacement of at least 2.5 m laterally, motion at least 30° off-axis, and speed at or below 12 m/s. The endpoint must be within 18 m of a compatible mouth and heading within 35° of its inbound or outbound tangent. An upstream endpoint consistent with an exit is withheld as a departure. A downstream endpoint consistent with an entry is withheld as an arrival. These are heuristic turn candidates. Traffic queues, lane changes, map error and missing lateral observations limit classification.
4. **One-to-one assignment.** Evaluate all admissible pairs within the established boundary zone. Maximize the number of feasible free endpoint pairs, then minimize total assignment cost with alternating-path reassignment. Preserve the existing elapsed-time bound of 180 seconds, forward-displacement bounds, measured endpoint slopes, 35 m/s maximum speed and 6 m/s² maximum acceleration. Ranking uses time, position and speed agreement, movement uncertainty, class and available size. The usual cost gate is 4.5. On the westbound continuous-curb segment alone, physically feasible higher-cost alternatives also compete and are labelled ambiguous. A queue or an observed speed difference alone never identifies a driveway user.
5. **Overlapping views.** Search the remaining eligible endpoints for a co-observed continuation. Require agreement in class and direction, at least three local comparisons over one second and 10 m, median station difference at most 3 m, 95th percentile at most 5 m, and median speed difference at most 3 m/s. Reject ties and competing alternatives within the 0.5 cost margin on either side. Short-bracket interpolation aligns measured sample times only for this comparison. The viewer highlights the two original fragments. All cross-sensor matches retain uncertain identity and are excluded from measured KPIs and CTM counts.

## Recorded results

All seven sensors contributed to both November 13 peak windows. The input reader counted 499,139 morning and 496,126 afternoon frames, then used a minimum spacing of 0.49 s per session for this replay. Each two-hour run is continuous across its internal hour boundary. The peak figures use the receipt-time axis in America/New_York and the provisional Florida projection. The frozen and rolling windows retain their previously published timing and geometry.

| Recording | Local paths displayed | Prior → revised uncertain gap matches | Co-observed hypotheses | Possible entry / exit endpoints |
| --- | ---: | ---: | ---: | ---: |
| Nov 13, 07:00–09:00 EST | 3,412 | 13,670 → 14,111 | 746 | 52 / 4 |
| Nov 13, 16:00–18:00 EST | 6,422 | 18,608 → 19,262 | 1,198 | 136 / 21 |
| Nov 24, 13:16:39–14:16:39 EST | 2,482 | 6,398 → 6,693 | 380 | 48 / 10 |
| Dec 3, 13:22:24–14:22:24 EST | 2,449 | 6,310 → 6,599 | 389 | 70 / 11 |

The turn endpoint totals include all vehicle fragments at both ends before boundary and reservation checks. Of the morning free boundary candidates, 14 potential entries and no exits were screened. The afternoon totals were 78 and one. These figures cannot be interpreted as total driveway flow. The 87 morning and 282 afternoon local paths with at least one unavailable or non-unique endpoint for the access screen are included in the displayed counts.

**Westbound Renaissance → Hattaway.** The morning pool had 2,229 departures and 2,043 arrivals. Of the departures, 1,308 had no feasible forward-gap candidate, and 190 lost a one-to-one competition. The assignment produced 731 links. In the afternoon there were 2,524 departures and 2,323 arrivals. The assignment produced 1,531 gap links and one co-observed pair, leaving 992 departures unmatched. The broader curb policy admitted 31 selected morning and 111 afternoon links above the usual cost cutoff. Fragmentation, entering and turning at the endpoint signals, finite coverage, recording edges, clocks and projection error can all break equality between observed pools. An unmatched fragment on this carriageway is not evidence of a mid-block exit.

**Validation.** Rerunning the local same-ID method on the November 24 archive reproduced the stored 2,482 local paths. On 2,393 artificially hidden same-track intervals, pooled position MAE was 3.39 m, with 1.23 m at 10 seconds. The earlier V4 and revised ordinary gap assignment were compared on the last 20 minutes of the first morning and afternoon archive hours at all seven sites using 5, 15, 40 and 80 m spatial masks. Correct / wrong changed from 14,672 / 3,721 to 14,864 / 3,810 in the morning and 12,371 / 5,075 to 12,387 / 5,454 in the afternoon. In a separate westbound curb-policy proxy at the two relevant sensors, morning correct / wrong changed from 786 / 274 to 802 / 294 and afternoon from 961 / 413 to 956 / 451. The extra coverage costs precision. These repeated same-sensor trials use local identity as the reference and withhold lateral and full-track evidence. They measure neither actual driveway detection accuracy nor true inter-sensor identity. Independent synchronized reference observations would be needed for that. [Full aggregate results by direction](validation/florida-access-matching.json)

## Reproduction

Use the project Python environment and Node. The dashboard runs on the existing localhost server. Each historical publication uses an unused capture directory and keeps the original recording intact. The detailed local ledgers retain fragment indices and session provenance. Only aggregate diagnostics and map data belong in Git.

```sh
python -m deepctm.florida_access_peak data/sr436/20261113T115900Z-89fb0f /tmp/florida-am-replay
node scripts/replay_fl_access.cjs /tmp/florida-am-replay/snapshot.json /tmp/florida-am-replay/layers.json /tmp/florida-am-replay/access-review.json /tmp/florida-am-replay/matches.json.gz
python scripts/publish_fl_access_peak.py /tmp/florida-am-replay data/frozen/florida
node --test dashboard/tests/test_florida_access.js dashboard/tests/test_uncertain_connections.js
node scripts/validate_uncertain_connections.cjs --snapshot data/reconstruction/archive-extension/pm/snapshot.json --baseline v4 --curb-proxy yes --out /tmp/curb-proxy.json
```

For the afternoon use capture `20261113T205900Z-7f94bd` and a fresh output directory. Omit `--curb-proxy yes` for the ordinary assignment proxy. To reproduce the inventory, download the exact bounding box listed in the inventory, then run `python scripts/sr436_access_inventory.py extract.osm sr436-access.json`. OSM is editable, so compare the XML checksum before expecting identical results.
