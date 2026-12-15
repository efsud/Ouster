# Can the right turn at Palm Springs explain the missing arrivals at Plaza?

[See both access points](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=8&accessView=link#overview) · [Inspect the turn](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=5&bin=0&accessView=turn#overview) · [Inspect the exit](http://127.0.0.1:8773/florida-westbound.html?mode=local&date=nov&dir=westbound&metric=delay&site=4&bin=4&accessView=exit#overview)

**The classifier can miss a complete right turn.** The mapped path from north of SR-436 onto westbound SR-436 stays about 2.8 m outside the classifier’s required radius at Palm Springs Dr. This gives us a reason to question the low turn count. It cannot tell us how many turns were missed. In two periods when the CTM supplied too little traffic at Plaza, both modeled side movements had red indications throughout the comparison window.

This is a November 24 development check. The CTM, movement classifier, sensor calibration, count gates and scores are unchanged.

## What to look for on the map

Traffic travels from right to left. On the November westbound map, select Palm Springs Dr or Plaza Entrance and choose **Palm → Plaza access**. Change the five-minute interval to see each source of simulated traffic. **Fit corridor** returns to all seven sites.

| Map feature | Position upstream of the Plaza reference | What it can change |
| --- | ---: | --- |
| Orange [right turn from Palm Springs Dr](https://www.openstreetmap.org/way/863914649) | About 152 m | Feeds westbound traffic before Plaza’s 70 m gate. This turn already has a CTM connection. Adding a second driveway source would count it twice. |
| Green [one-way exit](https://www.openstreetmap.org/way/549670326) | About 32 m | A vehicle could cross the 70 m gate and then leave before the 10 m gate. This could reduce the number of complete tracks. The exit cannot supply extra traffic. |
| Dashed circle at Palm Springs | 35 m radius around the sensor origin | A movement needs at least one sample on or inside this circle. This is an analysis rule. The sensor can still record a vehicle outside the circle. |

Positions follow the dashboard’s westbound road line, scaled to the distance between CTM reference stations. The exit is close to the 30 m cell boundary. Its precise cell is uncertain. The CTM has no branch at this point. All modeled traffic on this approach exits through cell 134 at the 10 m gate.

## Which turns can the classifier miss?

In the training hour, 445 classified track fragments arrived from the north at Palm Springs. Of these, 52 continued south, 392 went east and **one went west**. The denominator excludes unknown movements. The ratio 1/445 is therefore unsafe as an independent measure of the actual right-turn share.

[Movement classification](../dashboard/movements.py) requires at least eight samples, positive time steps up to three seconds, clear approach and departure directions, sufficient displacement and a sample within 35 m of the sensor origin. Mirroring and rotation about the supplied origin preserve radial distance. No alignment adjustment can bring an outlying path inside the circle by rotation alone.

For each directed map segment, write its endpoints relative to the origin as **a** and **b**, in metres. Set **d** = **b** − **a**. Project the origin onto the line, limit the result to the segment and take the smallest distance along the route.

```text
u = clamp(−(a · d) / (d · d), 0, 1)
distance = ‖a + u d‖
```

The map uses 111,000 m per degree of latitude and 97,600 m per degree of longitude. A second calculation uses local WGS84 scales. Both include the adjoining road segments. A synthetic example samples the complete mapped route at intervals of at most one metre and sends it through the unchanged classifier.

| Route | Map minimum | Local WGS84 minimum | Synthetic movement label |
| --- | ---: | ---: | --- |
| North approach to westbound SR-436 | 37.84 m | 37.81 m | Unknown |
| [Eastbound SR-436 to the south](https://www.openstreetmap.org/way/863914653) | 17.95 m | 17.95 m | West arm to south arm |

The two distance calculations share the same map and sensor origin. Agreement tests the arithmetic. Lane position, map accuracy and origin uncertainty can all matter over a margin of 2.8 m. The synthetic examples do not verify any individual vehicle’s path.

## How much simulated traffic came from each direction?

The [preparation script](../scripts/prepare_florida_ctm_recording.cjs) reads classified track totals. The [replay inputs](../scripts/calibrate_florida_ctm.cjs) spread each side approach’s dated total over 3,600 seconds and use fixed turn proportions. Queues, warm-up and signal timing affect how much actually leaves. Fractional CTM vehicle equivalents are expected.

| Source at Palm | Movement into Plaza’s westbound approach | Phase used | First 30 min | Last 30 min | Hour |
| --- | --- | ---: | ---: | ---: | ---: |
| East arm, through | 167 → 125 | 2 | 631.337 | 707.919 | 1,339.256 |
| North arm, right | 177 → 125 | 8, assumed | 0.488 | 0.537 | 1.026 |
| South arm, left | 181 → 125 | 4, assumed | 46.979 | 37.259 | 84.238 |

In the 720 archived five-second blocks, no block contained green for both side phases. Every positive simulated side release had exactly one possible green source. For all twelve five-minute intervals the two contributions sum to the saved side flow. This identifies sources within the replay only. Signal permissions, channelization and actual turn demand need independent confirmation.

## Can extra turns close the gap?

The [timing check](florida-plaza-coverage.md) allows five extra seconds at each end of each recorded block. The supply ceiling counts all traffic already between Palm and the end gate, plus every new release that could arrive in time. Times are local to America/New_York.

| Allowed interval | Recorded completions | Maximum modeled supply | Remaining discrepancy | Phase 8 and phase 4 |
| --- | ---: | ---: | ---: | --- |
| 13:31:34–13:32:44 | 42 | 24.626 | 17.374 | Both red for 70 s |
| 13:53:54–13:54:19 | 12 | 2.434 | 9.566 | Both red for 25 s |

The first period overlaps a timing adjustment. The second has no local timing flag. With fixed opening queues and the existing phase rules, raising side demand during either window cannot release an extra turn in that window. Earlier releases could change those queues. A separately controlled or yield-controlled movement could also behave differently. We need synchronized turn counts, verified lane geometry and the actual control for this connector to distinguish these explanations.

**Export turn checks · CSV** downloads twelve aggregate rows. Hourly classified counts repeat for context and should never be summed across rows. Empty example fields mean there was no example for that interval. All times and phase summaries refer to November 24.

## Reproducing the check locally

The [analysis](../scripts/sr436_palm_turn.py) reads the existing local November archives and the cached directed road graph. It builds only the network topology, checks source hashes and writes a separate private diagnostic. No live data or credentials are required. The [map adapter](../dashboard/static/florida-palm-turn.js) rejects incompatible evidence and leaves the main dashboard available.

```sh
.venv-deepctm/bin/python -B scripts/sr436_palm_turn.py
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_palm_turn
node --test dashboard/tests/test_palm_turn.js
```

Road geometry from [© OpenStreetMap contributors, ODbL 1.0](https://www.openstreetmap.org/copyright), using the locally archived network. Map links identify the ways for reference. Live revisions can differ from the snapshot.
