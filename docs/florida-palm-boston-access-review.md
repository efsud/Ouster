# Eastbound Palm Springs Drive to Boston Avenue access review

Open the [November 13 morning map](http://127.0.0.1:8773/?region=Florida&peak=am&block=palm-boston) or [afternoon map](http://127.0.0.1:8773/?region=Florida&peak=pm&block=palm-boston). The four numbered pins run west to east. Select a recorded link under **Inspect adjacent matches** to highlight the measured endpoint tracks and the proposed gap in gray. Click a pin or expand **Recorded motion at four mapped accesses** for evidence from each sensor. **Added in corridor revision** isolates five morning and four afternoon candidates. The recording and direction selectors retain the previous dashboard layout.

## Recorded findings

All 3,977 morning and 3,855 afternoon gap matches remain ambiguous. Every proposed gap intersects the 18 m station allowance for both middle service accesses. Neither middle access had a sustained eastbound passage on the anchored raw traces of any proposed pair. Of these matches, 454 in the morning and 434 in the afternoon passed the earlier class, cost and competition checks for higher evidence. The remaining access uncertainty affects those pairs as well. The additional nine candidates from the corridor revision remain ambiguous. All assignments and verified CTM counts are unaffected.

| Access from west to east | Permitted movement | Matches with observed through passage, AM / PM | Measured speed, AM / PM (m/s) | Heading, AM / PM (degrees from eastbound) |
| --- | --- | ---: | ---: | ---: |
| [1 · Driveway](https://www.openstreetmap.org/node/8048440609) | Entry | 2,924 / 3,671 | 15.8 / 15.3 | +2.2 / +2.2 |
| [2 · Service access](https://www.openstreetmap.org/node/6769063948) | Entry and exit | 0 / 0 | 21.1 / 16.0 | +2.8 / +3.0 |
| [3 · Service access](https://www.openstreetmap.org/node/6769063953) | Entry and exit | 0 / 0 | 4.2 / 4.6 | −0.3 / +2.7 |
| [4 · Service access](https://www.openstreetmap.org/node/6066201322) | Entry and exit | 1,952 / 2,335 | 15.8 / 15.4 | 0.0 / 0.0 |

The table counts matched pairs with a qualifying trace from either sensor, including accesses outside the proposed gap. The speed and heading columns use medians of measurable sensor flanks. A flank can provide speed and heading while covering only one side of an access. Access 2 had just 13 such flanks in the morning and eight in the afternoon. Access 3 had four and three. These small samples describe nearby motion only. Positive heading is to the left of the provisional eastbound axis. The map also lists the median optional SDK speed scalar when present. The BlueCity manual describes the speed field as optional and the local position coordinates in metres (p. 43). The speeds labelled m/s use positions and relative frame time.

At least one exposed access had no raw sample within 18 m on either candidate trace in 3,959 morning and 3,842 afternoon matches. The remaining 18 and 13 had nearby samples at each exposed access, with only partial evidence at one or more accesses. No reviewed pair showed the specified role-compatible turning motion. Exit and entry behavior in the blind segment remains unknown. A second pass with a 24 m radius and permission for one missed frame per step still found zero complete passages at either middle access. [Per-access counts, masks, input hashes and sensitivity results](validation/florida-palm-boston-access-review.json)

## Method

1. Read the full two-hour Palm Springs and Boston raw journals. The AM counts were 71,691 and 70,263 frames and the PM counts were 71,689 and 71,994. Verify the published snapshot checksum, ledger source hashes, recording ID and raw frame counts. Check each fragment against the ledger's sensor, session, object, archived endpoint time and position.
2. Start each raw trace at its exact archived receipt timestamp and position. Follow the same local sensor, session and object in consecutive frames, including detections past the dashboard's display boundary. Stop at missing or duplicated IDs, a non-vehicle class, nonpositive relative clock steps, gaps above 0.5 seconds or implausible displacement. Limit both traces to the time range of the proposed pair's recorded fragments. SDK object box rotation is not a travel heading.
3. Project all four mapped mouths and their arm tangents into each sensor's archived coordinate frame. Use the recorded map direction and entry/exit permissions. Near a mouth, measure speed and signed travel heading on uninterrupted position windows spanning 0.35–0.85 seconds and at least 1 m. For an eastbound passage require observations at least 6 m on either side, three local vectors, speeds of 3–35 m/s and headings within 25° of eastbound. For a turn-like observation require the appropriate entry/exit role, at least 2.5 m lateral motion, speed at most 12 m/s and agreement within 35° of the appropriate driveway tangent. Slow, sparse or one-sided samples leave uncertainty.
4. A higher-evidence pair must pass the existing endpoint agreement and competitor criteria, show measured passage at every exposed access, have both raw anchors, and have compatible extended motion. An observed possible turn vetoes promotion. The wider-radius check is a sensitivity test. An ordinary gray gap remains a hypothesis even when one or more outer accesses show sustained through traffic.
5. As a software check, take every twentieth candidate, retain each flank that showed a through passage, then truncate it to each side of the gate in separate trials. None of the 482 morning or 574 afternoon one-sided controls qualified as through. These checks use the recorded positions but supply no independent cross-sensor identity or labelled driveway turns. The archived sensor orientations, mouth locations and cross-sensor clock offsets remain provisional. [Road-access inventory and sources](florida-access-matching.md)

## Reproduction

From the Ouster repository, run the commands below with Python 3.11 or later. The local output directory receives a detailed evidence file and aggregate report for each peak. The optional publication step uses the existing checksum-bound frozen reconstruction reader. It creates a derived copy of the reconstruction with the evidence attached. Original recordings and sealed snapshots retain their original checksums. Only the aggregate report is tracked in Git.

```sh
mkdir -p /tmp/palm-boston-review
.venv-deepctm/bin/python scripts/recheck_palm_boston.py . am /tmp/palm-boston-review --publish
.venv-deepctm/bin/python scripts/recheck_palm_boston.py . pm /tmp/palm-boston-review --publish
```

## Sensitivity of Boston eastbound entries and delay

The morning replay includes two Boston arrivals that could continue the same Palm Springs departure at 07:32:06 EST. The alternative Boston fragment had no assigned incoming link. To evaluate the ambiguity, keep all other assignments fixed. Replay the five-minute interval from 07:30 to 07:35 EST on November 13, 2026 with the accepted connection, with the feasible curve ending on the alternative arrival, and with the departure left unmatched. Each replay retains both Boston observations. Boston received frames in each of the 300 seconds.

| Assignment | Boston entries | Timed traversals | Mean control delay (s/vehicle) |
| --- | ---: | ---: | ---: |
| Car A | 184 | 178 | 9.0629 |
| Car B | 184 | 178 | 9.0625 |
| Unmatched | 183 | 177 | 9.1163 |

Both cars first appear downstream of the virtual entry line, 70 m upstream of the sensor station. Either estimated path crosses that line once. Timing uses the crossing of the virtual stop line 10 m upstream and subtracts 3.3554 s of free-flow travel over the intervening 60 m at 40 mph. The two trips have small negative signed delays. Omitting the link removes that one timed traversal and raises the average. The four decimal places expose the sensitivity of the calculation. The projected gates and the identity of the arriving car remain provisional.
