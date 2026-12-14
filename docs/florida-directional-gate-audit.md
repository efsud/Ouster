# Florida SR-436 | Did the count gates miss traffic?

[Open the local map](http://127.0.0.1:8773/florida-gate-audit.html) · [Inspect Boston westbound](http://127.0.0.1:8773/florida-gate-audit.html?detail=1) · [Compare delays](http://127.0.0.1:8773/florida-gate-audit.html?metric=delay)

## What happened at Boston Avenue

The original filter discarded observations more than 18 m to either side of the sensor axis. At the 70 m westbound entry gate, the mapped carriageway centre is **20.39 m** from that axis. An otherwise uninterrupted track could disappear from the analysis before reaching the gate.

On December 10, **1,119 of 1,497 classified westbound through crossings** in a wider search were on the mapped road beyond the old limit. Independent checks using consecutive raw frames showed a median lateral position of 20.87 m for road crossings. Of 1,850 such crossings, 1,329 lay outside the strip. The corresponding November 24 values were 20.74 m and 1,136 of 1,624. These checks use the same sensor observations and different processing rules. They cannot establish the true traffic volume without an external count.

The dashboard count at Boston changed from **437 to 1,655** on December 10, and **409 to 1,437** on November 24. These all-movement entries come from running the entire measurement procedure again with the mapped road strip. Adding missed through crossings to the old total would give the wrong answer. The strip also changes which fragments meet timing, duration and movement requirements.

## Read the map

1. Select the recording and direction. The large summaries show the entire hour. The map can show an hour or one five-minute interval. Select count error, delay error or measured entries.
2. Click an intersection, then **Inspect gates**. Dashed orange shows the old strip and teal shows the candidate road strip at both gates. Choose the 70 m or 10 m gate below the map for the corresponding crossing histogram. The blue lines follow the simulated cells. Darker blue means higher simulated density after the selected change.
3. Select a chart interval to see the other sites at that same time. Expand the five-minute table for recorded values, CTM values, signed errors and exclusions. A dash means there is no paired score. The **Export both hours** file includes 2,688 rows across two hours, 14 approaches, 12 bins, four comparisons and two metrics.
4. Use **Boston input** to isolate the response of the CTM to revised westbound demand. **Gates only** changes the recorded reference while the original simulation stays fixed. **Gates + Boston input** changes both. **Cranes Roost input** adds an exploratory eastbound demand change on top of the revised Boston run.

## What the recordings support

The two measurement hours use America/New_York time. November 24 ran from 13:16:39 to 14:16:39. December 10 ran from 14:39:20 to 15:39:20. Read-only scans covered **242,815 and 251,009 raw frames**, respectively. The original half-second pipeline processed 46,225 and 46,364 frames. The original per-sensor receipt cutoffs, de-bursted receipt clock, rotations, mirror settings and user-confirmed SDK origins were retained. November 24 includes later frames in the database beyond the published cutoffs. Including them can give 1,438 Boston entries instead of 1,437. December 8 has a clipped snapshot without the rejected raw positions required for this check.

| Intersection, west to east | Westbound Nov 24 | Westbound Dec 10 | Eastbound Nov 24 / Dec 10 | Westbound measurement change |
| --- | ---: | ---: | ---: | --- |
| Cranes Roost | 2,020 → 2,020 | 2,185 → 2,185 | 1,874 / 2,030 | Delay only |
| Hattaway Dr | 404 → 661 | 525 → 846 | 1,516 / 1,724 | Entry and delay, weak visibility |
| Renaissance Dr | 0 → 1,620 | 0 → 1,934 | 659 / 1,069 | Entry and delay |
| Essex Ave | 1,276 → 1,276 | 1,532 → 1,532 | 899 / 1,138 | Delay only |
| Plaza Entrance | 729 → 1,073 | 915 → 1,296 | 1,442 / 1,604 | Entry and delay |
| Palm Springs Dr | 85 → 1,294 | 55 → 1,601 | 1,404 / 1,486 | Entry and delay |
| Boston Ave | 409 → 1,437 | 437 → 1,655 | 652 / 670 | Entry and delay |

Numbers are hourly observed entry events. Zero at Renaissance illustrates a measurement failure. No eastbound approach met the recurring through-traffic criterion. At Cranes Roost eastbound, the adjacent-frame check included more movements beyond the old strip, but the wide search found no corresponding classified through crossings there in either hour. Keep the original input. Using the alternative eastbound series increased eastbound count MAE from 38.17 to 43.46 on November 24 and 28.43 to 33.51 on December 10.

At Hattaway westbound, only about 23–38% of downstream crossings on November 24 and 26–43% on December 10 had a qualifying entry in the revised extraction, depending on interval. All twelve intervals in both hours failed the 50% visibility rule. This can reflect short track coverage, dropout, turning traffic or access between gates. The gate shift alone cannot resolve the cause.

## How to check a gate

- Project the unchanged sensor coordinates onto the corridor. Eastbound travels toward increasing station. Westbound travels toward decreasing station. Set the local entry and downstream planes at −70 m and −10 m in travel coordinates. The downstream plane is a proxy for the stop line. The distance between planes is 60 m.
- Use the cached directed OpenStreetMap SR-436 ways with the corresponding direction of longitude change. Require one centreline intersection every metre from 10 to 70 m upstream. The road strip extends 12 m either side of this mapped line. These lines and sensor orientations remain approximate. No angles were fitted from the crossings.
- Rebuild observed tracks only. Keep SDK class codes 1 through 9 and 15. Exclude stationary context and estimated connections. The original strip must reproduce each archived site's measured rows. For the diagnostic search, widen the strip to 60 m on either side and classify straight movements separately. Use bracketing observations within the same fragment, with at most 3 s between samples. A linear time and offset estimate locates a crossing between those samples. Never bridge a break. Deduplicate by site, session and local ID at each gate. This does not prove continuous physical identity.
- Repeat the diagnostic search at full frame rate. Separately examine consecutive raw frames of the same session and local ID. Require increasing sensor time within 0.35 s, speed at most 60 m/s and longitudinal displacement at least as large as lateral displacement. Check 10, 12 and 14 m road half-widths. This pass includes turns and unclassified movements. The full-rate through-fragment pass still applies track filters and can lose fragments due to timing jitter. Its Boston result was 345 of 462 and 510 of 684 through crossings outside the strip and on the road.
- For each date require at least 50 wide-search through crossings, at least 2% on the mapped road outside the old strip, events in six or more five-minute intervals, and at least 2% outside in the on-road frame-pair sample. Both dates must qualify. These are exploratory thresholds chosen during review. An entry flag changes the count reference. Either gate flag changes the entire delay traversal to the mapped extraction. Never mix the endpoints from different extractions.
- The KPI event pipeline uses the original rounded trajectory representation. The spatial probe uses unrounded coordinates. At Cranes Roost westbound on November 24 the rounded entry count is one lower under both strips. All other entry totals agree across the two representations.

### Earlier peak check

Two November 13 recordings provide a separate spatial check. They contributed no training data, signals, CTM demand or evaluation scores here. The same SDK origins were present. The audit assumes the November 24 sensor orientations still apply. Signals and absolute sensor clocks are unnecessary for testing the spatial cutoff with short same-session pairs.

| November 13 local time | Frames, all seven sites | Boston WB on-road pairs crossing entry | Outside old strip | Share | Boston receipt gaps over 3 s |
| --- | ---: | ---: | ---: | ---: | ---: |
| 07:00–09:00 | 499,139 | 3,190 | 2,260 | 70.8% | 4, longest 18.7 s |
| 16:00–18:00 | 496,126 | 3,814 | 2,722 | 71.4% | 3, longest 22.2 s |

Each sensor's frame total matches the recording index after excluding messages without sensor frames. The same five westbound entry gates exceeded 2% in both peaks. At Boston, changing the road half-width from 10 to 14 m left both peak totals unchanged. For each of the 14 approaches, the dashboard lists both widths, the lateral median and the receipt gaps. No frames were filled.

## What changed in the physical CTM

Keep the calibrated physics, routing, side-street inputs and signal replay fixed, including assumed phase assignments at Renaissance and Plaza. The Boston scenario replaces only the westbound external rate in each five-minute interval with the road-aligned count divided by 300 seconds. Boston westbound and Cranes Roost eastbound supply demand and never earn count prediction credit. Their traversal delays can still be scored. No parameter was refitted. The original accuracy study already used a mapped Palm Springs westbound reference. Its stored selection, test input and test result remain unchanged.

For each approach and five-minute interval, count entries by upstream crossing time. Average delay by the downstream crossing time of each intact traversal. Delay in seconds is the elapsed time between gates minus 60 / 17.8816, using 40 mph free flow. Signed error equals CTM minus measured value. MAE averages the absolute error over eligible approach intervals, with equal weight per interval. Pair only intervals supported on both sides of each comparison. Different comparisons can have different denominators.

Require at least 240 s each of frame and known through-phase coverage and an observed entry for at least half of downstream crossings. Exclude zero counts without independent visibility. Delay requires at least 15 observed traversals and finite simulated delay. Unsupported intervals remain visible as exclusions.

### Model response with the revised reference held fixed

| Date | Westbound count MAE, vehicles / 5 min | Eastbound count MAE, vehicles / 5 min | Corridor delay MAE, s / vehicle |
| --- | ---: | ---: | ---: |
| Nov 24 | 70.28 → 34.28 (52 pairs) | 37.76 → 38.17 (36) | 17.61 → 18.46 (109) |
| Dec 10 | 91.21 → 23.71 (57 pairs) | 28.43 → 28.43 (43) | 13.98 → 13.03 (124) |

Boston's own westbound delay MAE increased from 17.08 to 19.45 on November 24 and 14.32 to 15.49 on December 10. On December 10, Palm Springs westbound count error fell from 94.17 to 16.45 and Plaza's fell from 67.73 to 34.64. Their delay errors changed from 15.62 to 15.10 and from 2.37 to 3.77, respectively. A better entry count does not guarantee a better queue or discharge time.

Omitting one five-minute interval at a time gave a change in December 10 corridor delay MAE between −1.11 and −0.81 s/vehicle. Leaving out one site gave −1.28 to −0.05. The November ranges were −0.30 to +1.20 and −0.62 to +2.03. These are sensitivity checks with fixed simulations, without a claim of statistical significance.

### Change the reference as well

| Date | Gates only, WB count MAE | Gates and Boston input, WB count MAE | Gates only, delay MAE | Gates and Boston input, delay MAE |
| --- | ---: | ---: | ---: | ---: |
| Nov 24 | 62.43 → 69.78 | 62.43 → 39.88 | 17.15 → 18.18 | 17.15 → 19.59 |
| Dec 10 | 75.22 → 85.46 | 75.22 → 27.41 | 15.33 → 15.18 | 15.33 → 14.08 |

These comparisons use 31 and 33 westbound count pairs and 84 and 97 delay pairs. Additional intervals that only become measurable under the revised gates are excluded here. Changing only the observed reference can increase the apparent error even though the simulated vehicles have not changed.

**Decision.** Keep the corrections in the diagnostic tab. The Boston input helps westbound counts on both dates, but November delay and eastbound count error worsen. Both dates informed the gate decisions, so neither is a fresh test of those decisions. An independently verified approach count, confirmed rotations and stop bars, and a later untouched recording are needed before adopting a new model.

## Reproduce locally

Run at the Ouster repository root with the existing private archives, cached directed road geometry, recorded signal inputs and saved CTM results.

```sh
.venv-deepctm/bin/python -B scripts/sr436_gate_scan.py --workers 2
.venv-deepctm/bin/python -B scripts/sr436_gate_scan.py --full --workers 1
.venv-deepctm/bin/python -B scripts/sr436_frame_pairs.py
.venv-deepctm/bin/python -B scripts/sr436_peak_probe.py
node scripts/sr436_gate_impact.cjs
node --test dashboard/tests/test_gate_audit.js
.venv-deepctm/bin/python -B -m unittest dashboard.tests.test_gate_audit
```

The scans skip completed site outputs and lock each task. The impact script checks the prior study hashes, reads archived predictions and simulates the two changed boundary scenarios. Use `node scripts/sr436_gate_impact.cjs --export-only` to rebuild the comparison CSV from the existing local results without simulating. The dashboard reads ignored local aggregate files. Individual trajectories, recordings and CSV stay local. The original accuracy study requires no rerun.
